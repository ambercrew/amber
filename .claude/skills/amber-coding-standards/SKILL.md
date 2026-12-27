---
name: amber-coding-standards
description: >
    Amber's coding standards and the maintainer's likes and dislikes for frontend (React, TypeScript) and backend (Rust)
    code. Use this skill whenever writing, refactoring or reviewing code in this repository, however small the change,
    and especially before keeping state outside a component, store or service, adding a React context, adding or updating
    an npm or Cargo dependency, writing a component, hook or utility a library might already provide, working something
    out in TypeScript that Rust could, or deciding where a new file goes. Also use it when writing or changing one of
    Amber's skills or rules in `.claude/`, or updating the third-party ones.
---

# Amber coding standards

These apply on top of CLAUDE.md and the rules in `.claude/rules/`. When a rule conflicts with what nearby code does, follow the rule, since old code that breaks it isn't a pattern to copy.

## Domain logic stays in Rust

Work out positions, schedules, groupings and any other domain result in the backend, never in TypeScript, even for a live preview: passing data between the two costs very little, and one implementation can't disagree with itself. TypeScript sends the user's input and shows the result.

For a preview, add a read-only command that returns the plan, and have the saving command work it out again from the same input rather than trust the frontend's copy. `preview_element_priorities` and `change_element_priorities` do this.

## Simple and readable

- **Every piece has to be needed.** Before adding a type, status, trigger, setting or fallback, ask what breaks without it. Inline a helper, hook or constant that's used once and explains nothing by its name, and delete what a change leaves unused.
- **Don't guard against what can't happen**, and don't restrict the user without a reason. What comes from Amber itself, like an element's id or another device's changes, is valid; imported files, web pages and AI output aren't.
- **No support for old shapes in everyday code.** Convert old data once, in a migration, rather than on every read.
- **Wait for what signals it's ready** instead of fixing the order of events with a timeout or `requestAnimationFrame`.
- **Strong types.** Ids, keys and structured text get their own type (`SectionKey`, `RecallAttemptId`, `LexicalDocument`), with their operations on it. Use a named struct rather than a tuple, and an enum or struct rather than a `serde_json::Value` or a magic string.
- **One type per file**, in the folder for its kind. Split a file that has grown long or does two jobs.
- **Code reads from top to bottom**: a function sits above the ones it calls.
- **Name shared code for what it does, not for who uses it**: the gutter takes a blur, and doesn't know about recall.
- **One component for one job.** Extend or generalize the existing one rather than building a lookalike beside it.
- **Names are clear to someone who hasn't read the feature.** Suggest a better one when an entity's or field's isn't. A rename goes all the way through code, files, commands, API, texts, tests and docs; only what's stored keeps its old name, as older devices read it.
- Leave no debug logging, benchmark or timing helper behind.

## No global mutable state

Don't keep mutable state at module level: no `let`, no mutable singleton object, no Rust `static` holding a `Mutex`, `RwLock` or `Cell`. It outlives components and tests, leaks between test cases and can't be reset or injected. Put it where its lifetime belongs:

| State                               | Where it goes                                                                 |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| One component's                     | `useState` / `useRef`                                                         |
| Shared across features or pages     | A Redux slice in `src/stores/`                                                |
| A view's subtree (rarely; see next) | A context owned by that view's provider                                       |
| Remembered between visits           | Local storage, per device (a zoom level, a collapsed box, recent queries)     |
| Backend, per request                | A scoped service resolved from the `Injector`                                 |
| Backend, app-lifetime               | A singleton in `create_injector.rs`, or Tauri `State` (`.manage` in `lib.rs`) |

The database is for the user's own data, not for how the interface was left: a new column is a migration, which stops older devices syncing.

Constants, lookup tables and a `LazyLock<Regex>` are fine. So is a cache of a pure function's results keyed by its input (`renderEquation`'s), since it never changes what the code does.

