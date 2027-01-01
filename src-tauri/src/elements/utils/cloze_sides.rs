//! Reading a cloze's one text as a question and an answer, and back.

use serde_json::{Value, json};

use crate::elements::utils::cloze_answers::{
    Answers, BackAnswers, comparable, find_answers, is_plain_text, text_of,
};
use crate::elements::utils::cloze_rewrite::Rewrite;
use crate::elements::utils::cloze_syntax::{
    BlockKind, Segment, escape_cloze_hint, is_readable, read_clozes, unescape_cloze_text,
};
use crate::elements::utils::lexical_json::{
    CLOZE_HIDDEN_NODE_TYPE, TEXT_BLOCK_TYPES, children_of, element, for_each_value_mut, text_field,
    type_of, walk,
};
use crate::elements::value_objects::card_sides::CardSides;
use crate::elements::value_objects::lexical_document::LexicalDocument;

const CLOZE_PLACEHOLDER: &str = "[...]";

/// The text and extra of a card whose `front` hides text, its answers taken from `back`, which keeps their
/// formatting. `None` when the front hides nothing.
pub fn cloze_from_sides(
    front: &LexicalDocument,
    back: &LexicalDocument,
    back_answers: BackAnswers,
) -> Option<(LexicalDocument, Option<LexicalDocument>)> {
    let mut front = front.parse()?;
    let hidden = hidden_texts(&front);
    if hidden.is_empty() {
        return None;
    }
    let parsed_back = back.parse().unwrap_or_default();
    let found = find_answers(children_of(&parsed_back["root"]), &hidden, back_answers);

    let extra = match &found {
        Some(found) => LexicalDocument::from_blocks(found.rest.clone()),
        None if only_repeats(&front, &parsed_back, &hidden) => LexicalDocument::default(),
        None => back.clone(),
    };
    let Answers { answers, .. } = found.unwrap_or_default();
    // Only the placeholders are clozes here, so braces already in the text (a template's `{{name}}`) stay text.
    Rewrite::EscapeText.apply_to(&mut front);
    fill_placeholders(&mut front, &mut answers.into_iter());
    let extra = Some(extra).filter(|extra| !extra.is_blank());
    Some((front.to_string().into(), extra))
}

/// A cloze's text with its clozes hidden, and what they hide, a paragraph each, above the extra.
pub fn sides_of_cloze(text: &LexicalDocument, extra: Option<&LexicalDocument>) -> CardSides {
    let as_is = || CardSides {
        front: text.clone(),
        back: extra.cloned().unwrap_or_default(),
    };
    let Some(mut front) = text.parse() else {
        return as_is();
    };
    let mut blocks = Vec::new();
    hide_clozes(&mut front, &mut blocks);
    if blocks.is_empty() {
        return CardSides {
            front: Rewrite::Unescape.code_in(text),
            ..as_is()
        };
    }
    // What's read without the syntax takes its escaped braces as written.
    Rewrite::Unescape.apply_to(&mut front);
    blocks
        .iter_mut()
        .for_each(|block| Rewrite::Unescape.apply_to(block));
    let extra = extra.and_then(LexicalDocument::parse).unwrap_or_default();
    blocks.extend_from_slice(children_of(&extra["root"]));
    CardSides {
        front: front.to_string().into(),
        back: LexicalDocument::from_blocks(blocks),
    }
}

/// What each placeholder on a front hides, as `comparable` gives it.
fn hidden_texts(front: &Value) -> Vec<String> {
    let mut texts = Vec::new();
    walk(front, &mut |node| {
        if type_of(node) == CLOZE_HIDDEN_NODE_TYPE {
            texts.push(comparable(&text_field(node, "hiddenText")));
        }
    });
    texts
}

/// Whether the back only repeats the answers, or as some templates do, the whole text.
fn only_repeats(front: &Value, back: &Value, hidden: &[String]) -> bool {
    is_plain_text(back)
        && [comparable(&text_of(front)), hidden.concat()].contains(&comparable(&text_of(back)))
}

