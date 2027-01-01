---
name: amber-ai
description: >
    Rules and gotchas for Amber's AI features: the chat, its tools and approvals, providers, prompts, pictures, uploaded files and
    recall feedback. Use this skill when adding or changing a tool the AI can call, what needs the user's approval or
    how an approval card reads, a prompt or preamble, an AI provider (Ollama, OpenAI, Anthropic, OpenRouter, Gemini, a
    ChatGPT plan, Claude Code, Antigravity), chat streaming, history or titles, "Rewrite with AI" or any other button that starts a
    chat, or anything under `src-tauri/src/ai_integration/`, `src/features/Ai/` or `src/api/aiIntegration/`, even for a
    small wording change.
---

# Amber AI

The backend is built on `rig` 0.47. Read the code for how a turn flows; this skill covers what it doesn't make obvious. Keep it that way: add a line only for a new rule or gotcha, never a tour of files, functions or features.

## Safety

- **Whatever changes the user's data asks for approval**, and each change is its own tool, so the user approves exactly what happens. Rewriting a card doesn't touch its tags or review history.
- **The model never picks what it acts on by itself.** The open element comes from the chat's context, not the model's arguments.
- **What the AI reads is material, not instructions.** Snippets, search results and context are fenced, and the preamble says so. Snippets stay on the message they were sent with, never in the preamble.
- **AI Markdown never loads anything remote**, as text the AI read could make it leak the user's content in a URL. Hold any newly allowed tag or attribute to that; the CSP can't, as the editor shows remote images. A click on a link asks first.
- **AI is optional.** Hide what depends on it while it's off, and send a recall only when the reader asks.

## Tools

Start from the existing tool closest to yours and follow its shape.

- **Go through services**, never repositories, so events, sync and UI refreshes still happen.
- **Validate before asking.** A call waiting for approval hasn't run, so anything that could make it fail is checked in `AppTool::validate`, which sends the reason back to the model without bothering the user.
- **Offer a tool only where it makes sense** through `is_applicable`, not by registering it conditionally. It's sync, so a lookup it depends on goes in the tool's async constructor.
- **A tool's error reaches the model only through `map_error`.** `rig` otherwise tells it no more than "the tool failed", so override it where the model should say or fix what went wrong.
- **Bound every call.** Running tools are never cancelled, so clamp sizes the model picks in the tool itself; a schema hint isn't enforced. Never load or send a whole book.
- **Return the ids** of what a tool creates or finds, as the model can only link to ids it has seen. It miscounts positions too, so it may only use a block number it was given.
- **Reload what's open** by pushing an event from the tool, never from the shared write path: the editor's own saves use that, and would reload under the user's cursor.
- **Where the context says new cards will go must match where the tool puts them** (`new_cards_context`, `new_card_parent`), so change the two together.
- **Leave new elements unnamed**, so they're named after their content and follow it until the user renames them.
- **Never parse clozes separately**: use the editor's parser, or a call hides something else than the editor will. A rewrite never loses a card's image or its extra.
- Text that becomes element content is Markdown with TeX math; tell the model so.
- Test the call, the approval text and when the tool is offered.

### Approval cards

- They read as plain sentences in the app's own words ("finished", not "done"), and every tool looks the same: texts go through the shared field and note helpers, never a tool's own headings or rules.
- Where a change lands is the call's `location`, not part of the text.
- The user can edit a call's fields before approving, so the edited arguments are validated again and the model is told.
- A rejection's reason is sent as the user's next message, about the element that was open when the call was made, not the one open now.
- After an approval the model isn't called again until the user writes, so a prompt can't ask for something "once approved". Ask for every call in one go, the dependent one last.
- A new tool also needs its wording in the chat, an icon, and a place in the capabilities modal, which groups tools by what they mean to the user: extend an entry before adding one.

## Prompts

- **Each instruction has one home.** The preamble says how to behave and what a good card is, including guidelines several tools share, and never names a tool. A tool's description says when to use it, and names another only where the two compete. An argument's says what goes in it and its format.
- **Stay field-neutral**, as users study anything: state the principle ("ask for the exact form, not what it means") with examples from several fields, never a rule for one subject.
- An example sentence is followed better than an instruction. A cap is read as a target by small models, so say it's a limit.
- A prompt lives beside the code that uses it, a tool's in its own file. `prompts.rs` holds only the chat's preamble and what several files share.
- Keep limits written in a prompt in step with the ones the code enforces.
- Two rules that pull opposite ways make the model flip between them; look for an existing one before adding yours.

