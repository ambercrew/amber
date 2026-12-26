use serde_json::Value;

use crate::elements::utils::lexical_json::{
    CLOZE_HIDDEN_NODE_TYPE, HORIZONTAL_RULE_NODE_TYPE, children_of, text_field, type_of,
};

/// What an image reads as, since its data means nothing as text.
pub(super) const IMAGE_PLACEHOLDER: &str = "[image]";
/// Lexical's format bit for inline code, whose text is never escaped.
pub(super) const CODE_FORMAT: i64 = 16;
/// Lexical's other format bits, each with what goes around it, innermost first. Tags where the editor's
/// Markdown conversion has no mark of its own.
const FORMAT_MARKS: [(i64, &str, &str); 6] = [
    (32, "<sub>", "</sub>"),
    (64, "<sup>", "</sup>"),
    (8, "<u>", "</u>"),
    (4, "<s>", "</s>"),
    (2, "*", "*"),
    (1, "**", "**"),
];

/// The blocks right inside `node`, a blank line between each. Text that would read as Markdown is escaped,
/// so converting it back gives the same content; a cloze's own `\` too, which keeps it escaping.
pub(super) fn blocks_markdown(node: &Value) -> String {
    block_markdowns(node)
        .into_iter()
        .filter(|block| !block.trim().is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
}

/// Each block right inside `node`, blank ones too, so they keep their places.
pub(super) fn block_markdowns(node: &Value) -> Vec<String> {
    children_of(node).iter().map(block_markdown).collect()
}

fn block_markdown(node: &Value) -> String {
    match type_of(node) {
        "code" => {
            let code = raw_text(node);
            let fence = "`".repeat(longest_backtick_run(&code).max(2) + 1);
            let language = text_field(node, "language");
            format!("{fence}{language}\n{code}\n{fence}")
        }
        "heading" => {
            let level = text_field(node, "tag")
                .strip_prefix('h')
                .and_then(|level| level.parse().ok())
                .unwrap_or(1);
            let text = inline_markdown(node).replace("\\\n", " ");
            format!("{} {text}", "#".repeat(level))
        }
        "quote" => format!("> {}", inline_markdown(node).replace('\n', "\n> ")),
        "list" => list_markdown(node),
        "table" => table_markdown(node),
        HORIZONTAL_RULE_NODE_TYPE => "---".to_string(),
        _ => escape_line_starts(&inline_markdown(node)),
    }
}

fn list_markdown(list: &Value) -> String {
    let mut number = list["start"].as_i64().unwrap_or(1);
    let mut lines = Vec::new();
    for item in children_of(list) {
        // Lexical nests a list in an item of its own.
        let (nested, inline): (Vec<_>, Vec<_>) = children_of(item)
            .iter()
            .partition(|child| type_of(child) == "list");
        if !inline.is_empty() {
            let text: String = inline.into_iter().map(inline_markdown).collect();
            let marker = match list["listType"].as_str() {
                Some("number") => format!("{number}."),
                _ => "-".to_string(),
            };
            lines.push(format!("{marker} {}", escape_line_starts(&text)));
            number += 1;
        }
        for nested in nested {
            lines.extend(
                list_markdown(nested)
                    .lines()
                    .map(|line| format!("    {line}")),
            );
        }
    }
    lines.join("\n")
}

fn table_markdown(table: &Value) -> String {
    let mut lines = Vec::new();
    for (index, row) in children_of(table).iter().enumerate() {
        let cells: Vec<_> = children_of(row)
            .iter()
            .map(|cell| {
                blocks_markdown(cell)
                    .replace("\\\n", "<br>")
                    .replace("\n\n", "<br>")
                    .replace('\n', " ")
                    .replace('|', "\\|")
            })
            .collect();
        lines.push(format!("| {} |", cells.join(" | ")));
        if index == 0 {
            lines.push(format!("|{}", " --- |".repeat(cells.len())));
        }
    }
    lines.join("\n")
}

fn inline_markdown(node: &Value) -> String {
    match type_of(node) {
        "linebreak" => "\\\n".to_string(),
        "image" => IMAGE_PLACEHOLDER.to_string(),
        "equation" => {
            let mark = if node["display"] == true { "$$" } else { "$" };
            format!("{mark}{}{mark}", text_field(node, "equation"))
        }
        CLOZE_HIDDEN_NODE_TYPE => format!("{{{{{}}}}}", text_field(node, "hiddenText")),
        _ => match node["text"].as_str() {
            Some(text) => formatted(text, node["format"].as_i64().unwrap_or(0)),
            None => {
                let text: String = children_of(node).iter().map(inline_markdown).collect();
                match node["url"].as_str() {
                    Some(url) => format!("[{text}]({url})"),
                    None => text,
                }
            }
        },
    }
}

/// A code block's text as it is.
fn raw_text(node: &Value) -> String {
    match type_of(node) {
        "linebreak" => "\n".to_string(),
        _ => match node["text"].as_str() {
            Some(text) => text.to_string(),
            None => children_of(node).iter().map(raw_text).collect(),
        },
    }
}

fn longest_backtick_run(text: &str) -> usize {
    text.split(|ch| ch != '`').map(str::len).max().unwrap_or(0)
}

/// `text` in its format's marks, which Markdown wants against the words, not the spaces around them.
fn formatted(text: &str, format: i64) -> String {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return text.to_string();
    }
    let content = if format & CODE_FORMAT != 0 {
        inline_code(trimmed)
    } else {
        escape(trimmed)
    };
    let marked = FORMAT_MARKS
        .iter()
        .filter(|(bit, ..)| format & bit != 0)
        .fold(content, |text, (_, open, close)| {
            format!("{open}{text}{close}")
        });
    text.replacen(trimmed, &marked, 1)
}