/// A text node with `text` and Lexical's usual fields.
fn text_node(text: &str) -> Value {
    json!({
        "type": "text", "version": 1, "detail": 0, "format": 0, "mode": "normal", "style": "",
        "text": text,
    })
}

/// A text hiding nothing yet as a cloze's: its code's own `{{` stay code, while those in text may be meant as clozes.
pub fn cloze_from_text(text: &LexicalDocument) -> LexicalDocument {
    Rewrite::EscapeText.code_in(text)
}

/// Writes each placeholder as a cloze of its answer, `{{answer::hint}}`, or of the text it remembers when
/// there's none.
fn fill_placeholders(node: &mut Value, answers: &mut impl Iterator<Item = Vec<Value>>) {
    let Some(children) = node.get_mut("children").and_then(Value::as_array_mut) else {
        for_each_value_mut(node, |value| fill_placeholders(value, answers));
        return;
    };
    let mut filled = Vec::with_capacity(children.len());
    for mut child in std::mem::take(children) {
        if type_of(&child) != CLOZE_HIDDEN_NODE_TYPE {
            fill_placeholders(&mut child, answers);
            filled.push(child);
            continue;
        }
        let placeholder = text_field(&child, "text");
        let hint = placeholder
            .strip_prefix('[')
            .and_then(|text| text.strip_suffix(']'))
            .filter(|hint| !hint.is_empty() && *hint != "...");
        let mut answer = answers.next().unwrap_or_else(|| {
            let hidden = text_field(&child, "hiddenText");
            if hidden.is_empty() {
                Vec::new()
            } else {
                lines_as_nodes(&hidden)
            }
        });
        answer
            .iter_mut()
            .for_each(|node| Rewrite::EscapeAnswer.apply_to(node));
        let close = hint.map_or("}}".to_string(), |hint| {
            format!("::{}}}}}", escape_cloze_hint(hint))
        });
        filled.push(text_node("{{"));
        filled.extend(answer);
        filled.push(text_node(&close));
    }
    *children = filled;
}

/// A remembered text's nodes, its lines apart as Lexical keeps them.
fn lines_as_nodes(text: &str) -> Vec<Value> {
    let mut nodes = Vec::new();
    for (index, line) in text.split('\n').enumerate() {
        if index > 0 {
            nodes.push(json!({ "type": "linebreak", "version": 1 }));
        }
        if !line.is_empty() {
            nodes.push(text_node(line));
        }
    }
    nodes
}

/// Replaces each cloze with its placeholder, adding what it hid to `answers` as a paragraph.
fn hide_clozes(node: &mut Value, answers: &mut Vec<Value>) {
    let kind = BlockKind::of(node);
    if (kind == BlockKind::Code || TEXT_BLOCK_TYPES.contains(&type_of(node)))
        && let Some(segments) = read_clozes(children_of(node), kind)
    {
        node["children"] = segments
            .into_iter()
            .map(|segment| match segment {
                Segment::Text(text) => text,
                Segment::Cloze { answer, hint } => {
                    let placeholder = hint.map_or(CLOZE_PLACEHOLDER.to_string(), |hint| {
                        format!("[{}]", unescape_cloze_text(&hint))
                    });
                    let hidden =
                        unescape_cloze_text(&answer.iter().map(text_of).collect::<String>());
                    answers.push(element(
                        "paragraph",
                        match kind {
                            BlockKind::Code => as_text(answer),
                            BlockKind::Text => answer,
                        },
                    ));
                    json!({
                        "type": CLOZE_HIDDEN_NODE_TYPE,
                        "version": 1,
                        "detail": 0,
                        "format": 0,
                        "mode": "normal",
                        "style": "",
                        "text": placeholder,
                        "hiddenText": hidden,
                    })
                }
            })
            .collect();
        return;
    }
    for_each_value_mut(node, |value| hide_clozes(value, answers));
}

