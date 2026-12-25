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
- **The user may edit a call before approving it:** the approval markdown wraps each argument it shows in
  `approval_field`, and editing swaps just those for fields, the rest staying as it was. The edited arguments
  go through `AppTool::validate` and replace the call's own, and `approval_result_text` tells the model.
  Editing waits for the reply to end, as the cards remount then. Every text field of the chat is a `SubmitTextarea`,
  so Enter submits and Shift+Enter starts a new line in all of them. A prompt that
  fails goes back in the chat box, unless a tool call was made, which saves it with the turn, and, sent again, still acts on the element it was about (`failedElementId`).
- **Rejecting with what to change** saves the reason on the call (`rejection_reason`) and sends it as the user's
  next message, on the element that was open when the call was made (`approvalOpenElement`), not the one open now.
  The card shows the reason, and the message shows the call: `linkRejectedCalls` pairs them by the reason's text and
  `rejected_at`, so the message itself (and a branch's copy of it) stores no link.
- **Undoing a rejection** (`ApprovalDecision::UndoRejection`) makes the call pending again and drops its reason, so
  the link goes too. A message already sent with that reason stays, as do the AI's changes in answer to it.
- **One look for every tool:** a tool writes each text it changes with `approval_field` (label, argument, text), or
  `approval_note` when it isn't an argument, never as its own headings or rules, and `ToolApprovalCard` draws every
  label the same way, read or edited. Labels are the card view's own (`CARD_FIELD_LABELS`: Front, Back, Cloze, Extra).
- **What a call is called** in the chat (the card's title, the line while it runs and once done, a rejection's link) comes
  from `utils/toolWording.ts` alone, so add a new tool there; without an entry it shows as "Ran <name>".
  A call is one line that changes in place: `buildDisplayMessages` drops its result and sets `callState`; a saved call
  without a result was interrupted, so only a streamed one shows a spinner.
- **After an approval** the model isn't called again until the user's next message, so a prompt can't ask it
  to do something "once approved": ask for every call in one go, the dependent one last.
- **Validate before asking:** a call needing approval doesn't run until approved, so what could make it fail
  belongs in `AppTool::validate` (arguments that don't parse are caught already). `ApprovalHook` sends the
  reason straight back to the model, and the user isn't asked; the call is saved as `invalid`, so the chat
  says it didn't run.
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
- **The context says where new cards go** (`new_cards_context`), in step with `new_card_parent`, and the preamble has
  the model ask the user to open the right element first when the material is from another. A message doesn't store
  what was open when it was sent, so the model is only told that may have changed.
- **Leave new elements' names `None`** (`CreateMetaDto`), so they're named after their content
  with clozes hidden and keep following it until the user renames them.
- **Return ids** for anything a tool creates or finds. The model can only link to elements whose ids
  it has seen, and links use `element_reference`.
  A link may carry `data-block`, a block as the tools count them, which `AiMarkdown` passes on as `blockNavigationState`,
  so the text views open there. The model only uses a block it was given, as it miscounts them itself.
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
  card, its extra kept below the answer by the tool itself (`CardRewriter::extra_to_keep`), which the approval card shows. The extra is saved with the call's context (`ToolsContext`), as approving one rewrite can turn the cloze into a basic card before the next, and `update_cloze_card` keeps it as the extra. A rewrite never loses an image: the model reads an open card's as `[image 1]`, numbered through the card (`card_text.rs`), `CardImages` puts them back where it writes them, by the numbers captured with the call, and keeps those it leaves out below the side they were on, which the approval card says. Cloze text is
  read by `tools/cloze.rs` with the editor's own parser (`cloze_syntax.rs`), its code and equations masked first and each part kept within one block (`utils/markdown_code.rs`),
  so a call hides exactly what the editor will; never parse clozes separately here. All four tools share
  `tools/card_tool.rs` (`CardCreator`, `CardToolError`, `CardOutput`).
- Put a tool's description in its own file (`DESCRIPTION`), as any prompt used in one place (chat titles, the recall
  coach); `prompts.rs` holds the chat's preamble and texts shared by several files. On the frontend, give the tool an
  icon and check the capabilities modal still covers it: it groups tools by what they mean to the user, in a few
  words each, so extend an entry before adding one.
- Never name a tool in the preamble, its context included: it says how to behave and what a good card is, and
  each tool's own description says when to use it. A description names another tool only where the two compete
  (a question or a cloze).
- Guidelines shared by several tools (e.g. card writing for `create_card` and `create_cloze_card`, or how to search)
  go in `PREAMBLE_BASE`; each tool's description keeps only what's specific to it, and an argument's says only
  what goes in it and its format.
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
structured call (`MultiClient::extract`, as chat titles do) to check a recall against its section,
with its schema in `json_schemas/recall_feedback.rs` and preamble in `default_recall_coach.rs`. It returns
points only, no cards or quiz: each point's quote, whole sentences, is the passage the reader selects
and extracts themselves. The section's text comes from the saved splits (`RecallSectionService`),
never from the request. Every quote the model gives is located in the section (`recall/utils/quote_locator.rs`):
a feedback point whose quote isn't there is dropped, so feedback never points at text that doesn't
exist. The model's answer (`json_schemas`' `RecallFeedback`) becomes `recall`'s `RecallFeedback`, each
point with the block its quote starts in, which is what a checkpoint's attempts save. The prompt judges generously, as a nitpicking coach discourages recalling: it flags only what would leave a gap or a wrong belief, counts a vague but right idea as recalled, treats its caps as limits rather than targets (small models fill them), and lists a half-right idea's missing part as missed, not incorrect. It skips asides and calls to action, the summary names only what the points list (a gap or error mentioned only there gets no marker or link), and a retry lists an error still in the writing again, as models otherwise treat one flagged before as known. It counts something explained along the way (a term, tool, notation or side example) as a detail unless the section is about it, and gives each idea one point (never covered and missed at once). Quotes are capped at about 40 words, and `checked_feedback` drops a point whose quote passes `MAX_QUOTE_WORDS`, as a whole passage is too much to extract. Keep its wording field-neutral: readers study anything, not just programming. A partly right idea is covered, and only a left-out part that's an important idea of its own is missed; the two rules once pulled opposite ways and the model flipped between them. Earlier tries are sent with their feedback's points (`EarlierRecallTryDto`, without quotes), so a retry is judged the same way as before: what was credited stays credited, only new writing can be a new error, and its missed points come only from the earlier feedback's list (missed and still missing, or covered and slipped out), so writing more never surfaces new gaps. Its summary leads with what's been added, from an example sentence, which models follow better than an instruction. Its feedback is in the language the reader wrote in (the section's when they wrote nothing), quotes as in the section. Keep the caps in `default_recall_coach.rs` in step with the prompts. `MultiClient::extract` adds a preamble with the extractor's `append_preamble`: rig's `ExtractorBuilder` replaces one set on the agent, which once left both the coach's and the titles' unsent. An empty recall is
sent as an explicit note (`recall_text`), never an empty tag. `prepare_feedback` does every database read (the section's text, the client) inside the command's scope, which closes before `RecallFeedbackJob::run` asks the model, so no read transaction stays open for a slow local model. It's sent only when the reader asks, so AI being on is its only switch, and it builds its agent with
`MultiClient::agent`, like every AI call, for the same temperature (left out where OpenAI's reasoning models reject it).

## The chat's look

AI Markdown never loads anything remote: `blockRemoteContent` turns remote images into links and drops styles that
could load one, as text the AI read could otherwise make it leak the user's content in a URL. Keep any new tag or
attribute allowed there to that. The CSP can't do it, as the editor shows remote images.
A click on any link in it asks first and opens the browser (`OpenLinkModal`, shared with the editor), as the webview
would otherwise leave the app for it.

The chat's text is `sm` everywhere, the AI's Markdown included (`AiMarkdown.module.css` brings Typography's page-sized
headings and quotes down to it). Code looks as in the editor: the same surface, and `useCodeHighlighting` colors its
blocks with the editor's Shiki highlighter and theme (`tokenizeCode`, `codeThemeFor`), after the HTML is written. An empty chat offers `promptStarters` for the open element: only what the AI can do
with it, so none for a PDF, a folder or an image occlusion. When an error shows and `isAiSetUp` is false, the alert
offers `openSettingsModal("ai")`.

## Uploaded files

Files are read by their path, never through rig's loaders' globs, which a name like `[1] Notes.pdf` breaks, and
an upload with no text (a scan) fails with the reason, or the chat would show a file nothing is found in.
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
is the exception: `open_card_context` (`utils/open_element_context.rs`, with the rest of what's said of the open element) puts its content (`LexicalDocument::markdown`) in the preamble's
context, read afresh for each message, unless it's an image occlusion or too long. `sendPrompt` saves the
open editors first, so it's current. The Markdown is escaped to convert back to the same content (a cloze's `\{`
reads `\\{`), as the model copies from it when rewriting.
The context also lists the cards already under the open element, or beside it when that's a card
(`existing_cards_context`: the newest, cut short, within a small fixed size, as it's sent with every message; none for a folder, or a card directly in one, as a folder's cards can be about anything), so the
model doesn't make them again. Anything else in the library it finds with `search_library`, which is always offered:
`ContentSearchService::search_elements` matches text and names the user or an import chose (automatic ones repeat the
text), so PDFs are found by name only, and when nothing holds the query, looks for its words apart (`by_words`).
It reads elements with `read_element`, through `ElementReader`: top-level blocks counted from 0 through the whole
element, whatever split they're in, as many as fit in `MAX_READ_CHARS`, so a book is never loaded or sent whole; one too long for that (a list or table is
one block) is continued from an offset in it (`BlockOffset`). The
context gives the open element's number of blocks and those on screen as the prompt is sent
(`measureViewedBlocks`, which the text view's `viewedBlocks` plugin answers), so "this section" is what the user looks
at rather than how far they've read. A search's match has its block too (`ElementReader::locate_matches`),
so finding text is the searches' job, and `read_element` only takes a place to start.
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
- **A turn is saved in the order it was written:** text before a tool call is its own message (`take_text`,
  mirrored in `useAiStreaming`), and a tool's result is saved at once, as providers refuse a chat with a call
  left without its result. For a call cut off before that (the app closed), `with_interrupted_results` adds one
  when building the history; nothing is stored, so the chat still shows it as interrupted.
- **Long results are sent for two turns only:** `without_old_results` cuts those from earlier turns when
  building the history (the stored messages keep them), so the model searches again if it needs them.
  It runs before `with_current_approval_statuses`, so a rejection is never cut into "call the tool again".
- **Titles come after the answer:** a new chat is titled with the start of its prompt (`Chat::from_prompt`),
  then `ChatTitler` names it through `generate_ai_chat_title`, unless the user renamed it or it moved on.
  A chat whose first prompt failed is saved as untitled ("New chat"), and its next prompt titles it,
  saved before the reply so a rename meanwhile wins.
- **Write only through `DefaultAiStreamer::persist`** in the stream loop: it commits first, as a write after
  a tool's read fails if anything else wrote meanwhile.
- **Message dates are stored to the second**, so messages in the same second keep their order only
  by insertion. Anything that copies messages (like branching a chat) must insert them in order.
- rig mints a call id when a provider sends none (e.g. Ollama), so stored ids are never empty.
- Ollama uses `native_completion` (`/api/chat`); rig's plain `completion` is its OpenAI-compatible API.
- Tests use `MockClient`, a transport for rig's `MockScript` wire: `completion_fn` returns a whole
  reply's content, `stream_fn` one `MockStreamEvent` per call until `None`. Script multi-turn tool use
  by switching on a call counter.

## Long chats

- **`ChatMessageList` mounts only the messages in view**, following a reply with the virtualizer's own chat
  options (`anchorTo: "end"`, `followOnAppend`, within `FOLLOW_DISTANCE` of the end), until the reader scrolls up
  at all during a reply, by wheel, touch, key or scrollbar (`isFollowing`), and back down to the end. Anything a message must
  remember lives outside it, as it unmounts when scrolled away; only calls awaiting approval stay mounted,
  since their cards hold a draft.
  It scrolls in a plain `Box`: a `ScrollArea` watches the list's height as well, and each message measured then
  logs "ResizeObserver loop completed with undelivered notifications".
- **Messages are keyed by index, not id**, as a streamed one gets its saved id only once the reply ends, and
  would mount again then. So `buildDisplayMessages` must list a turn alike while streaming and once saved,
  and `useAiStreaming` drops the stream only in the render that shows the saved messages, or the turn would vanish meanwhile.
  `ChatMessages` keys the list by the chat its messages belong to, not the selected one, which may be loading.
- **Every chunk of a reply renders the panel**, so keep what runs then independent of the chat's length.
  `AiMarkdown` defers its text, so a reply arriving faster than it renders skips steps.
- **A chat is loaded again after every reply:** `describe_all` builds the tools once per saved context, and
  `MessageResponseDto` leaves out tool results' text, which is never shown.
- jsdom has no layout, so check scrolling changes in the app: opening a chat, scrolling up during a reply, and
  the panel getting shorter.
