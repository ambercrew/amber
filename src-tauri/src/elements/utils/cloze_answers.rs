//! Finding a cloze's answers on the back of a card made as two sides, as Anki and older cards hold them.

use std::collections::VecDeque;

use serde_json::Value;

use crate::elements::utils::lexical_json::{
    CLOZE_HIDDEN_NODE_TYPE, TEXT_BLOCK_TYPES, children_of, type_of,
};

/// When a back's blocks are taken as what the front hides; what isn't goes to the extra.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum BackAnswers {
    /// Only where they say the same, so a note on the back never replaces the answer.
    WhenMatching,
    /// Also where they differ, as the back was edited since.
    Always,
}

/// Each hidden part's answer, its nodes in order, and the blocks after them.
#[derive(Default)]
pub(super) struct Answers {
    pub(super) answers: Vec<Vec<Value>>,
    pub(super) rest: Vec<Value>,
}

impl Answers {
    /// The first `count` blocks as the answers, a block each.
    fn first_blocks(blocks: &[Value], count: usize) -> Self {
        Self {
            answers: blocks[..count]
                .iter()
                .map(|block| children_of(block).to_vec())
                .collect(),
            rest: blocks[count..].to_vec(),
        }
    }
}

/// The answers to the parts that say `hidden` (as `comparable` gives them), in the back's `blocks`.
pub(super) fn find_answers(
    blocks: &[Value],
    hidden: &[String],
    back_answers: BackAnswers,
) -> Option<Answers> {
    let count = hidden.len();
    // A cloze per item of a list has that list on the back. Only taken whole, as its items can't stand
    // outside the list.
    let items = lines_of(blocks);
    let whole = if items.len() == count { &items } else { blocks };
    let fill_inline = whole.len() >= count
        && whole[..count].iter().all(|block| {
            TEXT_BLOCK_TYPES.contains(&type_of(block)) && !children_of(block).is_empty()
        });
    let blocks_match = fill_inline
        && whole
            .iter()
            .zip(hidden)
            .all(|(block, hidden)| comparable(&text_of(block)) == *hidden);
    if blocks_match {
        return Some(Answers::first_blocks(whole, count));
    }
    answers_on_lines(blocks, hidden)
        .or_else(|| answers_on_one_line(blocks, hidden))
        .or_else(|| {
            (fill_inline && back_answers == BackAnswers::Always)
                .then(|| Answers::first_blocks(whole, count))
        })
}

/// The blocks, with each list's items in its place.
fn lines_of(blocks: &[Value]) -> Vec<Value> {
    blocks
        .iter()
        .flat_map(|block| match type_of(block) {
            "list" => lines_of(children_of(block)),
            _ => vec![block.clone()],
        })
        .collect()
}

/// The back's first line, and what follows it.
fn split_first_line(blocks: &[Value]) -> Option<(Vec<Value>, Vec<Value>)> {
    let (block, below) = blocks.split_first()?;
    if !TEXT_BLOCK_TYPES.contains(&type_of(block)) {
        return None;
    }
    let children = children_of(block);
    let end = children
        .iter()
        .position(|child| type_of(child) == "linebreak")
        .unwrap_or(children.len());
    if end == 0 {
        return None;
    }
    let mut rest = Vec::new();
    let rest_of_block = children.get(end + 1..).unwrap_or_default();
    if !rest_of_block.is_empty() {
        let mut block = block.clone();
        block["children"] = rest_of_block.into();
        rest.push(block);
    }
    rest.extend_from_slice(below);
    Some((children[..end].to_vec(), rest))
}

fn line_text(line: &[Value]) -> String {
    comparable(&line.iter().map(text_of).collect::<String>())
}

/// The answers when the back starts with a line for each, and what follows them.
fn answers_on_lines(blocks: &[Value], hidden: &[String]) -> Option<Answers> {
    let mut answers = Vec::with_capacity(hidden.len());
    let mut rest = blocks.to_vec();
    for hidden in hidden {
        let (line, below) = split_first_line(&rest)?;
        if line_text(&line) != *hidden {
            return None;
        }
        answers.push(line);
        rest = below;
    }
    Some(Answers { answers, rest })
}

