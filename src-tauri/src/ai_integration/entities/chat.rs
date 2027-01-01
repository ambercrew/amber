use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Chat {
    id: Uuid,
    created_date: DateTime<Utc>,
    title: String,
}

/// The longest title taken from a prompt, in characters.
const MAX_PROMPT_TITLE_CHARS: usize = 60;

/// The title of a chat whose first prompt failed, until its next one.
const UNTITLED: &str = "New chat";

/// The title of a chat with only pictures sent, until its first prompt with text.
const PICTURE_TITLE: &str = "Picture";

impl Chat {
    /// A new chat titled with the start of its first prompt, until `ChatTitler` finds a better one.
    pub fn from_prompt(prompt: &str) -> Self {
        Self::new(None, prompt_title(prompt))
    }

    /// Whether the chat still has the title `from_prompt` gives it for `prompt`.
    pub fn is_titled_from(&self, prompt: &str) -> bool {
        self.title == prompt_title(prompt)
    }

    pub fn title_from_prompt(&mut self, prompt: &str) {
        self.title = prompt_title(prompt);
    }

    pub fn is_untitled(&self) -> bool {
        self.title == UNTITLED
    }

    pub fn set_untitled(&mut self) {
        self.title = UNTITLED.to_string();
    }

    pub fn new(id: Option<Uuid>, title: String) -> Self {
        Self {
            id: id.unwrap_or(Uuid::new_v4()),
            title,
            created_date: Utc::now(),
        }
    }

    pub fn new_unchecked(id: Uuid, created_date: DateTime<Utc>, title: String) -> Self {
        Self {
            id,
            title,
            created_date,
        }
    }

    pub fn id(&self) -> Uuid {
        self.id
    }

    pub fn title(&self) -> &str {
        &self.title
    }

    pub fn created_date(&self) -> DateTime<Utc> {
        self.created_date
    }

    pub fn set_title(&mut self, title: String) {
        self.title = title;
    }
}

/// The prompt's first line, cut short.
fn prompt_title(prompt: &str) -> String {
    let line = prompt.trim().lines().next().unwrap_or_default().trim_end();
    if line.is_empty() {
        return PICTURE_TITLE.to_string();
    }
    match line.char_indices().nth(MAX_PROMPT_TITLE_CHARS) {
        Some((end, _)) => format!("{}…", line[..end].trim_end()),
        None => line.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn from_prompt_long_multiline_prompt_titled_with_the_start_of_its_first_line() {
        // Arrange

        let short = "\n Explain this \nin detail";
        let long = "é".repeat(MAX_PROMPT_TITLE_CHARS + 1);

        // Act

        let actual = [short, &long].map(|prompt| Chat::from_prompt(prompt).title().to_string());

        // Assert

        let cut = format!("{}…", "é".repeat(MAX_PROMPT_TITLE_CHARS));
        assert_eq!(["Explain this".to_string(), cut], actual);
    }
}
