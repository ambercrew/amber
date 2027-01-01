//! Reading a cloze's `{{answer}}`, `{{answer::hint}}` or Anki's `{{c1::answer::hint}}` in its text. Mirrors
//! `clozeSyntax.ts` and `clozeText.ts`, so both sides read the same clozes.

use std::ops::Range;

use serde_json::{Value, json};

use crate::elements::utils::lexical_json::{
    CODE_BLOCK_NODE_TYPE, CODE_TOKEN_NODE_TYPE, HIGHLIGHT_NODE_TYPE, LINK_NODE_TYPE, children_of,
    type_of,
};

const OPEN: [char; 2] = ['{', '{'];
const CLOSE: [char; 2] = ['}', '}'];
const HINT_SEPARATOR: [char; 2] = [':', ':'];
/// Stands for what isn't plain text (an equation, code), so no syntax starts or ends inside it.
const OPAQUE: char = '\u{FFFC}';
/// Lexical's format bit for inline code, whose text the syntax isn't read in.
const CODE_FORMAT: i64 = 16;

/// What a block holds, as the syntax is read a little differently in code.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BlockKind {
    Text,
    Code,
}

impl BlockKind {
    pub fn of(block: &Value) -> Self {
        match type_of(block) {
            CODE_BLOCK_NODE_TYPE => Self::Code,
            _ => Self::Text,
        }
    }
}

/// Where a cloze sits in a block's text, counted in characters.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ClozeMatch {
    pub start: usize,
    pub end: usize,
    pub answer_start: usize,
    pub answer_end: usize,
    /// The hint's span, after its `::`, which may still be empty (`is_empty_hint`).
    pub hint: Option<(usize, usize)>,
}

impl ClozeMatch {
    /// The same cloze in a longer text, which the one it was found in starts `by` characters into.
    pub fn moved_by(self, by: usize) -> Self {
        Self {
            start: self.start + by,
            end: self.end + by,
            answer_start: self.answer_start + by,
            answer_end: self.answer_end + by,
            hint: self.hint.map(|(start, end)| (start + by, end + by)),
        }
    }
}

fn find(text: &[char], pattern: [char; 2], from: usize) -> Option<usize> {
    (from..text.len().saturating_sub(1)).find(|&index| text[index..index + 2] == pattern)
}

fn rfind(text: &[char], pattern: [char; 2]) -> Option<usize> {
    (0..text.len().saturating_sub(1))
        .rev()
        .find(|&index| text[index..index + 2] == pattern)
}

/// Whether a brace after `before` opens an argument in an equation being typed. A `$` alone doesn't tell, as
/// it may be a price.
fn is_tex_argument(before: &[char]) -> bool {
    let in_math = before.iter().filter(|&&ch| ch == '$').count() % 2 == 1;
    let command = match before.last() {
        Some('^' | '_' | '}') => true,
        _ => {
            let letters = before
                .iter()
                .rev()
                .take_while(|ch| ch.is_ascii_alphabetic())
                .count();
            letters > 0 && before.len() > letters && before[before.len() - letters - 1] == '\\'
        }
    };
    in_math && command
}

fn has_balanced_braces(text: &[char]) -> bool {
    text.iter().filter(|&&ch| ch == '{').count() == text.iter().filter(|&&ch| ch == '}').count()
}

fn is_blank(text: &[char]) -> bool {
    text.iter().all(|ch| ch.is_whitespace())
}

/// A hint not written yet: blank, or the `...` the editor puts in to be typed over.
fn is_empty_hint(hint: &str) -> bool {
    hint.chars()
        .all(|ch| ch.is_whitespace() || ch == '.' || ch == '…')
}

/// What a `\` makes plain text when it's before one: the syntax's characters and itself.
const ESCAPABLE: [char; 4] = ['{', '}', ':', '\\'];

