use std::ops::Range;

use crate::ai_integration::tools::approval_field::approval_field;
use crate::ai_integration::tools::card_tool::CardToolError;
use crate::ai_integration::utils::markdown_code::{
    code_blocks, mask_code, mask_equations, text_blocks,
};
use crate::elements::utils::cloze_syntax::{BlockKind, ClozeMatch, find_clozes, has_stray_opening};

/// A Markdown text with parts hidden, read as the editor reads a cloze card's.
#[derive(Debug, PartialEq, Eq)]
pub(super) struct Cloze {
    text: Vec<char>,
    hidden: Vec<ClozeMatch>,
    code_blocks: Vec<Range<usize>>,
}

impl Cloze {
    /// `None` when nothing is hidden, or a part is empty, left open or runs over several blocks. Braces in a code
    /// span or an equation are theirs, as in the editor.
    pub(super) fn parse(text: &str) -> Option<Self> {
        let chars: Vec<char> = text.chars().collect();
        let mut masked: Vec<char> = mask_equations(&mask_code(text)).chars().collect();
        // Put back only now, as a `$` in code opens no equation.
        let code_blocks = code_blocks(text);
        for block in &code_blocks {
            masked[block.clone()].copy_from_slice(&chars[block.clone()]);
        }
        let mut blocks: Vec<(Range<usize>, BlockKind)> = text_blocks(text)
            .into_iter()
            .map(|block| (block, BlockKind::Text))
            .chain(
                code_blocks
                    .iter()
                    .map(|block| (block.clone(), BlockKind::Code)),
            )
            .collect();
        blocks.sort_by_key(|(block, _)| block.start);
        // A block at a time, as the editor reads them.
        let mut hidden = Vec::new();
        for (block, kind) in blocks {
            let written = &masked[block.clone()];
            let found = find_clozes(written, kind);
            if has_stray_opening(written, &found, kind) {
                return None;
            }
            hidden.extend(found.into_iter().map(|cloze| cloze.moved_by(block.start)));
        }
        if hidden.is_empty() {
            return None;
        }
        Some(Self {
            text: chars,
            hidden,
            code_blocks,
        })
    }

    pub(super) fn validate(text: &str) -> Result<(), String> {
        match Self::parse(text) {
            Some(_) => Ok(()),
            None => Err(CardToolError::InvalidCloze.to_string()),
        }
    }

    /// The text for the editor, each hidden part as `{{answer::hint}}`, as a cloze card's text writes it.
    pub(super) fn text_markdown(&self) -> String {
        self.render(|answer, hint, _| match hint {
            Some(hint) => format!("{{{{{answer}::{hint}}}}}"),
            None => format!("{{{{{answer}}}}}"),
        })
    }

    /// The text as the approval card shows it, its hidden parts standing out.
    pub(super) fn approval_markdown(&self) -> String {
        let shown = self.render(|answer, hint, in_code| {
            // Code shows no bold.
            let bold = if in_code { "" } else { "**" };
            match hint {
                Some(hint) => format!("{bold}[{answer}]{bold} (hint: {hint})"),
                None => format!("{bold}[{answer}]{bold}"),
            }
        });
        approval_field("Cloze", "text", &shown)
    }