- **A request to whatever is mounted is a Redux action**, never state with a `seq`. Handlers that only matter while mounted listen for it with `addListener` in an effect, as `useReadingCommand` and `useFocusRequested` do. One that must wait for its target to mount goes in a slice until it's taken (`pendingFocus`, `pendingTreeReveal`).
- Fetched data shared across mounts goes in a slice (`imageOcclusion`).
- An id that only has to be unique is `crypto.randomUUID()` or `nanoid()`, never a counter.
- **Live objects that can't go in Redux** (DOM `Range`s, say) belong to the view that owns them: created in its `useState` and shared through a narrow context, as `ElementViewer` does with `SearchHighlightRegistry`.
- **The only module singletons are in `src/managers/`**: adapters over one process-wide resource whose callbacks are functions (the window's close request, Android's back button, the keyboard layout) or must be awaited (`syncEventManager`, which a sync waits on). Each is a class, so tests can make their own, with one `default…` instance.

## Prefer fewer React contexts

Reach for a context last. In order of preference:

1. **Props.** Passing a value down two or three levels is fine.
2. **A hook** that reads Redux (`useAppSelector`) or wraps the logic, called where it's needed.
3. **Redux** for anything app-wide or read by unrelated features. Never add a top-level provider for global state.
4. **A context** only for a view whose subtree shares live, view-scoped state or imperative handles that would otherwise be threaded through many layers, as `ReaderCoreProvider` and `PdfCoreProvider` do. Extend the view's existing context, or its plugin's, before adding another.

Keep one narrow: one concern, a stable value, and a `use<Name>()` hook that throws outside its provider. Split it if parts change at very different rates. Read it with `use()`, not `useContext`.

## Prefer built-in solutions; ask before adding your own

Before writing something yourself, check, in this order:

1. **The project:** `src/hooks/`, `src/components/`, `src/utils/`, `paths.ts` and the command registry.
2. **Mantine:** `@mantine/core` components and style props, and `@mantine/hooks`. Confirm what Mantine 9 has with its MCP tools (`search_docs`, `get_item_doc`). Its defaults (focus, keyboard, accessibility) usually work: when one doesn't, look for our code that breaks it before working around it.
3. **Libraries already installed**, such as `@lexical/*`, dayjs, Redux Toolkit, `@tanstack/react-virtual`, and on the backend `sqlx`, `tokio` and `serde`.
4. **The platform:** web APIs (`Intl`, `structuredClone`, `AbortController`, `ResizeObserver`), the Rust std, and Tauri's plugins.

If none covers it, **stop and ask** before adding a dependency (npm or Cargo) or writing a substantial custom implementation (a component that resembles a Mantine one, a hand-rolled hook, a parser, a state manager). Say what you looked for, what's missing, and the options: a library, with its size and how well maintained it is, or custom code. Small glue code that composes built-ins doesn't need asking.

## React specifics

- The React Compiler is on (`vite.config.ts`), so new code doesn't need `useMemo`, `useCallback` or `memo` for performance. Components using `useVirtualizer` need `"use no memo"`.
- Derive values during render instead of syncing them with `useEffect` + `useState`.
- Subscribe to Tauri events with `useTauriEvent`, not a hand-written `listen` effect.

## Rust specifics

- **`mod.rs` holds only module declarations.** Code goes in a named file beside it from the start, and callers import from that file's path rather than through a `pub use`. The few re-exports there are old code.
- Don't name that file after its module (`foo/foo.rs`), which clippy flags as `module_inception`.
- **`entities/` is for what's stored on its own, with an id.** Anything else is a value object.
- **SQL lives only in repositories**, so a service never builds a query.

## Where files go

Never leave a new file loose in a feature's or module's root.

| Frontend file                          | Where it goes                                                    |
| -------------------------------------- | ---------------------------------------------------------------- |
| A feature's components                 | `src/features/<Feature>/components/`                             |
| A feature's hooks / plain logic        | `src/features/<Feature>/hooks/` / `utils/`                       |
| A view with its own parts              | its own folder in the feature (`LearningAssetView/`, `PdfView/`) |
| A shared component                     | `src/components/<Name>/<Name>.tsx`, with its own hooks beside it |
| A Redux slice                          | `src/stores/<slice>/<slice>Actions/Reducer/Selectors.ts`         |
| An API wrapper / its DTOs / its events | `src/api/<module>/api/` / `dto/` / `events/`                     |
| A test                                 | `src/__test__/` at the source's path, `<file>.test.ts(x)`        |

A test file may split one component's tests by scenario (`ElementTreeCreate.test.tsx` beside `ElementTree.test.tsx`), but it stays in that component's folder.