/// Where each `\` escaping the character after it sits, read left to right, so `\\` escapes a `\`.
fn escapes(text: &[char]) -> Vec<usize> {
    let mut found = Vec::new();
    let mut index = 0;
    while index + 1 < text.len() {
        if text[index] == '\\' && ESCAPABLE.contains(&text[index + 1]) {
            found.push(index);
            index += 2;
        } else {
            index += 1;
        }
    }
    found
}

/// Whether a code block's text holds clozes, or braces escaped not to be one. Otherwise its backslashes are all its
/// own, as in a regex.
pub fn code_holds_syntax(code: &str) -> bool {
    code.match_indices('{')
        .any(|(at, _)| code[at + 1..].trim_start_matches('\\').starts_with('{'))
}

/// `text` with what's escaped made opaque, as it holds no syntax, keeping every offset.
fn without_escaped(text: &[char]) -> Vec<char> {
    let mut masked = text.to_vec();
    for escape in escapes(text) {
        masked[escape + 1] = OPAQUE;
    }
    masked
}

/// `text` with a `\` before each `\` that would escape, and before what `escaped` says must stay text.
fn escape_where(text: &str, escaped: impl Fn(&[char], usize) -> bool) -> String {
    let chars: Vec<char> = text.chars().collect();
    escape_within(&chars, 0..chars.len(), escaped)
}

/// As `escape_where`, for the characters in `range` alone, what's around them counting too.
fn escape_within(
    chars: &[char],
    range: Range<usize>,
    escaped: impl Fn(&[char], usize) -> bool,
) -> String {
    let mut result = String::with_capacity(range.len());
    for index in range {
        let ch = chars[index];
        let escapes = ch == '\\'
            && chars
                .get(index + 1)
                .is_some_and(|next| ESCAPABLE.contains(next));
        if escapes || escaped(chars, index) {
            result.push('\\');
        }
        result.push(ch);
    }
    result
}

/// Whether the character at `index` is `ch` next to another.
fn doubled(text: &[char], index: usize, ch: char) -> bool {
    text[index] == ch && (index > 0 && text[index - 1] == ch || text.get(index + 1) == Some(&ch))
}

/// Which sides of a text a cloze is right beside, whose braces the text's own would join.
#[derive(Debug, Default, Clone, Copy)]
pub struct Beside {
    pub cloze_before: bool,
    pub cloze_after: bool,
}

/// Text around a cloze written from elsewhere, its `{{` and `}}` kept as text (a template's `{{name}}`).
pub fn escape_cloze_text(text: &str, beside: Beside) -> String {
    let before = beside.cloze_before.then_some(CLOSE[1]);
    let after = beside.cloze_after.then_some(OPEN[0]);
    let chars: Vec<char> = before
        .into_iter()
        .chain(text.chars())
        .chain(after)
        .collect();
    let range = before.iter().len()..chars.len() - after.iter().len();
    escape_within(&chars, range, |text, index| {
        doubled(text, index, '{') || doubled(text, index, '}')
    })
}

/// A cloze's answer written from elsewhere: its braces and `::` kept as text, so `{{Vec::std}}` stays whole, and a
/// `\` at its end, which would escape what closes it.
pub fn escape_cloze_answer(text: &str) -> String {
    let mut escaped = escape_where(text, |text, index| {
        matches!(text[index], '{' | '}') || doubled(text, index, ':')
    });
    if text.ends_with('\\') {
        escaped.push('\\');
    }
    escaped
}

/// A cloze's hint written from elsewhere: as an answer's text, and so it doesn't join the `::` before it.
pub fn escape_cloze_hint(text: &str) -> String {
    let escaped = escape_cloze_answer(text);
    if escaped.starts_with(':') {
        format!("\\{escaped}")
    } else {
        escaped
    }
}

/// `text` without the `\`s escaping, for what doesn't read the syntax, such as Anki.
pub fn unescape_cloze_text(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let escaping = escapes(&chars);
    chars
        .into_iter()
        .enumerate()
        .filter(|(index, _)| !escaping.contains(index))
        .map(|(_, ch)| ch)
        .collect()
}