/// A code block's tokens as plain text, which is all they are outside one.
fn as_text(nodes: Vec<Value>) -> Vec<Value> {
    nodes
        .into_iter()
        .map(|node| match is_readable(&node) {
            true => text_node(&text_field(&node, "text")),
            false => node,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(text: &str) -> Value {
        json!({ "type": "text", "text": text })
    }

    fn hidden(answer: &str, placeholder: &str) -> Value {
        json!({ "type": "cloze-hidden", "text": placeholder, "hiddenText": answer })
    }

    fn paragraph(children: &[Value]) -> Value {
        json!({ "type": "paragraph", "children": children })
    }

    fn doc(blocks: &[Value]) -> LexicalDocument {
        json!({ "root": { "type": "root", "children": blocks } })
            .to_string()
            .into()
    }

    /// The clozes' hints and answers, in order.
    fn clozes(document: &str) -> Vec<(Option<String>, Value)> {
        fn walk(node: &Value, out: &mut Vec<(Option<String>, Value)>) {
            if let Some(segments) = read_clozes(children_of(node), BlockKind::of(node)) {
                for segment in segments {
                    if let Segment::Cloze { answer, hint } = segment {
                        out.push((hint, json!(answer)));
                    }
                }
                return;
            }
            children_of(node).iter().for_each(|child| walk(child, out));
        }
        let mut out = Vec::new();
        let parsed: Value = serde_json::from_str(document).unwrap();
        walk(&parsed["root"], &mut out);
        out
    }

    fn front(placeholders: &[Value]) -> LexicalDocument {
        let mut children = vec![text("About ")];
        children.extend_from_slice(placeholders);
        doc(&[paragraph(&children)])
    }

    #[test]
    fn cloze_from_sides_matching_back_keeps_its_formatting_and_the_hint() {
        // Arrange

        let equation = json!({ "type": "equation", "equation": "E=mc" });
        let front = front(&[hidden("$E=mc$", "[formula]")]);
        let back = doc(&[paragraph(std::slice::from_ref(&equation))]);

        // Act

        let (text, extra) = cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Assert

        let expected = vec![(Some("formula".to_string()), json!([equation]))];
        assert_eq!(expected, clozes(&text));
        assert_eq!(None, extra);
    }

    #[test]
    fn cloze_from_sides_notes_below_the_answer_become_the_extra() {
        // Arrange

        let front = front(&[hidden("Paris", "[...]")]);
        let line_break = json!({ "type": "linebreak" });
        let back = doc(&[paragraph(&[text("Paris"), line_break, text("A note")])]);

        // Act

        let (text_json, extra) =
            cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Assert

        assert_eq!(vec![(None, json!([text("Paris")]))], clozes(&text_json));
        assert_eq!(
            "A note",
            text_of(&serde_json::from_str(&extra.unwrap()).unwrap())
        );
    }

    #[test]
    fn cloze_from_sides_several_parts_on_one_line_fills_each_from_the_front() {
        // Arrange

        let front = front(&[hidden("Rome", "[...]"), hidden("Paris", "[...]")]);
        let back = doc(&[paragraph(&[text("Rome, Paris")])]);

        // Act

        let (text, extra) = cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Assert

        let answers: Vec<String> = clozes(&text)
            .iter()
            .map(|(_, children)| children[0]["text"].as_str().unwrap().to_string())
            .collect();
        assert_eq!(vec!["Rome", "Paris"], answers);
        assert_eq!(None, extra);
    }

    #[test]
    fn cloze_from_sides_several_formatted_parts_on_one_line_keeps_each_whole() {
        // Arrange

        let front = front(&[hidden(r"\(x^2\)", "[...]"), hidden("b", "[...]")]);
        let equation = json!({ "type": "equation", "equation": "x^2" });
        let bold = json!({ "type": "text", "text": "b", "format": 1 });
        let image = json!({ "type": "image", "src": "x" });
        let line = [
            equation.clone(),
            text(", "),
            bold.clone(),
            text(" "),
            image.clone(),
        ];
        let back = doc(&[paragraph(&line)]);

        // Act

        let (text_json, extra) =
            cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Assert

        let expected = vec![
            (None, json!([equation])),
            (None, json!([bold, text(" "), image])),
        ];
        assert_eq!(expected, clozes(&text_json));
        assert_eq!(None, extra);
    }

    #[test]
    fn cloze_from_sides_a_line_for_each_part_fills_them_and_keeps_the_rest() {
        // Arrange

        let front = front(&[hidden("$a$", "[...]"), hidden("b", "[...]")]);
        let equation = json!({ "type": "equation", "equation": "a" });
        let line_break = json!({ "type": "linebreak" });
        let back = doc(&[paragraph(&[
            equation.clone(),
            line_break.clone(),
            text("b"),
            line_break,
            text("A note"),
        ])]);

        // Act

        let (text_json, extra) =
            cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Assert

        let expected = vec![(None, json!([equation])), (None, json!([text("b")]))];
        assert_eq!(expected, clozes(&text_json));
        assert_eq!("A note", extra.unwrap().plain_text());
    }

    #[test]
    fn sides_of_cloze_hiding_an_equation_read_back_returns_the_same_cloze() {
        // Arrange

        let equation = json!({ "type": "equation", "equation": "E=mc^2" });
        let front = front(&[hidden("$E=mc^2$", "[...]"), hidden("energy $E$", "[...]")]);
        let energy = json!({ "type": "equation", "equation": "E" });
        let back = doc(&[
            paragraph(std::slice::from_ref(&equation)),
            paragraph(&[text("energy "), energy]),
        ]);
        let cloze = cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Act

        let sides = sides_of_cloze(&cloze.0, cloze.1.as_ref());

        // Assert

        assert_eq!(json!([equation]), clozes(&cloze.0)[0].1);
        assert_eq!(
            Some(cloze),
            cloze_from_sides(&sides.front, &sides.back, BackAnswers::WhenMatching)
        );
    }

    #[test]
    fn cloze_from_sides_back_saying_something_else_is_the_answer_only_once_edited() {
        // Arrange

        let front = front(&[hidden("Paris", "[...]")]);
        let back = doc(&[paragraph(&[text("Lyon")])]);

        // Act

        let [kept, edited] = [BackAnswers::WhenMatching, BackAnswers::Always]
            .map(|answers| cloze_from_sides(&front, &back, answers).unwrap());

        // Assert

        assert_eq!("Paris", clozes(&kept.0)[0].1[0]["text"]);
        assert_eq!(Some(back), kept.1);
        assert_eq!("Lyon", clozes(&edited.0)[0].1[0]["text"]);
        assert_eq!(None, edited.1);
    }

    #[test]
    fn cloze_from_sides_back_listing_the_answers_fills_each_item_and_leaves_no_extra() {
        // Arrange

        let item = |children: &[Value]| json!({ "type": "listitem", "children": children });
        let list = |items: &[Value]| doc(&[json!({ "type": "list", "children": items })]);
        let front = list(&[
            item(&[hidden("Rome", "[...]")]),
            item(&[hidden("Paris", "[...]")]),
        ]);
        let bold = json!({ "type": "text", "text": "Rome", "format": 1 });
        let back = list(&[item(std::slice::from_ref(&bold)), item(&[text("Paris")])]);

        // Act

        let (text_json, extra) =
            cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Assert

        let expected = vec![(None, json!([bold])), (None, json!([text("Paris")]))];
        assert_eq!(expected, clozes(&text_json));
        assert_eq!(None, extra);
    }

    #[test]
    fn cloze_from_sides_answers_in_one_item_of_a_list_keeps_the_list_whole() {
        // Arrange

        let item = |children: &[Value]| json!({ "type": "listitem", "children": children });
        let front = front(&[
            hidden("Rome", "[...]"),
            text(" and "),
            hidden("Paris", "[...]"),
        ]);
        let back = doc(&[json!({ "type": "list", "children": [
            item(&[text("Rome, Paris")]),
            item(&[text("A note")]),
        ] })]);

        // Act

        let (_, extra) = cloze_from_sides(&front, &back, BackAnswers::Always).unwrap();

        // Assert

        let extra = extra.and_then(|extra| extra.parse()).unwrap_or_default();
        assert!(
            children_of(&extra["root"])
                .iter()
                .all(|block| type_of(block) != "listitem")
        );
    }

    #[test]
    fn cloze_from_sides_image_on_the_back_stays_as_extra() {
        // Arrange

        let front = front(&[hidden("Paris", "[...]")]);
        let back = doc(&[paragraph(&[json!({ "type": "image", "src": "x" })])]);

        // Act

        let (_, extra) = cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Assert

        assert_eq!(Some(back), extra);
    }

    #[test]
    fn cloze_from_sides_front_hiding_nothing_returns_none() {
        // Arrange

        let front = doc(&[paragraph(&[text("Q")])]);

        // Act

        let actual = cloze_from_sides(
            &front,
            &LexicalDocument::default(),
            BackAnswers::WhenMatching,
        );

        // Assert

        assert_eq!(None, actual);
    }

    #[test]
    fn cloze_from_sides_answer_with_its_own_separator_keeps_it_whole() {
        // Arrange

        let front = front(&[hidden("std::vector", "[...]")]);
        let back = doc(&[paragraph(&[text("std::vector")])]);

        // Act

        let (content, _) = cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Assert

        assert_eq!(
            vec![(None, json!([text(r"std\:\:vector")]))],
            clozes(&content)
        );
    }

    #[test]
    fn cloze_from_sides_braces_already_in_the_text_stay_text() {
        // Arrange

        let front = doc(&[paragraph(&[
            text("Use {{name}} for "),
            hidden("Vue", "[...]"),
        ])]);

        // Act

        let (content, _) = cloze_from_sides(
            &front,
            &LexicalDocument::default(),
            BackAnswers::WhenMatching,
        )
        .unwrap();

        // Assert

        assert_eq!(vec![(None, json!([text_node("Vue")]))], clozes(&content));
        assert!(content.to_string().contains(r"Use \\{\\{name\\}\\} for "));
    }

    #[test]
    fn cloze_from_sides_answer_written_in_braces_keeps_them_whole_and_reads_back_without_escapes() {
        // Arrange

        let front = front(&[hidden("{{Vec::std}}", "[...]")]);

        // Act

        let (content, extra) = cloze_from_sides(
            &front,
            &LexicalDocument::default(),
            BackAnswers::WhenMatching,
        )
        .unwrap();

        // Assert

        assert_eq!(
            vec![(None, json!([text_node(r"\{\{Vec\:\:std\}\}")]))],
            clozes(&content)
        );
        let sides = sides_of_cloze(&content, extra.as_ref());
        assert_eq!(
            vec!["{{Vec::std}}"],
            hidden_texts(&sides.front.parse().unwrap())
        );
    }

    #[test]
    fn sides_of_cloze_in_a_code_block_hides_it_and_reads_back_the_same_text() {
        // Arrange

        let token = |text: &str| json!({ "type": "code-highlight", "text": text });
        let line_break = json!({ "type": "linebreak" });
        let code = |children: &[Value]| json!({ "type": "code", "children": children });
        let text = doc(&[code(&[
            token(r"a(\{"),
            token(r"\{ x }}, {"),
            token("{f("),
            line_break.clone(),
            token("1)"),
            token("}})"),
        ])]);

        // Act

        let sides = sides_of_cloze(&text, None);
        let (again, extra) =
            cloze_from_sides(&sides.front, &sides.back, BackAnswers::WhenMatching).unwrap();

        // Assert

        let front = sides.front.parse().unwrap();
        assert_eq!(vec!["f(1)"], hidden_texts(&front));
        assert_eq!(
            "a({{ x }}, ",
            children_of(&front["root"])[0]["children"][0]["text"]
        );
        assert_eq!("f(1)", sides.back.plain_text());
        assert!(!sides.back.contains("code-highlight"));
        assert_eq!(None, extra);
        assert_eq!(
            vec![(None, json!([text_node("f("), line_break, text_node("1)")]))],
            clozes(&again)
        );
    }

    #[test]
    fn cloze_from_sides_code_right_beside_a_placeholder_keeps_the_cloze_apart() {
        // Arrange

        let cases = [
            ("value={", "}", r"value=\{{{x}}\}"),
            (r"\", "", r"\\{{x}}"),
            ("${name}", ";", "${name}{{x}};"),
        ];

        for (before, after, expected) in cases {
            let code = json!({ "type": "code", "children": [
                text(before), hidden("x", "[...]"), text(after),
            ] });

            // Act

            let (content, _) = cloze_from_sides(
                &doc(&[code]),
                &LexicalDocument::default(),
                BackAnswers::WhenMatching,
            )
            .unwrap();

            // Assert

            assert_eq!(expected, content.plain_text());
            assert_eq!(vec![(None, json!([text_node("x")]))], clozes(&content));
            let front = sides_of_cloze(&content, None).front;
            assert_eq!(format!("{before}[...]{after}"), front.plain_text());
        }
    }

    #[test]
    fn sides_of_cloze_code_with_braces_on_lines_of_their_own_keeps_its_backslashes() {
        // Arrange

        let code = json!({ "type": "code", "children": [
            text("{"), json!({ "type": "linebreak" }), text(r#"{"re": "\\d"}"#),
        ] });
        let cloze = doc(&[paragraph(&[text("{{a}}")]), code.clone()]);

        // Act

        let front = sides_of_cloze(&cloze, None).front;

        // Assert

        assert_eq!(code, children_of(&front.parse().unwrap()["root"])[1]);
    }

    #[test]
    fn cloze_from_sides_answer_over_lines_the_back_no_longer_holds_keeps_its_lines() {
        // Arrange

        let line_break = json!({ "type": "linebreak", "version": 1 });
        let code = json!({ "type": "code", "children": [
            text("{{x = 1"), line_break.clone(), text("y = 2}}"),
        ] });
        let front = sides_of_cloze(&doc(&[code]), None).front;
        let back = doc(&[paragraph(&[text("Something else")])]);

        // Act

        let (content, _) = cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Assert

        let expected = json!([text_node("x = 1"), line_break, text_node("y = 2")]);
        assert_eq!(vec![(None, expected)], clozes(&content));
    }

    #[test]
    fn cloze_from_sides_code_without_syntax_keeps_its_backslashes() {
        // Arrange

        let code = json!({ "type": "code", "children": [text(r#""\\d\{""#)] });
        let front = doc(&[paragraph(&[hidden("Paris", "[...]")]), code.clone()]);

        // Act

        let (content, _) = cloze_from_sides(
            &front,
            &LexicalDocument::default(),
            BackAnswers::WhenMatching,
        )
        .unwrap();
        let sides = sides_of_cloze(&content, None);

        // Assert

        for document in [content, sides.front] {
            assert_eq!(code, children_of(&document.parse().unwrap()["root"])[1]);
        }
    }

    #[test]
    fn sides_of_cloze_escape_saved_apart_from_its_brace_is_undone() {
        // Arrange

        let text = doc(&[paragraph(&[
            text("\\"),
            text("{"),
            text("\\"),
            text("{a"),
            text(" {{b}}"),
        ])]);

        // Act

        let sides = sides_of_cloze(&text, None);

        // Assert

        assert_eq!("{{a [...]", sides.front.plain_text());
    }

    #[test]
    fn sides_of_cloze_read_back_returns_the_same_cloze() {
        // Arrange

        let front = front(&[hidden("Rome", "[...]"), hidden("Paris", "[city]")]);
        let back = doc(&[
            paragraph(&[json!({ "type": "text", "text": "Rome", "format": 1 })]),
            paragraph(&[text("Paris")]),
            paragraph(&[text("A note")]),
        ]);
        let (text, extra) = cloze_from_sides(&front, &back, BackAnswers::WhenMatching).unwrap();

        // Act

        let sides = sides_of_cloze(&text, extra.as_ref());

        // Assert

        assert_eq!(
            vec!["Rome", "Paris"],
            hidden_texts(&sides.front.parse().unwrap())
        );
        let again = cloze_from_sides(&sides.front, &sides.back, BackAnswers::WhenMatching).unwrap();
        assert_eq!((text, extra), again);
    }
}
