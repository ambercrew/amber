//! Where in Markdown a cloze can be: in one block of text or code, outside code spans and equations.

use std::ops::Range;
use std::sync::LazyLock;

use markdown::{ParseOptions, mdast::Node, to_mdast};
use regex::Regex;

/// `$$…$$`, `\(…\)` and `$…$` as `equationSyntax.ts` reads them, and an escaped `\$` or `\\`, which opens none.
static EQUATION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"\$\$(?:[^$]|\$[^$])+?\$\$|\\\((?:\\[^)]|[^\\])+?\\\)|\\[\\$]|\$(?:(?:\\.|[^\\$\s])(?:\\.|[^\\$\n])*?)?[^\s\\$]\$",
    )
    .unwrap()
});

/// Stands for each character of code or an equation, so their count stays the same as in the original.
const MASK: &str = "\u{1}";

/// `markdown` with its code spans and code blocks masked, delimiters included, as many characters as before.
pub fn mask_code(markdown: &str) -> String {
    let mut masked = markdown.to_string();
    // Only MDX, which is off, has syntax errors.
    if let Ok(root) = to_mdast(markdown, &ParseOptions::gfm()) {
        // From the end, as a mask may be shorter in bytes than what it replaces.
        for range in ranges_of(&root, &|node| {
            matches!(node, Node::InlineCode(_) | Node::Code(_))
        })
        .into_iter()
        .rev()
        {
            let mask = MASK.repeat(markdown[range.clone()].chars().count());
            masked.replace_range(range, &mask);
        }
    }
    masked
}

/// `markdown` with its equations masked, as many characters as before. Its code must be masked already.
pub fn mask_equations(markdown: &str) -> String {
    let mut masked = String::with_capacity(markdown.len());
    let mut at = 0;
    while let Some(found) = EQUATION.find_at(markdown, at) {
        let next = markdown[found.end()..].chars().next();
        let is_price = found.as_str().starts_with('$')
            && !found.as_str().starts_with("$$")
            && next.is_some_and(|ch| ch.is_ascii_digit() || ch == '$');
        if is_price {
            masked.push_str(&markdown[at..=found.start()]);
            at = found.start() + 1;
            continue;
        }
        masked.push_str(&markdown[at..found.start()]);
        masked.push_str(&MASK.repeat(found.as_str().chars().count()));
        at = found.end();
    }
    masked.push_str(&markdown[at..]);
    masked
}

/// Where each block of text (a paragraph, a list item's too, a heading, a table cell) is, in characters.
pub fn text_blocks(markdown: &str) -> Vec<Range<usize>> {
    char_ranges_of(markdown, &|node| {
        matches!(
            node,
            Node::Paragraph(_) | Node::Heading(_) | Node::TableCell(_) | Node::Html(_)
        )
    })
}

/// Where each code block is, in characters, its fences included.
pub fn code_blocks(markdown: &str) -> Vec<Range<usize>> {
    char_ranges_of(markdown, &|node| matches!(node, Node::Code(_)))
}

/// The characters of the outermost nodes that are `wanted`.
fn char_ranges_of(markdown: &str, wanted: &impl Fn(&Node) -> bool) -> Vec<Range<usize>> {
    let Ok(root) = to_mdast(markdown, &ParseOptions::gfm()) else {
        return Vec::new();
    };
    let chars_to = |byte: usize| markdown[..byte].chars().count();
    ranges_of(&root, wanted)
        .into_iter()
        .map(|range| chars_to(range.start)..chars_to(range.end))
        .collect()
}

/// The bytes of the outermost nodes that are `wanted`.
fn ranges_of(node: &Node, wanted: &impl Fn(&Node) -> bool) -> Vec<Range<usize>> {
    if wanted(node) {
        return node
            .position()
            .map(|position| position.start.offset..position.end.offset)
            .into_iter()
            .collect();
    }
    node.children()
        .into_iter()
        .flatten()
        .flat_map(|child| ranges_of(child, wanted))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `markdown` with its code as dots, to read the tests by.
    fn masked(markdown: &str) -> String {
        mask_code(markdown).replace(MASK, ".")
    }

    #[test]
    fn mask_code_spans_masked_with_their_backticks() {
        // Arrange

        let markdown = "é `é{{b}}` c ``d`e`` f";

        // Act

        let actual = masked(markdown);

        // Assert

        assert_eq!("é ........ c ....... f", actual);
        assert_eq!(markdown.chars().count(), actual.chars().count());
    }

    #[test]
    fn mask_equations_prices_and_escaped_dollars_kept() {
        // Arrange

        let texts = [
            "$E={{m}}$ é $$a$$",
            r"\(x\) y",
            "From $5 in {{1990}} to {{$9}} in {{2020}}",
            r"\$a {{b}}$ c",
        ];

        // Act

        let actual = texts.map(|text| mask_equations(text).replace(MASK, "."));

        // Assert

        assert_eq!(
            ["......... é .....", "..... y", texts[2], "..a {{b}}$ c"].map(String::from),
            actual
        );
    }

    #[test]
    fn mask_code_unclosed_or_escaped_backticks_kept() {
        // Arrange

        let texts = ["a ` b", r"\`{{a}}\`", "a ` b\n\nc ` d"];

        // Act

        let actual = texts.map(masked);

        // Assert

        assert_eq!(texts.map(String::from), actual);
    }

    #[test]
    fn mask_code_stray_backticks_in_neighbouring_blocks_kept() {
        // Arrange

        let texts = [
            "Type ` here\n- {{Escape}}\n- ` toggles",
            "1. a ` b\n2. {{c}} ` d",
            "# a ` b\n## {{c}} ` d",
            "a ` b\n \n{{c}} ` d",
            "| a ` |\n| - |\n| {{b}} ` |",
            "a ` b\n> {{c}} ` d",
        ];

        // Act

        let actual = texts.map(masked);

        // Assert

        assert_eq!(texts.map(String::from), actual);
        assert_eq!("a ......... d", masked("a `b\n{{c}}` d"));
        assert_eq!("> a ........... d", masked("> a `b\n> {{c}}` d"));
    }

    #[test]
    fn mask_code_fenced_blocks_masked_to_their_closing_line_or_the_end() {
        // Arrange

        let texts = ["a\n```js\n`x\n```\nb", "~~~\nx\n~~~\nb", "a\n```\nx"];

        // Act

        let actual = texts.map(masked);

        // Assert

        assert_eq!(
            ["a\n............\nb", ".........\nb", "a\n....."].map(String::from),
            actual
        );
    }
}