/// Anki's cloze number at the start of `content`, as in `c1::`, and its length.
fn anki_number(content: &[char]) -> usize {
    let digits = content
        .iter()
        .skip(1)
        .take_while(|ch| ch.is_ascii_digit())
        .count();
    let has_number = content.first() == Some(&'c')
        && digits > 0
        && content.get(1 + digits..3 + digits) == Some(&HINT_SEPARATOR[..]);
    if has_number { 3 + digits } else { 0 }
}

/// The clozes in a block's text, in order and apart. In code a `$` is its own, so no equation is being typed there.
pub fn find_clozes(written: &[char], kind: BlockKind) -> Vec<ClozeMatch> {
    let masked = without_escaped(written);
    let text = &masked[..];
    let mut matches = Vec::new();
    let mut open = find(text, OPEN, 0);
    while let Some(start) = open {
        let found = if kind == BlockKind::Text && is_tex_argument(&text[..start]) {
            None
        } else {
            cloze_from(text, start)
        };
        open = find(text, OPEN, found.map_or(start + 1, |found| found.end));
        matches.extend(found);
    }
    matches
}

/// Whether a `{{` outside `clozes`, found in the same text, opens none: one left open, empty or around another.
pub fn has_stray_opening(written: &[char], clozes: &[ClozeMatch], kind: BlockKind) -> bool {
    let text = without_escaped(written);
    let mut open = find(&text, OPEN, 0);
    while let Some(start) = open {
        let cloze = clozes.iter().find(|cloze| cloze.start == start);
        if cloze.is_none() && (kind == BlockKind::Code || !is_tex_argument(&text[..start])) {
            return true;
        }
        open = find(&text, OPEN, cloze.map_or(start + 1, |cloze| cloze.end));
    }
    false
}

/// The cloze whose `{{` is at `open`, closed by the first `}}` leaving its braces paired.
fn cloze_from(text: &[char], open: usize) -> Option<ClozeMatch> {
    let content_start = open + 2;
    let mut close = find(text, CLOSE, content_start);
    while let Some(end) = close {
        let content = &text[content_start..end];
        if !has_balanced_braces(content) {
            // A later `{{` opens a cloze of its own, as typing one inside another means.
            if find(content, OPEN, 0).is_some() {
                return None;
            }
            close = find(text, CLOSE, end + 1);
            continue;
        }
        let answer_start = content_start + anki_number(content);
        let body = &text[answer_start..end];
        if is_blank(body) {
            return None;
        }
        let separator = rfind(body, HINT_SEPARATOR).filter(|&at| at > 0 && !is_blank(&body[..at]));
        return Some(ClozeMatch {
            start: open,
            end: end + 2,
            answer_start,
            answer_end: separator.map_or(end, |at| answer_start + at),
            hint: separator.map(|at| (answer_start + at + 2, end)),
        });
    }
    None
}

/// What a block's children are, read for clozes: as they are, or a cloze's answer and hint.
#[derive(Debug, PartialEq)]
pub enum Segment {
    Text(Value),
    Cloze {
        answer: Vec<Value>,
        hint: Option<String>,
    },
}

/// Plain text, a code block's tokens, or the editor's marked runs of them (`ClozePartNode`) should any be saved, but
/// not inline code.
pub fn is_readable(node: &Value) -> bool {
    ["text", "cloze-part", CODE_TOKEN_NODE_TYPE].contains(&type_of(node))
        && node["format"].as_i64().unwrap_or(0) & CODE_FORMAT == 0
}

/// A child's text, as the syntax is read in it.
fn read_as(node: &Value) -> Vec<char> {
    match type_of(node) {
        _ if is_readable(node) => node["text"].as_str().unwrap_or_default().chars().collect(),
        "linebreak" => vec!['\n'],
        _ => match node["text"].as_str() {
            Some(text) => vec![OPAQUE; text.chars().count()],
            None => vec![OPAQUE],
        },
    }
}