fn inline_code(code: &str) -> String {
    let fence = "`".repeat(longest_backtick_run(code) + 1);
    let space = if code.contains('`') { " " } else { "" };
    format!("{fence}{space}{code}{space}{fence}")
}

/// `text` with a `\` before what Markdown, HTML or TeX would read as syntax.
fn escape(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    for (index, &ch) in chars.iter().enumerate() {
        let next = chars.get(index + 1);
        let is_syntax = match ch {
            '\\' | '`' | '*' | '~' | '$' => true,
            '<' => next.is_some_and(|next| next.is_ascii_alphabetic() || "/!?".contains(*next)),
            '&' => next.is_some_and(|next| next.is_ascii_alphabetic() || *next == '#'),
            ']' => next == Some(&'('),
            // Within a word, as in `snake_case`, it's only a character.
            '_' => {
                let in_word = |ch: Option<&char>| ch.is_some_and(|ch| ch.is_alphanumeric());
                !(in_word(index.checked_sub(1).and_then(|at| chars.get(at))) && in_word(next))
            }
            _ => false,
        };
        if is_syntax {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

/// `markdown` with the lines that would start a heading, quote, list or rule kept as text.
fn escape_line_starts(markdown: &str) -> String {
    markdown
        .split('\n')
        .map(|line| match block_mark(line) {
            Some(at) => format!("{}\\{}", &line[..at], &line[at..]),
            None => line.to_string(),
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Where the character to escape is in a line that would start a block.
fn block_mark(line: &str) -> Option<usize> {
    let start = line.len() - line.trim_start().len();
    let text = &line[start..];
    let ends_mark = |rest: &str| rest.is_empty() || rest.starts_with([' ', '\t']);
    let digits = text.len()
        - text
            .trim_start_matches(|ch: char| ch.is_ascii_digit())
            .len();
    match text.chars().next()? {
        '#' if ends_mark(text.trim_start_matches('#')) => Some(start),
        '>' => Some(start),
        '-' | '+' if ends_mark(&text[1..]) => Some(start),
        // A rule, or an underline making the line above a heading.
        '-' | '=' if text.trim_end().chars().all(|ch| text.starts_with(ch)) => Some(start),
        _ if digits > 0
            && text[digits..].starts_with(['.', ')'])
            && ends_mark(&text[digits + 1..]) =>
        {
            Some(start + digits)
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn text(text: &str, format: i64) -> Value {
        json!({ "type": "text", "text": text, "format": format })
    }

    #[test]
    fn blocks_markdown_formatted_text_and_equations_keeps_them() {
        // Arrange

        let root = json!({ "children": [
            { "type": "paragraph", "children": [
                text("The ", 0),
                text("energy ", 1),
                text("{{", 0),
                { "type": "equation", "equation": "E=mc^2" },
                text("}} of ", 0),
                text("mass", 16),
            ]},
            { "type": "paragraph", "children": [
                { "type": "equation", "equation": "x^2", "display": true },
            ]},
        ]});

        // Act

        let actual = blocks_markdown(&root);

        // Assert

        assert_eq!("The **energy** {{$E=mc^2$}} of `mass`\n\n$$x^2$$", actual);
    }

    #[test]
    fn blocks_markdown_code_block_keeps_its_lines() {
        // Arrange

        let root = json!({ "children": [
            { "type": "code", "language": "rust", "children": [
                { "type": "code-highlight", "text": "let x = 1;" },
                { "type": "linebreak" },
                { "type": "tab", "text": "\t" },
                { "type": "code-highlight", "text": "x" },
            ]},
        ]});

        // Act

        let actual = blocks_markdown(&root);

        // Assert

        assert_eq!("```rust\nlet x = 1;\n\tx\n```", actual);
    }

    #[test]
    fn blocks_markdown_lists_tables_and_images_reads_each_as_markdown() {
        // Arrange

        let item = |children: Value| json!({ "type": "listitem", "children": children });
        let cell = |content: &str| {
            json!({ "type": "tablecell", "children": [
                { "type": "paragraph", "children": [text(content, 0)] },
            ]})
        };
        let root = json!({ "children": [
            { "type": "list", "listType": "number", "start": 1, "children": [
                item(json!([text("One", 0)])),
                item(json!([{ "type": "list", "listType": "bullet", "children": [
                    item(json!([text("Nested", 0)])),
                ]}])),
                item(json!([text("Two", 0)])),
            ]},
            { "type": "table", "children": [
                { "type": "tablerow", "children": [cell("A"), cell("B")] },
                { "type": "tablerow", "children": [cell("1"), cell("2")] },
            ]},
            { "type": "paragraph", "children": [{ "type": "image", "src": "asset" }] },
        ]});

        // Act

        let actual = blocks_markdown(&root);

        // Assert

        assert_eq!(
            "1. One\n    - Nested\n2. Two\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n[image]",
            actual
        );
    }

    // `lexicalJsonConversion.test.ts` converts this same Markdown back; keep them in step.
    #[test]
    fn blocks_markdown_text_that_reads_as_syntax_escapes_it() {
        // Arrange

        let paragraph = |children: Value| json!({ "type": "paragraph", "children": children });
        let root = json!({ "children": [
            paragraph(json!([text("10", 0), text("5", 64), text(" H", 0), text("2", 32), text("old", 4)])),
            paragraph(json!([text(r"{{a}} \{\{name\}\} \x", 0)])),
            paragraph(json!([text("Vec<T> 2*3*4 $5 $6 _a_ snake_case", 0)])),
            paragraph(json!([text("1. one", 0), { "type": "linebreak" }, text("# two", 0)])),
            paragraph(json!([text("a`b", 16)])),
        ]});

        // Act

        let actual = blocks_markdown(&root);

        // Assert

        let expected = [
            "10<sup>5</sup> H<sub>2</sub><s>old</s>",
            r"{{a}} \\{\\{name\\}\\} \\x",
            r"Vec\<T> 2\*3\*4 \$5 \$6 \_a\_ snake_case",
            "1\\. one\\\n\\# two",
            "`` a`b ``",
        ]
        .join("\n\n");
        assert_eq!(expected, actual);
    }
}