/// The answers when the back's first line holds them all, as an imported cloze hiding several parts has
/// them, separated by commas. `None` too when they can't be told apart without losing something.
fn answers_on_one_line(blocks: &[Value], hidden: &[String]) -> Option<Answers> {
    let (line, rest) = split_first_line(blocks)?;
    if ![hidden.concat(), hidden.join(",")].contains(&line_text(&line)) {
        return None;
    }
    if let Some(answers) = split_between(&line, hidden) {
        return Some(Answers { answers, rest });
    }
    // Left to what the placeholders remember, which says all a plain line does.
    line.iter().all(is_plain_text).then_some(Answers {
        answers: Vec::new(),
        rest,
    })
}

/// The line's nodes by the hidden part they belong to, splitting a text that spans several.
fn split_between(line: &[Value], hidden: &[String]) -> Option<Vec<Vec<Value>>> {
    let mut nodes: VecDeque<Value> = line.iter().cloned().collect();
    let mut answers = Vec::with_capacity(hidden.len());
    for (index, hidden) in hidden.iter().enumerate() {
        if index > 0 {
            skip_separator(&mut nodes);
        }
        let mut answer = Vec::new();
        let mut missing = hidden.as_str();
        while !missing.is_empty() {
            let node = nodes.pop_front()?;
            let text = comparable(&text_of(&node));
            if let Some(left) = missing.strip_prefix(text.as_str()) {
                missing = left;
                answer.push(node);
                continue;
            }
            let (taken, left) = split_text(node, missing)?;
            answer.push(taken);
            nodes.push_front(left);
            missing = "";
        }
        // An image, say, which no text tells, goes with the part before it.
        while nodes
            .front()
            .is_some_and(|node| comparable(&text_of(node)).is_empty())
        {
            answer.extend(nodes.pop_front());
        }
        answers.push(answer);
    }
    nodes.is_empty().then_some(answers)
}

fn skip_separator(nodes: &mut VecDeque<Value>) {
    let Some(node) = nodes.front_mut() else {
        return;
    };
    let Some(text) = node["text"].as_str() else {
        return;
    };
    let text = text.trim_start();
    let text = text.strip_prefix(',').unwrap_or(text).trim_start();
    if text.is_empty() {
        nodes.pop_front();
    } else {
        node["text"] = text.to_string().into();
    }
}

/// Splits a text node after the part that says `start`.
fn split_text(node: Value, start: &str) -> Option<(Value, Value)> {
    let text = node["text"].as_str()?;
    let at = text
        .char_indices()
        .map(|(index, ch)| index + ch.len_utf8())
        .find(|end| comparable(&text[..*end]) == start)?;
    let with_text = |text: &str| {
        let mut part = node.clone();
        part["text"] = text.into();
        part
    };
    Some((with_text(&text[..at]), with_text(&text[at..])))
}

/// The text as a placeholder remembers it: what it hides, and equations as TeX.
pub(super) fn text_of(node: &Value) -> String {
    if let Some(root) = node.get("root") {
        return text_of(root);
    }
    let text = |field: &str| node[field].as_str().unwrap_or_default().to_string();
    match type_of(node) {
        CLOZE_HIDDEN_NODE_TYPE => text("hiddenText"),
        "equation" => format!("${}$", text("equation")),
        "linebreak" => "\n".into(),
        _ if node["text"].is_string() => text("text"),
        _ => children_of(node).iter().map(text_of).collect(),
    }
}

/// Whether the content's text tells all of it: it has no image, equation or formatting.
pub(super) fn is_plain_text(node: &Value) -> bool {
    if let Some(root) = node.get("root") {
        return is_plain_text(root);
    }
    match node.get("children") {
        Some(_) => children_of(node).iter().all(is_plain_text),
        None => {
            node.is_null()
                || type_of(node) == "linebreak"
                || (node["text"].is_string() && node["format"].as_i64().unwrap_or(0) == 0)
        }
    }
}

/// Leaves out what differs between a side and a remembered text: whitespace, TeX and Markdown marks.
pub(super) fn comparable(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '\\' {
            chars.next_if(|next| "()[]".contains(*next));
        } else if !ch.is_whitespace() && !"$*_`~".contains(ch) {
            out.push(ch);
        }
    }
    out
}