/// `node`'s text from `from` to `to`, counted in characters, keeping its formatting.
fn slice(node: &Value, from: usize, to: usize) -> Value {
    let mut piece = node.clone();
    let text: String = node["text"]
        .as_str()
        .unwrap_or_default()
        .chars()
        .skip(from)
        .take(to - from)
        .collect();
    piece["text"] = json!(text);
    piece
}

/// A node in a block, and the link it's in, if any.
#[derive(Clone, Copy)]
struct Leaf<'a> {
    node: &'a Value,
    link: Option<&'a Value>,
}

/// A block's children with those of each highlight and link in its place, as either may cover a cloze's
/// syntax, which is read through it.
fn flatten<'a>(children: &'a [Value], link: Option<&'a Value>) -> Vec<Leaf<'a>> {
    children
        .iter()
        .flat_map(|node| match type_of(node) {
            HIGHLIGHT_NODE_TYPE => flatten(children_of(node), link),
            LINK_NODE_TYPE => flatten(children_of(node), Some(node)),
            _ => vec![Leaf { node, link }],
        })
        .collect()
}

/// Puts the pieces of each link back in it, those side by side in one.
fn in_their_links(pieces: Vec<(Value, Option<&Value>)>) -> Vec<Value> {
    pieces
        .chunk_by(|(_, a), (_, b)| match (a, b) {
            (Some(a), Some(b)) => std::ptr::eq(*a, *b),
            _ => false,
        })
        .map(|pieces| {
            let Some(link) = pieces[0].1 else {
                return pieces[0].0.clone();
            };
            let mut link = link.clone();
            link["children"] = pieces.iter().map(|(piece, _)| piece.clone()).collect();
            link
        })
        .collect()
}

/// A block's children with its clozes read: the text around them as it is, and each cloze's answer and hint.
/// `None` when it has none.
pub fn read_clozes(children: &[Value], kind: BlockKind) -> Option<Vec<Segment>> {
    let mut text = Vec::new();
    let mut runs = Vec::new();
    for leaf in flatten(children, None) {
        let start = text.len();
        text.extend(read_as(leaf.node));
        runs.push((leaf, start, text.len()));
    }
    let matches = find_clozes(&text, kind);
    if matches.is_empty() {
        return None;
    }
    // Each run's pieces between `from` and `to`, sliced where it's text.
    let pieces = |from: usize, to: usize| -> Vec<Value> {
        let pieces = runs
            .iter()
            .filter(|(_, start, end)| *start < to && *end > from)
            .map(|(Leaf { node, link }, start, end)| {
                let piece = if is_readable(node) {
                    slice(node, from.saturating_sub(*start), to.min(*end) - start)
                } else {
                    (*node).clone()
                };
                (piece, *link)
            })
            .filter(|(piece, _)| piece["text"].as_str() != Some(""))
            .collect();
        in_their_links(pieces)
    };
    let mut segments = Vec::new();
    let mut at = 0;
    for found in &matches {
        segments.extend(pieces(at, found.start).into_iter().map(Segment::Text));
        let hint = found
            .hint
            .map(|(start, end)| {
                text[start..end]
                    .iter()
                    .collect::<String>()
                    .trim()
                    .to_string()
            })
            .filter(|hint| !is_empty_hint(hint));
        segments.push(Segment::Cloze {
            answer: pieces(found.answer_start, found.answer_end),
            hint,
        });
        at = found.end;
    }
    segments.extend(pieces(at, text.len()).into_iter().map(Segment::Text));
    Some(segments)
}

