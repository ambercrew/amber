use serde::Deserialize;

#[derive(Deserialize)]
struct EditorState<C> {
    root: Root<C>,
}

#[derive(Deserialize)]
struct Root<C> {
    #[serde(default = "Vec::new")]
    children: Vec<C>,
}

/// The top-level blocks of a serialized Lexical state, each parsed as `C`, so a caller parses only what it
/// reads; `None` when it isn't a Lexical state.
pub(super) fn top_level_blocks<'a, C: Deserialize<'a>>(content: &'a str) -> Option<Vec<C>> {
    serde_json::from_str::<EditorState<C>>(content)
        .ok()
        .map(|state| state.root.children)
}

/// The level of a heading's `tag`, `h1` to `h6`.
pub(super) fn heading_level(tag: &str) -> Option<u8> {
    tag.strip_prefix('h')?
        .parse::<u8>()
        .ok()
        .filter(|level| (1..=6).contains(level))
}