| Backend file (`src-tauri/src/<module>/`) | Where it goes                                                     |
| ---------------------------------------- | ----------------------------------------------------------------- |
| Tauri commands                           | `<module>_api.rs`, named after the module, or `api/` when several |
| DTOs / events                            | `dto/` (or `dto.rs` while small) / `events/<name>_event.rs`       |
| Pure data                                | `entities/`, `value_objects/`                                     |
| Service traits / implementations         | `services/` / `services/implementations/`                         |
| Repository traits / SQLite impls         | `repositories/` / `infrastructure/repositories/sqlite/`           |
| Client traits / HTTP implementations     | `clients/` / `infrastructure/clients/`                            |
| Background tasks / pure helpers          | `background.rs` / `utils/`                                        |

## Updating dependencies and third-party skills

- Take the latest versions that work together, run every check, then say what in the release notes is worth knowing. A Tauri plugin's npm package and crate must be on the same major and minor version, or the build fails.
- Third-party skills yield to CLAUDE.md, the rules and Amber's skills. Skip these parts of them:
    - `copywriting`: what's for sales pages (testimonials, logos, pricing, sign-up buttons, annotations and alternatives nobody asked for), headline formulas that rank or promise ("the easiest way", "never again"), and the conversion figures it quotes. `store-listing` and `amber-website` decide what Amber may claim.
    - `rust-best-practices`: its test naming and comment advice.
    - `vercel-react-best-practices`: what's for Next.js or a server (`server-*`, `rendering-hydration-*`, `async-api-routes`, `client-swr-dedup`), memoization (`rerender-memo*`, `rerender-simple-expression-in-memo`), which the React Compiler handles, and code splitting (`bundle-dynamic-imports`, `bundle-conditional`, `bundle-preload`).
- Update them by name with `npx skills update <skill> -p` (`npx skills check` lists what's new), and read the diff before keeping it. **The `mantine-*` ones are held at their last version for Mantine 9**, as newer ones teach Mantine 10, so update those only together with Mantine.
- Add one with `npx skills add <owner/repo> -s <skill>`, then run `npx skills install -a claude-code`, as `add -y` copies it into `.claude/skills/` instead of linking it.

## Writing skills and rules

Pick the place by when it's needed, as everything loaded costs attention in every session that loads it:

| Where                       | What goes there                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| `CLAUDE.md`                 | What every session needs. Keep it under 200 lines                                                  |
| `.claude/rules/<area>.md`   | What one area's files need, with `paths` globs, and in CLAUDE.md's table in the words a task uses  |
| `.claude/skills/<name>/`    | A subsystem deep enough to be loaded on purpose, or a task (updating the website)                  |
| A skill's `references/*.md` | Detail only some of its tasks need, linked from `SKILL.md` with when to read it                    |
| Memory                      | What's true of one machine or person only. A preference about the code belongs in one of the above |

- **Write what the code doesn't make obvious**: the rule, its reason, and what breaks without it. Leave out tours of the architecture, step-by-step flows and lists of files, as those go stale and the code shows them.
- Name a symbol, in backticks, where it's needed to follow the rule, and check that it still exists.
- Say each thing in one place and point to it from the others, as copies drift apart.
- One rule per bullet, its point first, in bold when the bullet is long. Put what breaks most easily near the top, as only a skill's start survives a compacted conversation.
- A description says what the skill covers and when to use it, in words a request would use. All of them share a budget, so keep it to a few lines.
- **When the user corrects how something is done, add the general rule behind it where it belongs**, in the same change. Skip a one-off choice (one color, one button's place).
- Amber's own skills are real directories in `.claude/skills/`, never in `.agents/skills/` or `skills-lock.json`. List a new skill or rule in CLAUDE.md.

## Checklist before finishing

- [ ] No new module-level state, context or dependency that the sections above rule out, and no domain calculation in TypeScript.
- [ ] New behaviour is tested, and the rules and skills describing what changed are updated.
- [ ] Frontend: `npx tsc`, `npm run lint` and the affected `npx vitest run` tests pass.
- [ ] Backend: `cargo clippy --all-targets --features wry` is clean and the affected `cargo test --features wry <module>` tests pass.
- [ ] Before a commit: both whole test suites pass.