    fn render(&self, show: impl Fn(&str, Option<&str>, bool) -> String) -> String {
        let written = |from: usize, to: usize| self.text[from..to].iter().collect::<String>();
        let mut rendered = String::new();
        let mut at = 0;
        for part in &self.hidden {
            let answer = written(part.answer_start, part.answer_end);
            let hint = part.hint.map(|(from, to)| written(from, to));
            let hint = hint
                .as_deref()
                .map(str::trim)
                .filter(|hint| !hint.is_empty());
            rendered.push_str(&written(at, part.start));
            let in_code = self
                .code_blocks
                .iter()
                .any(|block| block.contains(&part.start));
            rendered.push_str(&show(&answer, hint, in_code));
            at = part.end;
        }
        rendered.push_str(&written(at, self.text.len()));
        rendered
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_parts_to_hide_splits_the_text_around_them() {
        // Arrange

        let text = "{{Paris::city}} is in {{c1::France}}, not {{`std::vector`}}.";

        // Act

        let actual = Cloze::parse(text).unwrap();

        // Assert

        let expected = "**[Paris]** (hint: city) is in **[France]**, not **[`std::vector`]**.";
        assert_eq!(
            approval_field("Cloze", "text", expected),
            actual.approval_markdown()
        );
    }

    #[test]
    fn parse_braces_in_tex_hides_only_the_part_outside_it() {
        // Arrange

        let text = r"$\frac{{a}}{b}$ is {{$x^{2^{3}}$}}";

        // Act

        let actual = Cloze::parse(text).unwrap();

        // Assert

        let expected = r"$\frac{{a}}{b}$ is {{$x^{2^{3}}$}}";
        assert_eq!(expected, actual.text_markdown());
    }

    #[test]
    fn parse_braces_in_code_hides_only_the_part_outside_it() {
        // Arrange & Act

        let actual = Cloze::parse("In Jinja, `{{ x }}` {{prints `}}`}} x").unwrap();

        // Assert

        assert_eq!(
            approval_field("Cloze", "text", "In Jinja, `{{ x }}` **[prints `}}`]** x"),
            actual.approval_markdown()
        );
    }

    #[test]
    fn parse_part_in_a_code_block_hides_it() {
        // Arrange

        let text = "```php\n$a = {{f(\n$b)}};\n```";

        // Act

        let actual = Cloze::parse(text).unwrap();

        // Assert

        assert_eq!(
            approval_field("Cloze", "text", "```php\n$a = [f(\n$b)];\n```"),
            actual.approval_markdown()
        );
        assert_eq!(text, actual.text_markdown());
    }

    #[test]
    fn parse_part_after_code_with_a_dollar_hides_it() {
        // Arrange & Act

        let actual = Cloze::parse("```php\n$total = 1;\n```\n\nIt is array_{{sum}}.").unwrap();

        // Assert

        assert_eq!(
            approval_field(
                "Cloze",
                "text",
                "```php\n$total = 1;\n```\n\nIt is array_**[sum]**."
            ),
            actual.approval_markdown()
        );
    }

    #[test]
    fn parse_price_before_the_hidden_part_still_finds_it() {
        // Arrange & Act

        let actual = Cloze::parse("For $5 you get {{bread}}").unwrap();

        // Assert

        assert_eq!(
            approval_field("Cloze", "text", "For $5 you get **[bread]**"),
            actual.approval_markdown()
        );
    }

    #[test]
    fn parse_prices_around_several_parts_hides_every_part() {
        // Arrange & Act

        let actual = Cloze::parse("From $5 in {{1990}} to {{$9}} in {{2020}}").unwrap();

        // Assert

        assert_eq!(
            approval_field(
                "Cloze",
                "text",
                "From $5 in **[1990]** to **[$9]** in **[2020]**"
            ),
            actual.approval_markdown()
        );
    }

    #[test]
    fn parse_parts_in_several_blocks_hides_each() {
        // Arrange & Act

        let actual = Cloze::parse("# {{Steps}}\n\n- é {{mix}}\n- {{bake}}\n\n| {{a}} |\n| - |");

        // Assert

        assert_eq!(4, actual.unwrap().hidden.len());
    }

    #[test]
    fn parse_nothing_hidden_or_malformed_returns_none() {
        // Arrange

        let texts = [
            "Paris",
            "It is {{ }}.",
            "It is {{Paris",
            "{{a {{b}} c}}",
            "Write `{{name}}`",
            "```\n\\{\\{name\\}\\}\n```",
            "Einstein: $E={{mc^2}}$",
            "The steps are {{\n\n- mix\n- bake\n\n}}",
            "- {{mix\n- bake}}",
        ];

        // Act

        let actual = texts.map(|text| Cloze::parse(text).is_none());

        // Assert

        assert_eq!([true; 9], actual);
    }

    #[test]
    fn text_markdown_anki_number_and_hint_writes_the_syntax_without_the_number() {
        // Arrange

        let cloze = Cloze::parse("He said {{c1::yes::a \"word\"}}.").unwrap();

        // Act

        let actual = cloze.text_markdown();

        // Assert

        assert_eq!("He said {{yes::a \"word\"}}.", actual);
    }

    #[test]
    fn text_markdown_answer_in_code_with_its_own_separator_writes_it_as_is() {
        // Arrange

        let cloze = Cloze::parse("Use {{`std::vector`}} here").unwrap();

        // Act

        let actual = cloze.text_markdown();

        // Assert

        // Code holds no syntax, so its `::` is never a hint's.
        assert_eq!("Use {{`std::vector`}} here", actual);
    }
}
