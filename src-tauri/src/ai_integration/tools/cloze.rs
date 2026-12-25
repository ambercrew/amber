use crate::ai_integration::tools::approval_field::approval_field;
use crate::ai_integration::tools::card_tool::CardToolError;
use crate::ai_integration::utils::markdown_code::{mask_code, mask_equations, text_blocks};
use crate::elements::utils::cloze_syntax::{ClozeMatch, find_clozes, has_stray_opening};

/// A Markdown text with parts hidden, read as the editor reads a cloze card's.
#[derive(Debug, PartialEq, Eq)]
pub(super) struct Cloze {
    text: Vec<char>,
    hidden: Vec<ClozeMatch>,
}

impl Cloze {
    /// `None` when nothing is hidden, or a part is empty, left open or runs over several blocks. Braces in code
    /// and equations are theirs, as in the editor.
    pub(super) fn parse(text: &str) -> Option<Self> {
        let masked: Vec<char> = mask_equations(&mask_code(text)).chars().collect();
        let hidden = find_clozes(&masked);
        let blocks = text_blocks(text);
        let in_one_block = |cloze: &ClozeMatch| {
            blocks
                .iter()
                .any(|block| block.start <= cloze.start && cloze.end <= block.end)
        };
        if hidden.is_empty()
            || !hidden.iter().all(in_one_block)
            || has_stray_opening(&masked, &hidden)
        {
            return None;
        }
        Some(Self {
            text: text.chars().collect(),
            hidden,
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
        self.render(|answer, hint| match hint {
            Some(hint) => format!("{{{{{answer}::{hint}}}}}"),
            None => format!("{{{{{answer}}}}}"),
        })
    }

    /// The text as the approval card shows it, its hidden parts standing out.
    pub(super) fn approval_markdown(&self) -> String {
        let shown = self.render(|answer, hint| match hint {
            Some(hint) => format!("**[{answer}]** (hint: {hint})"),
            None => format!("**[{answer}]**"),
        });
        approval_field("Cloze", "text", &shown)
    }

    fn render(&self, show: impl Fn(&str, Option<&str>) -> String) -> String {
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
            rendered.push_str(&show(&answer, hint));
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
            "```\n{{name}}\n```",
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