/// `text` with each cloze in it as `placeholder`, a line at a time, for a name that doesn't give answers away.
pub fn hide_clozes_in(text: &str, placeholder: &str, kind: BlockKind) -> String {
    text.lines()
        .map(|line| {
            let chars: Vec<char> = line.chars().collect();
            let mut out = String::new();
            let mut at = 0;
            for found in find_clozes(&chars, kind) {
                out.extend(&chars[at..found.start]);
                out.push_str(placeholder);
                at = found.end;
            }
            out.extend(&chars[at..]);
            out
        })
        .collect::<Vec<_>>()
        .join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn clozes(text: &str) -> Vec<(String, Option<String>)> {
        let chars: Vec<char> = text.chars().collect();
        find_clozes(&chars, BlockKind::Text)
            .into_iter()
            .map(|found| {
                let answer = chars[found.answer_start..found.answer_end].iter().collect();
                let hint = found
                    .hint
                    .map(|(start, end)| chars[start..end].iter().collect());
                (answer, hint)
            })
            .collect()
    }

    #[test]
    fn find_clozes_the_syntax_as_written_returns_each_answer_and_hint() {
        // Arrange

        let cases = [
            ("{{Paris}} is big", vec![("Paris", None)]),
            ("{{Paris::city}} is big", vec![("Paris", Some("city"))]),
            ("{{c12::Paris::city}}!", vec![("Paris", Some("city"))]),
            (
                "{{Rome}} and {{Paris}}",
                vec![("Rome", None), ("Paris", None)],
            ),
            ("{{a{b}}} c", vec![("a{b}", None)]),
            ("It costs $5 in {{France}}", vec![("France", None)]),
            (
                "$5 in {{1990}} and $9 in {{2020}}",
                vec![("1990", None), ("2020", None)],
            ),
            ("{{open {{Paris}}", vec![("Paris", None)]),
            ("{{Paris::}}", vec![("Paris", Some(""))]),
            ("{{Paris::...}}", vec![("Paris", Some("..."))]),
            ("{{std::vector::}}", vec![("std::vector", Some(""))]),
            (r"\{\{name\}\} and {{Paris}}", vec![("Paris", None)]),
            (r"{{std\:\:vector}}", vec![(r"std\:\:vector", None)]),
            (
                r"{{\{\{Vec\:\:std\}\}}}",
                vec![(r"\{\{Vec\:\:std\}\}", None)],
            ),
            (r"\\{{Paris}}", vec![("Paris", None)]),
        ];

        for (text, expected) in cases {
            // Act

            let actual = clozes(text);

            // Assert

            let expected: Vec<(String, Option<String>)> = expected
                .into_iter()
                .map(|(answer, hint)| (answer.to_string(), hint.map(str::to_string)))
                .collect();
            assert_eq!(expected, actual, "{text}");
        }
    }

    #[test]
    fn escape_cloze_text_and_answer_escape_what_reads_as_syntax_and_unescape_undoes_it() {
        // Arrange

        let text = r"Use {{name}}, {a} and \{ here: a::b";
        let answer = r"{{Vec::std}} a:b";

        // Act

        let escaped_text = escape_cloze_text(text, Beside::default());
        let escaped_answer = escape_cloze_answer(answer);

        // Assert

        assert_eq!(r"Use \{\{name\}\}, {a} and \\{ here: a::b", escaped_text);
        assert_eq!(r"\{\{Vec\:\:std\}\} a:b", escaped_answer);
        assert!(clozes(&escaped_text).is_empty());
        assert_eq!(text, unescape_cloze_text(&escaped_text));
        assert_eq!(answer, unescape_cloze_text(&escaped_answer));
    }

    #[test]
    fn find_clozes_after_an_interpolation_in_code_finds_it() {
        // Arrange

        let text: Vec<char> = "${name}{{suffix}}".chars().collect();

        // Act

        let [in_text, in_code] =
            [BlockKind::Text, BlockKind::Code].map(|kind| find_clozes(&text, kind).len());

        // Assert

        assert_eq!((0, 1), (in_text, in_code));
    }

    #[test]
    fn has_stray_opening_only_when_braces_open_no_cloze() {
        // Arrange

        let stray = ["{{a}} {{b", "{{ }} {{a}}", "{{a {{b}} c}}"];
        let none = ["{{a}} b", r"$\frac{{a}}{b}$ {{c}}", r"\{\{a\}\} {{b}}"];

        // Act

        let has_stray = |text: &str| {
            let chars: Vec<char> = text.chars().collect();
            has_stray_opening(
                &chars,
                &find_clozes(&chars, BlockKind::Text),
                BlockKind::Text,
            )
        };

        // Assert

        assert_eq!([true; 3], stray.map(has_stray));
        assert_eq!([false; 3], none.map(has_stray));
    }

    #[test]
    fn find_clozes_text_hiding_nothing_returns_none() {
        // Arrange

        let texts = ["{{}}", "{{ }}", "{{open", r"$\frac{{a}}{b}", "{{$x^{2}}"];

        for text in texts {
            // Act

            let actual = clozes(text);

            // Assert

            assert!(actual.is_empty(), "{text}");
        }
    }

    #[test]
    fn read_clozes_answer_around_an_equation_keeps_it_and_the_text_around() {
        // Arrange

        let equation = json!({ "type": "equation", "equation": "E=mc" });
        let children = [
            json!({ "type": "text", "text": "so {{" }),
            equation.clone(),
            json!({ "type": "text", "text": "::law}} holds" }),
        ];

        // Act

        let actual = read_clozes(&children, BlockKind::Text).unwrap();

        // Assert

        assert_eq!(
            vec![
                Segment::Text(json!({ "type": "text", "text": "so " })),
                Segment::Cloze {
                    answer: vec![equation],
                    hint: Some("law".into())
                },
                Segment::Text(json!({ "type": "text", "text": " holds" })),
            ],
            actual
        );
    }

    #[test]
    fn read_clozes_highlight_over_the_syntax_reads_the_cloze_through_it() {
        // Arrange

        let children = [json!({
            "type": "highlight",
            "ids": ["extract-1"],
            "children": [{ "type": "text", "text": "in {{Paris}}" }]
        })];

        // Act

        let actual = read_clozes(&children, BlockKind::Text).unwrap();

        // Assert

        assert_eq!(
            vec![
                Segment::Text(json!({ "type": "text", "text": "in " })),
                Segment::Cloze {
                    answer: vec![json!({ "type": "text", "text": "Paris" })],
                    hint: None
                },
            ],
            actual
        );
    }

    #[test]
    fn read_clozes_link_over_the_syntax_reads_the_cloze_and_keeps_the_link() {
        // Arrange

        let link =
            |children: Value| json!({ "type": "link", "url": "https://a.b", "children": children });
        let children = [link(json!([
            { "type": "text", "text": "in {{Par" },
            { "type": "text", "text": "is", "format": 1 },
            { "type": "text", "text": "}} now" },
        ]))];

        // Act

        let actual = read_clozes(&children, BlockKind::Text).unwrap();

        // Assert

        assert_eq!(
            vec![
                Segment::Text(link(json!([{ "type": "text", "text": "in " }]))),
                Segment::Cloze {
                    answer: vec![link(json!([
                        { "type": "text", "text": "Par" },
                        { "type": "text", "text": "is", "format": 1 },
                    ]))],
                    hint: None
                },
                Segment::Text(link(json!([{ "type": "text", "text": " now" }]))),
            ],
            actual
        );
    }

    #[test]
    fn read_clozes_hint_not_written_yet_reads_as_none() {
        // Arrange

        let cases = ["{{Paris::...}}", "{{Paris::}}", "{{Paris:: … }}"];

        for text in cases {
            let children = [json!({ "type": "text", "text": text })];

            // Act

            let actual = read_clozes(&children, BlockKind::Text).unwrap();

            // Assert

            assert_eq!(
                vec![Segment::Cloze {
                    answer: vec![json!({ "type": "text", "text": "Paris" })],
                    hint: None
                }],
                actual,
                "{text}"
            );
        }
    }

    #[test]
    fn hide_clozes_in_text_with_clozes_returns_it_with_placeholders() {
        // Arrange

        let text = "{{Paris::city}} is in {{France}}\nnone here";

        // Act

        let actual = hide_clozes_in(text, "...", BlockKind::Text);

        // Assert

        assert_eq!("... is in ...\nnone here", actual);
    }
}