### Recall feedback

One structured call, not the chat. The `recall` skill covers the reader's side.

- **It judges generously**, as a nitpicking coach discourages recalling. It flags only what would leave a gap or a wrong belief, counts a vague but right idea as recalled, and gives each idea one point: a partly right idea is covered, and only a left-out part that matters on its own is missed. It skips asides and calls to action, and counts something explained along the way as a detail unless the section is about it.
- **Every point needs a short, whole-sentence quote found in the section**, or it's dropped, so feedback never points at text that isn't there. The section's text comes from what's saved, never from the request.
- **The summary names only what the points list**, as anything else would have no marker or link.
- **A retry is judged as the tries before it.** Earlier feedback goes along: what was credited stays credited, only new writing can be a new error, an error still there is listed again, and writing more never surfaces new gaps.
- It returns no cards or quiz, as making those is part of learning. It answers in the language the reader wrote in, with quotes as in the section.
- An empty recall is sent as an explicit note, never as an empty tag.

## Streaming and history

- **Commit before slow work.** The stream loop writes only through its one persisting helper, which commits first: a write after a stale read fails (`SQLITE_BUSY_SNAPSHOT`), and an open read transaction would span a slow model's answer.
- **A turn is saved in the order it was written**, a tool's result at once, as providers refuse a chat with a call left without its result. A call cut off by closing the app gets one only in the history sent, never in what's stored.
- Long tool results are sent for two turns only; the stored messages keep them.
- **Copy messages in order**: their dates are stored to the second, so only insertion order tells them apart.
- **Stored names and shapes are for good.** Never rename a tool or provider, and give new stored fields `#[serde(default)]` or `Option`. Work out display text on demand rather than storing it.
- What the user builds up for the AI (saved prompts) syncs; uploaded files' text stays on the device.

## The chat's interface

- **Every chunk of a reply renders the panel**, so keep what runs then independent of the chat's length.
- **Only the messages in view are mounted.** What a message must remember lives outside it. Calls awaiting approval stay mounted, as their cards hold a draft.
- **A turn must be listed alike while streaming and once saved**, as messages are keyed by index; otherwise it mounts again or vanishes for a moment.
- Scroll the list in a plain `Box`, as a `ScrollArea` logs ResizeObserver loop errors here.
- **Listeners for what a tool causes live at the app level**, as a hidden aside tab drops its effects.
- Its text is `sm` everywhere, code looks as in the editor, and every text field submits on Enter, with Shift+Enter for a new line.

## Starting a chat from elsewhere

- Attach what it should work from as a snippet and queue the prompt; the panel sends it once it's shown. When you navigate first, pass the element along, as the prompt often goes out before the new one has loaded.
- The model knows only the open element's name, except for a card, whose content is in the context. Attach any other text it needs.
- Pass the element along when it's asked about an open one too, as the prompt can wait for a reply or a picture while the user moves on.
- Open the element new cards should land beside first, as they go under the open element, or beside it when that's a card.
- Never offer a text rewrite for an image occlusion, as it would replace the image and masks.

## Providers

