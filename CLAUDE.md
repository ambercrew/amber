# CLAUDE.md

Amber is a Tauri desktop and Android app (React 19 frontend, Rust backend) for incremental learning: import, read, extract, make cards, review.

This file holds what every session needs. What matters in one area only is in a rule or a skill. When a change alters what one of them says, update it in the same change.

## Where the rest is

**Skills** (`.claude/skills/`), to load before working in their area:

- `amber-coding-standards`: **always**, when writing or reviewing code
- `amber-ai` (AI assistant), `anki-sync` (sync with Anki desktop), `learning-asset` (text reader view), `recall` (recall checkpoints)
- `run-amber`: starting the real app beside the user's own, to try a change, take screenshots or measure
- `amber-website`: the website (its own repository) and what stays in step with it: the README, release notes, screenshots, store metadata, the privacy policy
- `store-listing`: what the app stores ask for: their texts, screenshots, graphics and declarations
- `skill-creator`: when changing a skill, with "Writing skills and rules" in `amber-coding-standards`

**Rules** (`.claude/rules/`), to read before working in their area. They load by themselves only when a matching file is opened with the Read or Edit tool, not when a longer shell command reads or changes it.

| Rule                  | Read it before touching                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `ui.md`               | Any component or style: texts, icons, tooltips, shortcuts, commands, menus, toolbars, modals |
| `backend.md`          | Any Rust: commands, write scopes, queries, events, the request bridge, Tauri and platforms   |
| `sync.md`             | Migrations and synced tables, so any schema change; cloud sync                               |
| `study.md`            | Study profiles, FSRS, grading, due dates, the priority queue, study sessions                 |
| `cards.md`            | Card types, clozes, image occlusions                                                         |
| `editor.md`           | The rich text editor (Lexical), highlights, undo, Collect                                    |
| `pdf-view.md`         | The PDF view and its highlights                                                              |
| `search.md`           | The Browser, filters, saved queries, element pickers, global search                          |
| `element-tree.md`     | The sidebar tree, and every long list: the queue, the trash, results                         |
| `split-into-parts.md` | Splitting a learning asset into parts                                                        |
| `testing.md`          | Tests                                                                                        |

**Third-party skills** (`mantine-*`, `vercel-react-best-practices`, `vitest`, `rust-best-practices`, `skill-creator`, `copywriting`) live in `.agents/skills/`, pinned in `skills-lock.json`; don't edit them by hand. This file and Amber's own skills and rules win over them. `amber-coding-standards` says which of their rules to skip and how to update them.

## How to work here

- **A question gets an answer, not an edit.** For "what do you recommend?" or "should we…?", give one recommendation with its reason, and build once told to.
- **Number options and findings**, so they can be picked by number ("fix 1 and 3").
- **When a design is open, describe it before building**: how it would look and behave, with a mockup when that's easier to judge than words. Build a clear request directly.
- **The simplest solution that works**, with no workarounds. When edge cases need one guard after another, step back and propose a different design.
- **Fix what's real.** Check that a finding can actually happen before proposing or fixing it, and say which ones are worth fixing.
- **Work in the checkout you're in**, with no new branch or worktree unless asked for, and leave changes you didn't make alone.
- **Measure performance work** before and after, on a large collection but in few runs, and drop what makes no noticeable difference.
- **Explain briefly, in plain words**: what it does, when it applies, and what it costs.
- **Tests:** run the affected ones while working, and all of them before a commit. If a run seems stuck, find out why instead of waiting.
- **End a finished change with a short list of what to try in the app**, above all what tests can't show (layout, scrolling, focus, flashing), and say whether it's ready to commit.
- **Domain logic and calculations stay in Rust**, even for a live preview. TypeScript sends the user's input and shows the result.
- **Built-ins first.** Ask before adding a dependency or writing a custom replacement for something a library offers.
- **Comments** are one or two lines. One that needs more means the code needs restructuring, or the explanation belongs in a rule or skill.
- **Commit only when asked.** "Commit and push" means directly on `main`, with no branch or PR unless asked for, as a few commits when the changes are unrelated. Messages are Conventional Commits (`fix(study): …`), as `cliff.toml` builds the changelog from them, and carry no AI attribution (no `Co-Authored-By: Claude`, no "Generated with").

