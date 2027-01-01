//! Escaping what would read as cloze syntax in a text, and taking the escapes out again.

use serde_json::Value;

use crate::elements::utils::cloze_answers::text_of;
use crate::elements::utils::cloze_syntax::{
    Beside, BlockKind, code_holds_syntax, escape_cloze_answer, escape_cloze_text, is_readable,
    unescape_cloze_text,
};
use crate::elements::utils::lexical_json::{
    CLOZE_HIDDEN_NODE_TYPE, for_each_value_mut, text_field, type_of, walk,
};
use crate::elements::value_objects::lexical_document::LexicalDocument;

/// What to do to the text the cloze syntax is read in.
#[derive(Clone, Copy)]
pub(super) enum Rewrite {
    /// Text around the clozes, which are still placeholders.
    EscapeText,
    /// Text inside a cloze.
    EscapeAnswer,
    Unescape,
}

impl Rewrite {
    fn text(self, text: &str, beside: Beside) -> String {
        match self {
            Self::EscapeText => escape_cloze_text(text, beside),
            Self::EscapeAnswer => escape_cloze_answer(text),
            Self::Unescape => unescape_cloze_text(text),
        }
    }

    pub(super) fn apply_to(self, node: &mut Value) {
        let kind = BlockKind::of(node);
        if kind == BlockKind::Code && !reads_code(node) {
            return;
        }
        if is_readable(node) {
            node["text"] = Value::String(self.text(&text_field(node, "text"), Beside::default()));
            return;
        }
        let Some(children) = node.get_mut("children").and_then(Value::as_array_mut) else {
            for_each_value_mut(node, |value| self.apply_to(value));
            return;
        };
        join_texts(children, kind);
        let is_placeholder: Vec<bool> = children
            .iter()
            .map(|child| type_of(child) == CLOZE_HIDDEN_NODE_TYPE)
            .collect();
        for (index, child) in children.iter_mut().enumerate() {
            if is_readable(child) {
                let beside = Beside {
                    cloze_before: index > 0 && is_placeholder[index - 1],
                    cloze_after: is_placeholder.get(index + 1) == Some(&true),
                };
                child["text"] = Value::String(self.text(&text_field(child, "text"), beside));
            } else {
                self.apply_to(child);
            }
        }
    }

    /// The text with only its code blocks rewritten, the very same when that changes nothing.
    pub(super) fn code_in(self, text: &LexicalDocument) -> LexicalDocument {
        let Some(parsed) = text.parse() else {
            return text.clone();
        };
        let mut rewritten = parsed.clone();
        self.apply_to_code(&mut rewritten);
        if rewritten == parsed {
            text.clone()
        } else {
            rewritten.to_string().into()
        }
    }

    fn apply_to_code(self, node: &mut Value) {
        match BlockKind::of(node) {
            BlockKind::Code => self.apply_to(node),
            BlockKind::Text => for_each_value_mut(node, |value| self.apply_to_code(value)),
        }
    }
}

/// Whether the cloze syntax is read in a code block: it holds some, or a placeholder for it.
fn reads_code(code: &Value) -> bool {
    let mut has_placeholder = false;
    walk(code, &mut |node| {
        has_placeholder |= type_of(node) == CLOZE_HIDDEN_NODE_TYPE;
    });
    has_placeholder || code_holds_syntax(&text_of(code))
}

/// Joins texts side by side that look alike, as the editor saves a `\` apart from what it escapes, and code a token
/// at a time.
fn join_texts(children: &mut Vec<Value>, kind: BlockKind) {
    let without_text = |node: &Value| {
        let mut node = node.clone();
        node["text"] = Value::Null;
        node
    };
    children.dedup_by(|next, node| {
        let alike = is_readable(node)
            && is_readable(next)
            && (kind == BlockKind::Code || without_text(node) == without_text(next));
        if alike {
            node["text"] = Value::String(text_field(node, "text") + &text_field(next, "text"));
        }
        alike
    });
}