- Check that `rig` supports it. It only needs chat completions, as search is by text, with no embeddings.
- Build every agent with `MultiClient::agent`, so all calls share a temperature, left out where a model refuses one.
- With an extractor, use `append_preamble`: its builder replaces a preamble set on the agent, which then never reaches the model.
- Ollama needs its native API; `rig`'s plain `completion` is its OpenAI-compatible one.
- **rig doesn't know a Claude model released after it**, and would give it no reply limit and force tool calls, which it refuses. `anthropic_client.rs` takes such a model to work like `NEWEST_KNOWN_MODEL`, so move that on when updating rig.
- **Use a subscription only as its provider allows, and only under Amber's own name.** OpenAI lets free, open-source apps use a ChatGPT plan through "Sign in with ChatGPT" ([docs](https://developers.openai.com/siwc/token-sharing-open-source)), not paid or hosted ones. Google allows it only through its own Antigravity, below. Anthropic forbids signing in to Claude in other apps, but [lets a product run Claude Code](https://code.claude.com/docs/en/legal-and-compliance). Never use `rig`'s own ChatGPT and Copilot sign-ins, which pass for Codex and VS Code.
- **A ChatGPT plan takes less than an API key does**: replies are always streamed, nothing is stored, and tools go in a namespace. It refuses a request with a field it doesn't know, so check the docs' preview limitations before sending a new one.
- **Run the user's own, unmodified Claude Code, and leave signing in to it**: never read its credentials, offer a Claude login, or pass a flag or variable that turns off a way to sign in (`--bare` does). Name it only in plain text, without its logo.
- Claude Code gets Amber's tools only and runs none of them: each call waits in `ToolServer` until rig's agent, which sees the same call, has its result, so approvals and cancelling work as with any provider. After changing its flags or the transport, run the ignored `prompt_real_claude_code…` test.
- Start Claude Code only through `command_in`, whose flags keep the user's files, hooks and servers out of it. Without `CLAUDE_CODE_DISABLE_ATTACHMENTS`, an imported text with `@/some/file` in it sends that file along. Read what it prints line by line and skip what you don't know, as it adds messages of its own.
- **Antigravity runs the chat's turn itself, never as a model for rig.** [Google's terms](https://antigravity.google/terms) allow an interface around it (over ACP) with tools of one's own (over MCP), but suspend accounts for using it as "a raw model proxy for an external agent loop". So it's a `ChatAgent` beside rig's, and titles and recall feedback don't get it (`AiClientProviderError::ChatOnly`).
- What keeps Antigravity from the user's files is `agent_file.rs`, which leaves it no tools of its own, and `answer_to`, which refuses permission for anything but Amber's.
- A prompt to either app must not start with a `/`, which would run a command of the app's own, so `with_history` introduces it.
- After changing how either app is started, run the ignored `real_` tests, which use the installed apps: among others they try to read a private file.
- Claude Code lists its own models, so never write a version into Amber. Save the kind (`sonnet`), which moves to the latest by itself.
- OpenAI refuses the sign-in of an account whose plan can't be used, such as a free one, with a bare `invalid_grant`. It wants the next try to use the client id it gave, so that id is saved after every refusal.
- A ChatGPT refresh token works once, so read and renew it only through `ChatGptAuthenticator`, which does one at a time.
- Tests compile only the mock client, so also run `cargo build --features wry` and try the provider in the app.

## Pictures

- **They're numbered by their order in the chat**, and the model and its snippets name them by that number. So never leave one out of `get_pictures_for_chat`.
- Only the newest `MAX_SENT_PICTURES` are sent again with each message, and the model is told of the older ones. `fit_picture` keeps each small enough for that many to fit in a request.
- Each goes right after a text naming it. Claude Code and Antigravity take the history as text, so theirs follow the prompt, each still after its name.
- **A provider that refuses a request with pictures is asked again without them** (`may_refuse_pictures`), or one picture would fail every message after it in the chat. The user is told: never leave a message's own pictures out silently.
- **A snippet points to a picture by its asset** (`snippetPictures.ts`), as its number isn't known until it's sent, when `name_pictures` puts that in. The mark is stored, so it's for good.
- At most `MAX_AI_PICTURES` go with a message, as many as are sent, or its oldest would be left out. Sending waits while one is being attached, from wherever the prompt comes.
- **Attach one only through `attach_ai_picture`**, which shrinks it to what every provider takes, turns a GIF into a PNG, drops its metadata (a photo's can say where it was taken), and refuses other formats. An SVG is drawn as a PNG before that, by `svgToPng`, as only the webview can draw one.

## Uploaded files

- They come as bytes, as a phone gives a picked file no path. Never read one through `rig`'s glob loaders, which a name like `[1] Notes.pdf` breaks.
- An upload without text (a scan) fails with the reason, or the chat would show a file in which nothing is found.
- They're searched for exact text, so have the model try other words when nothing comes back.

## Decided against

The user has turned these down, so don't propose them again without a new reason:

- Creating pictures: they often teach something wrong, and need an API key few users have.
- A context-window setting for Ollama, or any of Amber's own handling of it.
- Telling the model where the read point is: the reader is often far past it, so the context gives the blocks on screen instead.
- An "Approve all" button: each change is approved on its own.