## Commands

```bash
npm run tauri dev                      # The app, with hot reload (npm run dev: Vite alone, no Tauri shell)
npx tsc                                # Type check
npm run lint                           # ESLint
npm run format                         # Prettier; the pre-commit hook formats staged files, Rust too
npx vitest run <path>                  # Tests, once (npm run test watches)
npm run build                          # Type check + Vite build
npm run android:dev                    # Android dev build
npm run appimage:build                 # Production-like Linux AppImage in Docker → build/appimage/

cd src-tauri
cargo build --features wry
cargo test --features wry <module>     # The affected tests
cargo test --workspace --features wry  # All of them
cargo clippy --all-targets --features wry
```

- **Always pass `--features wry`** to cargo: there's no default runtime feature, so without it nothing compiles (`tauri::Wry` not found).
- If `tsconfig*.tsbuildinfo`, `vite.config.js` or `vite.config.d.ts` appear in the root, delete them and fix the tsconfig rather than gitignoring them: Vite would load the stale `vite.config.js` instead of the real config.

## Backend (`src-tauri/src/`)

Onion architecture, one directory per domain module: pure data in `entities/` and `value_objects/`, business logic in `services/`, thin Tauri commands in `<module>_api.rs`, and `infrastructure/` implementing the modules' interfaces with SQLite and HTTP.

Services are wired by the custom `injector` crate, registered in `common/utils/create_injector.rs`, and resolved from a scope, whose `save_changes()` commits the transaction. Go through services, never straight to repositories.

What the module names don't say:

- **elements**: the content tree of `Folder`, `LearningAsset`, `Extract` and `Card`
- **study**: FSRS scheduling, and the global priority queue
- **bibliographical_sources**: the original works elements come from, one shared by every element derived from it. With an element's own `derived_from` lineage, the UI calls it **origin**
- **assets**: images, served over a custom protocol. A background task sweeps unreferenced ones, and saves turn embedded `data:` images into assets
- **backend**: accounts on Amber's server (sign-up, sign-in), not this backend
- **local_configurations**: per-device settings that never sync, and `SyncedConfigurationRepository`, the same typed access for ones that do
- **sync**: between Amber devices; **anki_sync**: with Anki desktop
- **saved_queries**: called saved searches in its tables, as renaming those would stop older devices syncing
- **system_chrome**: the colors of Android's system bars

## Frontend (`src/`)

React 19 with the React Compiler, Redux Toolkit, React Router 8, Mantine 9 and Vite.

- `api/` mirrors the backend modules with typed wrappers around `invoke()`; `features/` holds route-scoped modules, `components/` what they share, `stores/` the Redux slices.
- `components/`, `hooks/`, `types/` and `utils/` never import from `features/` (lint enforces it).
- **Calls:** a component calls an `api/` wrapper through `callApi` from `useApi`/`useApiWithCustomError`, one `callApi` per user action, never `invoke()` directly.
- **Errors** show next to the action that caused them. Use a notification only when there's no sensible place for that.
- **Routing:** navigate with the builders in `src/paths.ts` and read params with `useElementParams()`, never `useParams()`. A new route needs a builder, and `useElementParams` if it has params.
- **Import modules statically**, never with `React.lazy` or `import()`: the app loads from local disk, so splitting saves little, and a lazy view's first render waits out React's ~300 ms Suspense throttle.

## Tests

- **Rust** goes in an inline `mod tests`, or a sibling `tests.rs` once it outgrows that, named `method_scenario_expected_result`: `split_start_of_no_part_returns_unknown_part_error`.
- **TypeScript** goes in `src/__test__/`, mirroring the source tree, named `"Should <expected behavior> when <input>"`.
- Both have three sections, `// Arrange`, `// Act` and `// Assert` (`// Arrange & Act` when rendering is the act), with a blank line between sections and after each comment:

```typescript
it("Should return null when id is invalid", () => {
	// Arrange

	const id = "not-an-id";

	// Act

	const actual = parseId(id);

	// Assert

	expect(actual).toBeNull();
});
```
