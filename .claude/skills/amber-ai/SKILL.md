---
name: amber-ai
description: >
    How Amber's AI assistant works and how to extend it. Use this skill when: (1) adding a new
    tool the AI agent can call (e.g. creating, editing or searching elements), (2) making a tool
    require the user's approval or changing what the approval card shows, (3) adding a new AI
    provider (LLM backend) next to Ollama, OpenAI, OpenRouter and Gemini, (4) touching
    the AI chat streaming, tool calls, approvals or document search, or (5) any task involving
    `ai_integration/`, `AppTool`, `AppTools`, `ToolsProvider`, `ApprovalHook`, `MultiClient`,
    `AiProvider`, `rig`, or `src/features/Ai`.
---

# Amber AI

Built on [`rig`](https://docs.rs/rig-core) `=0.47.2`. The backend lives in
`src-tauri/src/ai_integration/`, the UI in `src/features/Ai/`, and the API wrappers in
`src/api/aiIntegration/`. Read the code there for how a turn flows; this skill covers the rules
that aren't obvious from it.

## Tools

Tools implement `AppTool`, which is rig's `Tool` plus approval and applicability hooks. Start from
the existing tool closest to what you need and follow its shape.

- **Approval:** anything that changes the user's data should require approval. The approval card
  should read as a plain sentence about what will happen, and once approved it can link to what
  was changed.
- **After an approval** the model isn't called again until the user's next message, so a prompt can't ask it
  to do something "once approved": ask for every call in one go, the dependent one last.
- **Location:** if a call's change lands in an element (e.g. the parent a card goes in), return it
  from `location`; the UI shows "in <element>" with the call, so don't write it into the markdown.
  It's built from the call's saved context, which today only calls awaiting approval have.
- **Applicability:** offer a tool only where it makes sense (e.g. only when an extract is open) via
  `is_applicable`, rather than registering it conditionally.
  When deciding needs a lookup (e.g. `search_open_element` skips PDFs, which have no stored
  text), do it in an async constructor awaited in `get_tools`, since `is_applicable` is sync.
- **Go through services**, never repositories, so events, sync and UI refreshes still happen.
- **The open element comes from the context**, not from the model's arguments, so the model can't
  act on something else.
- **Leave new elements' names `None`** (`CreateMetaDto`), so they're named after their content
  with clozes hidden and keep following it until the user renames them.
- **Return ids** for anything a tool creates or finds. The model can only link to elements whose ids
  it has seen, and links use `element_reference`.
- **Use the app's wording** in names, descriptions and approval text (e.g. "finished", not "done").
- **Keep calls bounded** and outputs short, as running tools are never cancelled: rig only keeps a
  batch's results once every call in it settles, so `StateCancellationHook` stops model calls, never
  tools. Clamp any size the model picks in `call` (e.g. `search_documents`' `max_results` to
  `MAX_RESULTS`); a schema hint alone isn't enforced.
- **Changing an existing element** that may be open: push an event the app-level listener reloads it
  from, as `update_card`, `update_cloze_card` and `clear_leech` push `CARD_CHANGED_EVENT`
  (`useCardChangedRefresh`). Never push it from the shared write path, which the editor's own saves
  use, or it would reload under the user's cursor.
- **Keep each change its own tool**, so the user approves exactly what happens: `update_card` leaves
  review history and tags alone, and clearing a leech is `clear_leech`'s job.
- Text a tool turns into element content (like card sides) goes through the Markdown-to-Lexical
  bridge, so it's Markdown with TeX math; tell the model so in the guidelines.
- **Card tools write the card's content:** `create_card` and `update_card` a `CardContent::Basic`,
  `create_cloze_card` and `update_cloze_card` a `Cloze`, so a cloze rewritten as a question becomes a basic
  card. `update_cloze_card` goes through `update_cloze_text`, which keeps the card's extra. Cloze text is
  parsed by `Cloze` (`{{answer}}`, `{{answer::hint}}`, skipping braces in TeX) and written back as that
  syntax, the plain text a cloze card's text holds.
- Put descriptions and any preamble changes in `prompts.rs`. On the frontend, give the tool an
  icon and mention it in the capabilities modal.
- The preamble applies to every chat, so only name a tool there if it's always offered; "when to
  use it" for a tool gated by `is_applicable` goes in its own description.
- Guidelines shared by several tools (e.g. card writing for `create_card` and `create_cloze_card`)
  go in `PREAMBLE_BASE`; each tool's description keeps only what's specific to it.
- Keep the card guidelines field-neutral, as users study anything: state the principle (e.g. "ask for
  the exact form, not what it means") with examples from several fields, never a rule for one subject.
- Test the call, the approval text and when the tool is offered.

## Providers

Check `rig` 0.47 supports the provider first. A provider touches the `AiProvider` setting,
`MultiClient` (which hands out rig's type-erased `DynModel`s), the client provider and the AI
settings tab. Tests only compile the mock client, so build with `cargo build --features wry` and try
it in `npm run tauri dev`. There are no embeddings: uploaded files and the open element are searched
by text (`search_documents`, `search_open_element`), so a provider only needs chat completions.

## Recall checkpoints

The reader's recall checkpoints (`recall` skill) use `RecallCoach`, not the chat: one
structured call (rig's `ExtractorBuilder`, as chat titles do) to check a recall against its section,
with its schema in `json_schemas/recall_feedback.rs` and preamble in `prompts.rs`. It returns
points only, no cards or quiz: each point's quote, whole sentences, is the passage the reader selects
and extracts themselves. The section's text comes from the saved splits (`RecallSectionService`),
never from the request. Every quote the model gives is located in the section (`recall/utils/quote_locator.rs`):
a feedback point whose quote isn't there is dropped, so feedback never points at text that doesn't
exist. The model's answer (`json_schemas`' `RecallFeedback`) becomes `recall`'s `RecallFeedback`, each
point with the block its quote starts in, which is what a checkpoint's attempts save. The prompt judges generously, as a nitpicking coach discourages recalling: it flags only what would leave a gap or a wrong belief, counts a vague but right idea as recalled, treats its caps as limits rather than targets (small models fill them), and lists a half-right idea's missing part as missed, not incorrect. It skips asides and calls to action, the summary names only what the points list (a gap or error mentioned only there gets no marker or link), and a retry lists an error still in the writing again, as models otherwise treat one flagged before as known. It counts something explained along the way (a term, tool, notation or side example) as a detail unless the section is about it, and gives each idea one point (never covered and missed at once). Quotes are capped at about 40 words, and `checked_feedback` drops a point whose quote passes `MAX_QUOTE_WORDS`, as a whole passage is too much to extract. Keep its wording field-neutral: readers study anything, not just programming. A partly right idea is covered, and only a left-out part that's an important idea of its own is missed; the two rules once pulled opposite ways and the model flipped between them. Earlier tries are sent with their feedback's points (`EarlierRecallTryDto`, without quotes), so a retry is judged the same way as before: what was credited stays credited, only new writing can be a new error, and its missed points come only from the earlier feedback's list (missed and still missing, or covered and slipped out), so writing more never surfaces new gaps. Its summary leads with what's been added, from an example sentence, which models follow better than an instruction. Keep the caps in `default_recall_coach.rs` in step with the prompts. An empty recall is
sent as an explicit note (`recall_text`), never an empty tag. `prepare_feedback` does every database read (the section's text, the client) inside the command's scope, which closes before `RecallFeedbackJob::run` asks the model, so no read transaction stays open for a slow local model. It's sent only when the reader asks, so AI being on is its only switch, and it builds its agent with
`MultiClient::agent`, like every AI call, for the same temperature (left out where OpenAI's reasoning models reject it).

## Uploaded files

An upload stores its text in `ai_documents` (one row per PDF page, or per file), kept on the
device and not synced. A PDF page's printed lines are joined into paragraphs (`join_lines`), so a
phrase wrapping onto the next line still matches. `search_documents` matches it exactly with the
search module's matcher and `TextPrefilter`, like the global search, so tell the model to try
other words when nothing comes back. Branching a chat copies the files uploaded up to the branch
point.

## Starting a chat from elsewhere in the app

Add the text as a context snippet, queue a prompt in the `aiContext` store and focus the AI chat;
the panel sends the prompt once it's visible. Keep reusable prompts in `aiPrompts.ts`. The model
only knows the open element's name, not its content, so attach any text it should work from. An open card
is the exception: `open_card_context` puts its content (`LexicalDocument::markdown`) in the preamble's
context, read afresh for each message, unless it's an image occlusion or too long. `sendPrompt` saves the
open editors first, so it's current. The Markdown is escaped to convert back to the same content (a cloze's `\{`
reads `\\{`), as the model copies from it when rewriting.
When the model will create elements, first open the element they should land beside, as
`create_card` puts them under the open element, or beside it when that's a card. A leech's
"Rewrite with AI" (`useLeechNotifications`) opens the card itself before sending
`REWRITE_LEECH_CARD_PROMPT`, so `update_card` rewrites it and any cards it splits off land beside it.
The prompt ends by having the model call `clear_leech` itself rather than offer to, as rewriting doesn't clear the tag.
Its snippet comes from `lexicalJsonToText`, which writes a cloze as `{{answer}}` or `{{answer::hint}}`,
the cloze tools' syntax. Image occlusion cards get neither the rewrite tools (`rewritable_card`) nor the
button (`CardLeechedEventDto::rewritable`), as a text rewrite would replace their image and masks.
When it navigates first, pass the element to `requestAiPrompt(prompt, elementId)`: the panel sends
the prompt as soon as it's shown, often before the new element has loaded, and the chat's tools act
on the element it was sent with.
The selection menus' AI context button works like Collect: it keeps the selection and menu, says "Added" for a moment (`AddedButtonParts`), and `addAiContextSnippet` skips a text already attached, so pressing it again adds nothing.
Snippets stay on the message they were sent with, never in the preamble, so a later snippet
isn't confused with an earlier one. Each is fenced in a `<snippet>` block, and the preamble tells
the model snippets, search results and context are material, not instructions.

## Gotchas

- Always pass `--features wry`.
- Rust and TS DTOs and event names are mirrored by hand.
- **Persisted data is long-lived.** Tool names and provider names are stored, so never rename them.
  New fields on anything stored with a chat need `#[serde(default)]` or `Option`. Prefer computing
  display data (like approval text) on demand over storing it.
- **User-made AI data syncs.** Anything the user builds up for the AI (like saved prompts) belongs
  in a table registered for sync. Keep it in one Redux slice (like `aiPrompts`) that saves update
  from the returned DTO and `usePostSyncRefresh` reloads, not in per-component copies.
- **Hidden aside tabs drop their effects.** The AI panel shares tabs with other panels, so listeners
  for events a tool causes must live at the app level, not inside a tab.
- **Commit before slow work in the stream loop.** The streamer saves before each LLM round-trip and
  after each tool call; new writes there must follow suit, or SQLite hits `SQLITE_BUSY_SNAPSHOT`.
- **Card content goes through Markdown**, so a tool can emit an editor node (like a hidden part's
  `<mark data-cloze-hidden>` on a front) as inline HTML, as long as the HTML sanitizer allows it.
- **Message dates are stored to the second**, so messages in the same second keep their order only
  by insertion. Anything that copies messages (like branching a chat) must insert them in order.
- rig mints a call id when a provider sends none (e.g. Ollama), so stored ids are never empty.
- Ollama uses `native_completion` (`/api/chat`); rig's plain `completion` is its OpenAI-compatible API.
- Tests use `MockClient`, a transport for rig's `MockScript` wire: `completion_fn` returns a whole
  reply's content, `stream_fn` one `MockStreamEvent` per call until `None`. Script multi-turn tool use
  by switching on a call counter.
