# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Amber is a Tauri desktop app (React 19 frontend, Rust backend) for incremental learning, on the Tauri v3 alphas (see Rust backend below).

## Skills

Load the matching skill in `.claude/skills/` before working in its area:

- `amber-coding-standards` — **always**, when writing or reviewing code: no global mutable state, few React contexts, built-ins first and ask before adding a dependency or custom replacement
- `amber-ai` (AI assistant), `anki-sync` (Anki desktop sync), `learning-asset` (text reader view), `recall` (recall checkpoints)
- `amber-website` — the website (amberapp.dev, its own repository) and what stays in step with it: the README, screenshots, store metadata and the privacy policy
- `skill-creator` — when creating, changing or reviewing a skill, with the Amber rules in `amber-coding-standards`' "Writing skills"
- `mantine-form`, `mantine-combobox`, `mantine-custom-components`, `vercel-react-best-practices`, `vitest`, `rust-best-practices`, `skill-creator` — third-party, installed with `npx skills` into `.agents/skills/` (symlinked here, pinned in `skills-lock.json`); update with `npx skills update -p`, don't edit them by hand

CLAUDE.md and Amber's own skills win over the third-party ones: e.g. keep the test naming, AAA structure and short comments below, whatever `rust-best-practices` says. From `vercel-react-best-practices`, skip the rules that assume Next.js or a server (`server-*`, `rendering-hydration-*`, `async-api-routes`, `client-swr-dedup`) the memoization ones (`rerender-memo*`, `rerender-simple-expression-in-memo`), as the React Compiler handles those, and the code-splitting ones (`bundle-dynamic-imports`, `bundle-conditional`, `bundle-preload`), as Amber imports statically.

When a change alters what one of Amber's own skills describes, update the skill in the same change.

## Code Comments

Keep comments to one or two lines. If a comment needs more than that, the code likely needs restructuring or a docs page instead.

## UI Guidelines

- Use **Mantine** (`@mantine/core`, `@mantine/hooks`) components for all UI. Prefer built-in Mantine components over building custom ones.
- Use **`@phosphor-icons/react`** for icons, imported only through **`src/config/icons.ts`**, which names each concept once (`ClozeIcon`, `DeleteIcon`, `SearchIcon`…) so it looks the same everywhere; add a concept there rather than importing a glyph (lint enforces it; types like `Icon` may still come from the package).
- Use **`AppTooltip`** (`src/components/AppTooltip/AppTooltip.tsx`) instead of Mantine's `Tooltip` — it takes the same props and accepts a `shortcut` prop (raw `useHotkeys` notation, e.g. `"mod+K"`). Never hand-append a shortcut to a tooltip label. Pass `touch` to also open on tap, but only on targets whose meaning is otherwise unreachable on touch (info icons, study session buttons) — not on action buttons whose label is already visible.
- **Never display a keyboard shortcut on touch input** — there's no keyboard to press it with. Every shortcut shown in the UI must be rendered through `useShortcutDisplay()` (`src/commands/useShortcutDisplay.ts`), which formats it and yields `undefined` on a coarse pointer; `AppTooltip`'s `shortcut` prop and `useCommandShortcut(id)` already go through it. Never call `formatShortcut` directly from a component.
- **Every shortcut string lives in `src/config/shortcuts.ts`** — commands, `useAppHotkeys` bindings, and tooltips all import from there; never inline one (e.g. `"mod+K"`).
- Use **`TagInput`** (`src/components/TagInput/TagInput.tsx`) for any field that takes tags, never Mantine's `TagsInput` directly: it autocompletes from the tags in use, searched by the backend as you type (`search_tags`, ranked in SQL, the latest search winning) and folds a new tag into an existing one differing only by case.
- **Quick settings** (`src/features/App/components/QuickSettings.tsx`, the header's ⋯ card) holds only what a user changes or does often while reading (the read point, marks, zoom, line width, the on-screen keyboard); set-once preferences belong in Settings. With a learning asset open, it shows, below the display rows (so they never move), the read point's source and each mark slot at once, through the right-click menu's `MarkSplitButton` (`features/ElementViewer/marks/`), so both stay alike; with none open, that section is hidden. Every row is a `SettingRow` (an icon at Mantine's `lg` font size, level with its label, and an optional dimmed description below), and a row's related buttons are joined in an `ActionIcon.Group`, and every control is as tall as an `input-xs` field (`SIZES`). A row that can never apply on the device is hidden (zoom on mobile, line width on a small screen); one that doesn't apply right now stays, disabled, its reason in its label's tooltip rather than on the card.
- A menu acting on a selection or a captured area is a **`FloatingMenuBar`** (`src/components/FloatingMenuBar/`) with `layout="rows"`, built from the shared button metadata in `features/ElementViewer/utils/highlightFloatingMenuButtons.ts` (`EXTRACT_BUTTON`, `COLLECT_BUTTON`, `CLOZE_BUTTON`…) and popping in with `floatingMenuPop`/`centeredFloatingMenuPop`, never plain `Button`s, so every such menu looks alike and binds the same shortcuts. It's the same on every screen (327 px, fitting a phone): row 1 holds what makes something from the selection (Extract, Collect, Cloze), labelled beside the icon; row 2 the rest (AI, Open, Remove), labelled below; then its `section`s (the collected pieces' `CollectedPiecesStrip`). It opens where the selection ended, away from it, or above it on touch, clear of the handles; at once after a drag, but after a pause while selecting with the keyboard or after a double click (`useSelectionGesture`), its shortcuts working meanwhile; after a triple click, level with the pointer below the paragraph, or beside the clicked line when its end is out of view. It never leaves the view: `useFloatingMenuPosition` flips it by its full height (to the roomier side when neither fits; by its height with the pieces listed, `menuSide.ts`, so it doesn't change sides as they're added, and above its selection the sections come before the rows, so the buttons stay put) and caps it at the height left there (`--floating-menu-available-height`, but at least `MIN_MENU_HEIGHT`; the PDF menus, placed by embedpdf, take `UNPLACED_MENU_STYLE` instead), where only its sections shrink, so the pieces' list scrolls. A button never moves: one that doesn't apply to this selection right now (Open and Remove with no extract or cloze under it) stays in place greyed out, its reason as its tooltip (`disabledReason`, `isEnabled` in `FloatingMenuPlugin`), so the others don't shift under the pointer. Hiding (`isVisible`) is only for what never applies to that kind of selection: a captured PDF area offers Extract and Collect, but not Cloze (text only) or the AI buttons (no image support yet). An empty row isn't shown.
- A tool that switches a view into a mode (the PDF view's capture area) goes in that view's toolbar, visible on every device, showing that it's on and how to leave it ("Cancel capture"), with a command and a shortcut (see Command Palette). Not in Quick settings, which is for reading settings and actions shared by the text and PDF views, and not in a right-click menu, which only holds actions on the clicked spot (the read point, marks).
- In a toolbar, separate groups with a vertical `Divider` and keep its controls one size (the PDF toolbar's `ActionIcon size="lg"` with 18 px icons); an icon-only button there needs `AppTooltip`'s `touch`, as its label is otherwise unreachable on touch.
- End a modal that's `fullScreenOnSmallScreen` with **`ModalActions`** (`src/components/AppModal/ModalActions.tsx`), which on a small screen makes its buttons full width and pins them to the bottom; the elements around it need `flex={1}` to reach the body's height.
- Size with Mantine's scales, never pixel values: components' `size` (`sm`, `lg`…) and spacing tokens for padding, margins and gaps (a compact menu's tighter gaps are half of `xs`, `COMPACT_SPACING`); don't add sizes to the theme. Only icons take a number (`size={16}`); a dimension with no token (a menu's width) is a named rem constant.
- Scrollbars come in two sizes: Mantine's 12 px, which `theme.css` also gives the browser's own, and 4 px (`THIN_SCROLLBAR_SIZE` in `theme.ts`) in dropdowns and other small lists. The results table's is 10 px, its cells' padding, so it covers no text, and the thin one where the table is narrow.
- Avoid custom CSS. Use Mantine's built-in style props (`p`, `px`, `h`, `w`, `gap`, `justify`, `align`) and inline `style` objects only when Mantine props are insufficient. Do not create `.module.css` files for layout or cosmetic concerns that Mantine already covers.

## Commands

```bash
# Development
npm run tauri dev        # Start full Tauri dev environment
npm run dev               # Vite dev server only (no Tauri shell)

# Build
npm run tauri build       # Production build
npm run build             # TypeScript check + Vite build only
npm run android:dev       # Tauri Android dev build
npm run android:build     # Tauri Android production build
npm run appimage:build    # Production-like Linux AppImage in Docker (updater off) → build/appimage/

# Linting & Formatting
npm run lint               # ESLint
npm run format             # Prettier

# Testing
npm run test               # Vitest unit tests
npm run uitest              # Vitest with the interactive UI
npm run coverage            # Coverage report
```

Startup queries must seek, not scan, and periodic background tasks start through `deferred_interval`, which holds their first run until the startup sync has been attempted (`SyncCompletion::wait_attempted`), so they never hold the sync lock during it. Import modules statically, never with `React.lazy` or a dynamic `import()`: the app loads from local disk, so splitting saves little, and a lazy view's first render waits out React's ~300 ms Suspense reveal throttle.

### Rust backend

```bash
cd src-tauri
cargo build --features wry
cargo test --workspace --features wry
cargo clippy --all-targets --features wry
```

`Cargo.toml` has **no default runtime feature** — each platform's `tauri.<platform>.conf.json` opts into its own runtime (**CEF on Linux, WRY elsewhere**). Bare `cargo build`/`test`/`clippy` therefore fails to compile (`tauri::Wry` not found); always pass `--features wry` for local dev/CI regardless of host OS. Never add a `default` feature — it would silently combine with a platform's own choice.

Windows are built in `main_window.rs` (the config sets `"create": false`) so the CEF build can use Alloy style: Chrome style reserves Ctrl+N, Ctrl+Shift+N, Ctrl+T and Ctrl+W, which then never reach the page.

Tauri and its plugins are on the **v3 alphas** (the line where upstream CEF support lives), so APIs may still change between alphas — check the `.changes/` notes of `tauri-apps/tauri`'s `v3` branch when bumping. `tauri-plugin-http` no longer re-exports `reqwest`; use the direct `reqwest` dependency.

## Backend Architecture (`src-tauri/src/`)

The backend follows **onion architecture** (Clean Architecture) with custom dependency injection.

### Layers (inner → outer)

| Layer          | Directory                                                                 | Role                                                                    |
| -------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Domain         | `entities/`, `value_objects/`                                             | Pure data models, no I/O                                                |
| Application    | `services/`                                                               | Reusable business logic; keeps presentation handlers thin               |
| Presentation   | `<module>_api.rs` (or an `api/` subdir for larger modules like `backend`) | Tauri command handlers; resolves dependencies and delegates to services |
| Infrastructure | `infrastructure/` (`repositories/sqlite/`, `clients/`)                    | SQLite, HTTP clients                                                    |

### Dependency Injection

A custom `injector` crate (with derive macros in `injector_derive`) wires everything together. Services are registered in `common/utils/create_injector.rs`. Every Tauri command handler follows this pattern:

```rust
#[tauri::command]
async fn some_command(injector: State<'_, Arc<Injector>>, ...) -> Result<Dto, ApiError> {
    let scope = injector.start_write_scope().await?;  // `start_scope()` for a command that only reads
    let service = scope.resolve::<dyn SomeService>();
    let result = service.do_work(...).await?;
    scope.save_changes().await?;  // Unit of Work — commits DB transaction
    Ok(result)
}
```

**Write scopes:** a command that writes starts its scope with `start_write_scope()` (`infrastructure/extensions/write_scope.rs`), whose transaction is `BEGIN IMMEDIATE`. A plain scope's transaction takes a read snapshot at its first read, and SQLite then refuses its first write at once with `SQLITE_BUSY` ("The database is busy") if another connection is writing: the busy timeout only waits for a transaction that hasn't read yet. Making an extract, which saves the asset's content and read point at the same moment, hit exactly that. Keep a plain scope where the command waits on something slow while its transaction is open (the network, the frontend request bridge, an AI, Anki, cloud sync: `ai_integration`, `import`, `anki_sync`, `sync`, `backend`, `image_occlusion`), as it would hold the write lock meanwhile; such a command writes first or keeps its write short. A long read that only rarely writes (`get_due_elements`) keeps a plain scope too.

### Bulk Operations

Bulk-operation commands (e.g. `src/features/ElementsBrowser`'s results action bar — reschedule, priority, tags, set source, delete) always take an explicit list of element ids, never the search/filter query that produced them. The frontend resolves the query to `ElementId`s before calling; the backend has no knowledge of `ElementFilter`/search state.

### Event Manager (`common/event_manager.rs`)

The `EventManager` trait (impl: `TauriEventManager`, `common/services/implementations/tauri_event_manager.rs`) lets services queue frontend-bound events during a request scope instead of emitting immediately — `event_manager.push(name, body)` (e.g. `ELEMENT_CREATED_EVENT` in `default_element_creation_service.rs`), with identical `AppEvent`s deduplicated. Events are only flushed (via `emit_all()` → `AppHandle::emit`) from inside `SqliteTransactionManager::save_changes`, right after the DB transaction commits. This ties emission to the Unit-of-Work commit, so the frontend never sees an event for a change that didn't actually persist.

### Domain Modules

- **elements** — Core content tree: `Folder`, `LearningAsset`, `Extract`, `Card` (see Element Duplication below, and Card Types for a card's type)
- **study** — FSRS spaced-repetition scheduling (study profiles, card grading) and the global review-priority queue (`MetaRepository`'s priority-ordering methods). A profile schedules with FSRS-6 or FSRS-7, picked by its weight count (`FsrsVersion`, `fsrsVersionOf`: 21 or 34) rather than a stored field; cards keep FSRS-7's fast trace in `card_reviews.stability_fast`, equal to `stability` under FSRS-6 and started at it while 0 (unset), and ts-fsrs's fractional FSRS-7 `scheduledDays` are floored before saving. New weights, or a change of which profile cards use (assigning, a new default, deleting), rebuild the memory states of the cards whose weights it changed (`CardMemoryStateService`: `card_weights` before, `rebuild_changed` after) from their logs since their last reset, with the `fsrs` crate, which matches ts-fsrs, keeping their due dates, as Anki does: a state from other weights, above all another version's, means something else. Only those cards are written, and only when their state moved, as each write bumps `meta.modified_at` and syncs the row. An assignment looks only at the cards under the assigned elements (`CardScope::Under`), the post-sync default repair doesn't rebuild (a conflict between devices' defaults is too rare), and a rebuild emits `CARD_MEMORY_STATES_CHANGED_EVENT`, which reloads the card being graded (`useCardScheduling`)
- **bibliographical_sources** — Registry of original works (book, article, video, etc.) that elements are imported from; one `BibliographicalSource` is shared by every element derived from it (`Meta::bibliographical_source_id`). The UI pairs it with the per-element `derived_from` lineage under the umbrella term **origin**
- **import** — PDF/HTML/URL content import pipeline (extraction, conversion to elements)
- **anki_sync** — Two-way sync with Anki desktop over AnkiConnect (cards as `.apkg` packages, reviews and due dates both ways). Load the `anki-sync` skill before changing it
- **ai_integration** — The AI assistant (chat, tools, approvals, providers) on `rig`. Load the `amber-ai` skill before changing it
- **image_occlusion** — Image occlusion cards: an image with masks, one card per mask
- **recall** — Recall checkpoints in the text reader: a learning asset's sections, placed once by its profile's recall settings (`recall_sections`, `recall_section_settings`) and matched again only in edited splits (`recall_stale_splits`, local), and what the reader did at each (`RecallCheckpoint`, its status, in `recall_checkpoints`, and its `RecallAttempt`s in `recall_attempts`; all synced but the stale list); the AI feedback on them is `ai_integration`'s `RecallCoach`. Load the `recall` skill before changing it
- **assets** — Image store (served over a custom protocol); a background task sweeps unreferenced ones, and saves turn embedded `data:` images into assets (`ingest_content`)
- **search** — The Browser's element search (`search_elements`) and the global content search (see Global Search below); **saved_queries** stores named filters (its tables, and the `SAVED_SEARCH_COLUMNS` key, keep their old name, saved searches, as renaming them would stop older devices syncing)
- **trash** — Trashing, restoring and permanent deletion, with a background retention purge
- **system_chrome** — Forwards the theme to Android's system bars
- **backend** — Remote auth (sign-up, sign-in, etc.)
- **secrets** — `SecretsRepository` trait for reading/writing OS-level secrets; keyring implementation lives in `infrastructure/repositories/keyring/`
- **settings** — User preferences
- **local_configurations** — Per-machine config not synced to the cloud (e.g. database location); `SyncedConfigurationRepository` is the same typed access over the synced `synced_configurations` (e.g. the fuzz factor)
- **sync** — Cloud sync via protobuf messages (see Sync below)
- **backup** — Background auto-backup service
- **app_info** — Small app-level queries (e.g. store-build detection)
- **statistics** — Read-only aggregates for the Home page (element counts, study time and daily review activity, bucketed by local day)
- **database** — SQLite connection management

### Sync

The `SyncEngine` (`sync/engine.rs`, impl: `sync/implementations/default_sync_engine.rs`) pulls/applies remote changes then pushes pending local ones, behind the single `sync` command (`sync/sync_api.rs`). A push answers with the run of server seqs it wrote (`PushResponse`), and when the pull cursor is right before it (`skip_pushed_server_seqs`), the cursor skips it, so a device doesn't pull its own cells back. The unit of sync is a **cell** (one column value in one row) — `CellChange { tbl, row_id, col, value, hlc, device_id }`, a `prost_build` protobuf message. SQLite triggers auto-stage local changes into `sync_cells`; conflicts resolve last-writer-wins via **Hybrid Logical Clocks** (`sync/hlc/`). `sync_cells` holds only each cell's metadata (`hlc` as the 28-byte `Hlc::to_bytes`, `is_remote`): a push reads values from the rows themselves (`sqlite_sync_store/cell_values.rs`, so a row-mode table can't have a BLOB column, and its triggers refuse a BLOB value), and only a column-mode row not yet written keeps its cells' values, in `sync_pending_cells`. So a write to a synced table that bypasses its triggers would be pushed under the cell's old HLC, which is why app triggers that write synced columns (the `modified_at` ones) skip while `sync_applying` is set. A `SyncLock` serializes overlapping cycles so pull/push stays causal across devices. On the frontend, `src/stores/sync/syncActions.ts` dispatches the sync thunk and reports success/failure via a Mantine notification (see error-handling rule below). A sync runs in the background (the sync button spins); a sync requested meanwhile waits for it and returns its result instead of running another (`syncEnded`), unless it passes `afterRunning` to push what it wrote meanwhile (closing, the end of an Anki sync), and only closing blocks, with `SyncingModal`, through `syncBeforeClose`, which the user may skip (`closeWithoutWaitingRequested`) or leave to keep working (`keepWorkingRequested`: it resolves `false`, and a close handler resolving `false` calls the close off). So the app's writes go on during one, and closing mid-sync loses nothing, the engine keeps every transaction short and starting with a write: each pulled page is staged in `sync_inbox` and committed with the cursor, so a restart resumes the pull, then the staged cells are applied in committed batches of `APPLY_BATCH_CELLS` (a batch takes every staged cell of its rows, so an element's meta commits with its content, and writes each row it completes, as one left in `PendingBuffer` would be lost if the sync stopped there; `MetaRepository::exists` requires both). The asset sweep and trash purge skip while cells are still staged (`has_unapplied_remote_changes`), as half-applied data can make live rows look unreferenced, and the HLC clock advances past cells as they're staged. `sync` returns the keys of the rows it changed per table (`changedKeys`, `null` when too many or on failure; test them with `syncChangedKey`), and `useElementSyncRefresh` reloads the open element and remounts its editors only when it's among them, outside tables its viewer reloads itself (the `recall_` ones), once `PreSyncComplete` has saved what was typed meanwhile. An action that switches the backend's database (sign-out, deleting the account, a new database directory) runs through `withoutSync`, which holds syncs off with `isSyncHeld` (not `isSyncing`, so the sync button doesn't spin) and should finish its own state changes (e.g. `setLoggedOf`) inside, so a sync queued behind it sees them.

**Testing against a real backend:** `sqlite_sync_store/tests/live_backend.rs` runs the real engine, schema and HTTP client against a running amber-backend with a verified account (ignored by default; its header has the command). Run it after changing the engine, the store or the backend's sync.

**BLOB primary keys are incompatible with sync** — a synced table's primary key is serialized as JSON text for the cell's `row_id`, so BLOB-affinity PKs are rejected at registration (`SyncError::InvalidPrimaryKey`, `sync/implementations/sqlite_sync_store/column_info.rs`). Keep synced PKs TEXT-affinity (e.g. hyphenated UUID strings).

**`sync/` stays generic** — table names and domain rules live only in `sync/bootstrap.rs`'s `table_configs()` (granularity, FK policies, delete guards); the engine, store and merge logic never reference a specific table.

**Schema versions:** each device publishes its latest migration in the synced `device_schema_versions` table, and `apply_remote` refuses a page from a newer one (`SyncError::AppUpdateRequired`), since an older app can't apply it safely. So any migration stops older devices syncing until they update; their local changes wait.

**FK repair only discards a row whose parent has a tombstone** (`sync/implementations/sqlite_sync_store/fk_repair.rs`). A discard is pushed to every device, so a parent that's merely absent must never trigger one: the row is kept, orphaned, until the parent arrives.

**Refusing a remote delete:** a `TableSyncConfig::delete_guard` (SQL, primary key bound as `?1`…) makes `apply_remote` keep a row whose incoming tombstone it matches and re-stage the row's cells, resurrecting it everywhere. `assets` uses it so a device still referencing or recently claiming an image undoes another device's sweep.

**Invariants spanning rows** (only one default study profile, say) survive cell-level LWW as a `PostSyncTask` (`sync/post_sync_task.rs`) implemented in the owning module and registered in `create_injector.rs`'s `register_post_sync_tasks`; the engine runs them between applying remote cells and pushing. Each must be deterministic — decide from `created_at`/`id`, never local time or `modified_at`.

### Naming Conventions

- DTOs: `*RequestDto`, `*ResponseDto` (used at the API boundary)
- Entities: plain struct names
- Repository traits live in a module's `repositories/`, implementations in `infrastructure/repositories/sqlite/`; likewise client traits in a module's `clients/` and their HTTP implementations in `infrastructure/clients/`
- Error types use `thiserror`; all commands return `Result<T, ApiError>`
- A command takes its data in its request DTO, an optional part as a `#[serde(default)]` field, never as an extra loose argument; when a service the DTO goes to doesn't use a field, the handler takes it out first (`create_extract` does `std::mem::take(&mut dto.pdf_regions)` and hands the regions to `PdfHighlightsService`)
- IDs must be written to repositories as **hyphenated** UUID strings (`id().hyphenated()`), never `.to_string()`/`.simple()` — this also keeps them TEXT-affinity so they stay eligible as sync primary keys (see BLOB note under Sync above).

### Events

Backend → frontend event names and payloads live under a module's `events/` directory (e.g. `elements/events/element_created_event.rs`), never in `dto/` or inlined in a service — one file per event, holding both the name constant and its payload struct (e.g. `ELEMENT_CREATED_EVENT` + `ElementCreatedEventDto`). The frontend mirrors this at `src/api/<module>/events/<eventName>.ts` (e.g. `CONVERT_MARKDOWN_TO_LEXICAL_EVENT` + `ConvertMarkdownToLexicalEventDto` in `src/api/common/events/convertMarkdownToLexicalEvent.ts`), in whichever `api/` module matches the Rust event's module. Keep the event name string identical on both sides by hand — there's no compile-time link across the language boundary.

### Element Duplication

Elements (`Folder`, `LearningAsset`, `Extract`, `Card`) share structure via traits in `elements/entities/traits.rs`: all implement `Element` (`meta`) and `Tagged` (`tags`); `Extract`/`Card` also implement `Derived` (`parent`). Prefer these over duplicating per-type logic:

- `element.meta()` instead of repeating `element.meta.id / .name / .position` per type.
- `tag_strings(tagged)` instead of inlining `.tags().iter().map(|t| t.to_string()).collect()`.
- `ExtractParent`/`CardParent`'s `from_type_and_id`, `type_str()`, `id()` instead of repeating `"learning_asset" / "extract" / "folder"` match arms (`Extract` uses `ExtractParent`, `Card` uses `CardParent`, both over LearningAsset | Extract | Folder).
- Generic helpers for patterns that repeat across element types.

## Frontend Architecture (`src/`)

**React 19** (with the React Compiler) with Redux Toolkit, React Router 8, and Vite.

### Key Directories

- `api/` — Typed wrappers around `invoke()` calls, mirroring backend modules (`aiIntegration`, `ankiSync`, `appInfo`, `assets`, `backend`, `bibliographicalSources`, `common`, `elements`, `imageOcclusion`, `import`, `recall`, `savedQueries`, `search`, `settings`, `statistics`, `study`, `sync`, `systemChrome`, `trash`)
- `features/` — Route-scoped feature modules, e.g. `App` (root shell), `ElementViewer` (editor/reviewer for a selected element), `Sidebar` (file tree), `Study`, `Import`, `Settings`, `Aside`, `Updater`, `Ai` (assistant chat), `AnkiSync`, `Auth`, `ElementsBrowser` (the Browser), `ImageOcclusion`
- `components/` — Shared cross-feature components (e.g. `Editor`, the Lexical-based rich text editor, and `AppTooltip`, the tooltip every feature uses — see UI Guidelines)
- `stores/` — Redux slices: `elements`, `elementDetails`, `user`, `sync`, `settings`, `bibliographicalSources`, `study`, `search`, `app`, `aiContext`, `aiPrompts`, `ankiSync`, `imageOcclusion`, `tableOfContents`, `trash`, `collectedPieces`, `linkHistory`, `elementsBrowser`
- `hooks/` — Reusable hooks; notably `useApi` for loading/error state around API calls
- `managers/`, `utils/`, `config/`, `types/` — Helpers, constants, shared types

### Routing

Routes are defined in `src/router.tsx`. For type-safe navigation and param reading:

- **Navigate** using builders from `src/paths.ts` (e.g. `paths.element(type, id)`) — never interpolate route strings manually.
- **Read params** using `useElementParams()` from `src/hooks/useElementParams.ts` — returns `ElementId | null`, never call `useParams()` directly.
- When adding a new route, add a builder to `paths.ts` and update `useElementParams` if the route has params.

### Data Flow

1. Component calls a typed wrapper from `src/api/`
2. Wrapper calls `invoke("command_name", params)` (Tauri IPC)
3. Backend handler runs and returns `Result<ResponseDto, ApiError>`
4. Errors surface via `ApiError`; success updates local or Redux state

The `useApi` hook standardizes async calls via a `callApi` function. **Route each logical action through one `callApi` call** (from `useApi`/`useApiWithCustomError`), not direct `invoke()`/wrapper calls or multiple `callApi` calls per action. Always surface the resulting error in the UI near the triggering action (inline, e.g. `AuthModal`); fall back to a Mantine notification (`notifications.show(...)`) only when there's no sensible inline spot — as `src/stores/sync/syncActions.ts` does for the sync thunk, which runs outside any component.

### Backend → Frontend Request Bridge

Some backend work (e.g. producing Lexical JSON) can only be done on the frontend. `common::request_bridge::RequestBridge` (backend, DI-registered) and `useFrontendRequestBridge` (`src/hooks/useFrontendRequestBridge.ts`) together give a reusable backend-initiated request/response channel over Tauri events — the reverse of the normal `invoke()` flow:

1. Backend calls `bridge.request(app_handle, event, payload).await`, emitting `event` with `{ requestId, ...payload }` and awaiting the answer (with a timeout).
2. Frontend calls `useFrontendRequestBridge<TEvent>(event, handler)` once (e.g. in `App.tsx`); it listens for `event`, runs `handler(payload)`, and auto-reports the result via `resolve_frontend_request`. `TEvent` must extend `FrontendRequestEvent` (include `requestId`).

Event name/DTO live together under `src/api/<module>/events/` as usual (e.g. `CONVERT_MARKDOWN_TO_LEXICAL_EVENT` in `convertMarkdownToLexicalEvent.ts`) and must match the Rust `request()` call's `&str` by hand — no compile-time link. Reference implementation: `src/features/App/hooks/useLexicalConversionBridge.ts` + `common/services/implementations/tauri_lexical_json_converter.rs`.

### Element Tree

`elements.tree` holds the whole tree without content. It's fetched at startup and after syncs, restores and bulk operations; everything else patches it in place so the sidebar never waits on a reload: rename (`setElementName`), move (`moveTreeNode`, from `move_element`'s response), trash (`removeTreeNode`) and creation (`addTreeNodes`, from `elementCreated` events batched in `useElementTreeState`). Reducers find nodes with `findTreePath` on the original state, because walking the Immer draft proxies every node it passes. Keep unchanged subtrees the same objects: `dtosToTreeData` reuses their conversion.

The tree never expands on its own (`useElementTreeExpansion`): opening, studying or creating an element elsewhere leaves it as it is, and the open element's collapsed parents are highlighted instead. It expands only on the user's request: the tree's search box, creating from a node's menu (`onAfterCreate`), the `focus-tree` command, which reveals and focuses the open element, an import, which expands down to the one element it opens (`openImportedElement` → `requestTreeReveal`, waiting for the element to reach the tree), and splitting into parts, which reveals the first one, both without taking focus.

The sidebar renders it with `VirtualElementTree`, which adds drag and drop (`useTreeDragDrop`; `FlatTreeNode` has none) to `VirtualTree` (`src/components/VirtualTree/`): `flattenTreeData` + Mantine's `FlatTreeNode` + `@tanstack/react-virtual`. The table of contents uses `VirtualTree` too, and scrolls to a row with its handle's `scrollRowToTop`. Only rows near the scroll position are mounted, so don't query the DOM for a row that may be off screen; a row being renamed, dragged or focused stays mounted. Components using `useVirtualizer` need `"use no memo"`, as the React Compiler would cache its results. Keep rows cheap to mount, since scrolling mounts several per frame: a row's tooltip is a `HoverTooltip` (`src/components/AppTooltip/`), mounted only once it opens, never an `AppTooltip`, `ElementTreeNode` mounts its actions menu only while its button shows, and `useTreeItemAria` labels only newly mounted rows. While a list is scrolled by more than its height at every step, as by dragging the scrollbar, `useFastScroll` has the rows that mount show only their name (`DeferredRow`; the results table's row does so itself, with `useRowShown`), in every virtualized list but the AI chat, whose messages have no name to show; a row once shown in full stays so, and a single jump shows full rows at once. Keep a list's estimated row height exact, or its rows shift as they fill in. A list that measures its rows inside a `ScrollArea` sets `useAnimationFrameWithResizeObserver`, as the virtualizer otherwise resizes the list inside its `ResizeObserver` callback, which the `ScrollArea` watches too, and each row that misses its estimate logs a "ResizeObserver loop" error. Tests get every row through the mock in `src/__test__/setup.ts`, as jsdom has no layout.

### Study Queue

`study.queue` can hold every due element, so its reducers work on `plainQueue(state)` and assign a new array: array methods on an Immer draft proxy each item they touch, which costs seconds on a long queue. `PriorityQueueList` virtualizes it like the tree, sharing `useVirtualListScroll`; a row (`PriorityQueueRow`) is memoized; each title is truncated to one line, but rows are still measured (font sizes vary), and `getItemKey` runs per row on every remeasure, so keep it allocation-free. `get_due_elements` returns names from the same query; don't look elements up one by one. Its due queries scan `meta` in table order (`NOT INDEXED`), as the priority index reads every live row at random, and new cards' profiles resolve once per parent, not per card. Its order is stateless (`order_by_priority_with_fuzz`): each element's rank among every live element's priority, nudged by a seed fixed per element and day, so reviews never reorder the rest and every device agrees; today's deferrals (the Later button, kept in `learning_asset_skips`, synced) go last. A profile's `bury_new_siblings`/`bury_review_siblings` drop new or review cards whose sibling (same image occlusion, else same parent extract: `sibling_group`) was reviewed today (`get_sibling_reviews_since`) or is a kept new or review card of a burying profile ahead in the queue; a card reviewed today itself is never buried. Burying and the new-card cap run in one walk (`keep_daily_cards`), so buried cards free the cap's slots and a card the cap drops buries nothing. New cards (no review, or reset since) are capped per effective profile at `new_cards_per_day`, less those first reviewed today (`get_cards_first_reviewed_since`, from the synced logs, so devices share one allowance). Grading a card to its profile's `leech_threshold` lapses (and every half of it after) tags it `leech`, optionally suspends it, and emits `CARD_LEECHED_EVENT`, which `useLeechNotifications` turns into a notification offering an AI rewrite (not for image occlusion cards). A new card without a known profile (none created yet, or one deleted on another device) counts against the default profile's allowance. Profile changes that move these allowances (a new `new_cards_per_day` or bury setting, assigning, deleting or a new default) emit `ELEMENT_DUE_CHANGED_EVENT`, so the preview refreshes and a running session takes in newly allowed cards, though a lower limit never drops cards it already holds.

A session ends only when its queue runs out or the user ends it (`enter-edit-mode`). Only the queue's own navigations choose the element under review (`timedElementId`): start, advance, Return and priority queue clicks pass `REVIEW_NAVIGATION_STATE`, which back and forward ignore. Any other page, even a queued element's, marks the user away (`sessionRouteChangedAction` via `useStudySessionAway`, keyed on the route, as `elements.currentElement` outlives its page); the bar then offers Return, and Review on a queued element. Any open of the asset under review (Return, the sidebar, back) picks it up where it was left: its views report on unmount where they were scrolled and the read point's precedence (`useReviewResume` → `reviewedElementLeft`, kept as `study.resume` for the element under review only), so a learning asset reopens at that scroll position (the text view's `core/viewPosition.ts`; the PDF view's embedpdf viewpoint anchor, `PdfViewPosition`, at the current zoom), not its read point, which is left for the next session, and a manual set still holds off scroll tracking. Any other element opens afresh. The priority queue highlights the element under review, not the open page. The clock keeps running while away, as a detour is part of the review, and switching elements banks the time spent (`timeSpent`, resumed into `shownAt` on return), so a review logs every visit to its element. Read the element under review through `selectStudySessionElement`, which is `null` outside a session, while away or until that element has loaded. A queued element rescheduled while visiting it leaves the queue (`applyScheduleChangeAction`).

### Search Results

`SearchResultsTable` (the Browser and `QueryBuilderModal`, which share `useElementSearch` and `useFilterOptions`) can list every element, so `SearchResultRows` virtualizes it with spacer rows, keeping it a real table. `useFocusedRow` keeps its focused row mounted, as it does in `TrashList`, which virtualizes the trash like the queue. Columns need fixed widths, or they'd shift as rows mount, and a cell keeps to one line, with the rest in its `CellTooltip` (a `HoverTooltip`, but for cells that open on tap), so rows are equally high, and the first one mounted gives the height estimated for the others, as a wrong guess has every new row recompute the whole list; the table scrolls in its own area under a sticky header once taller than its `maxHeight`, so its horizontal scrollbar stays in view. It has no border or row lines, only stripes, and a selected row is tinted. Where rows can be selected, clicking anywhere in one but its name, which is a link, toggles it, and in the Browser Escape clears the selection and mod+A selects every result (`useSelectionHotkeys`). The Browser searches again when elements change outside it (`useElementChangesRefresh`: the tree, or a trash, due or suspend event). `SearchResultsPanel` puts its toolbar right above it, in the Browser and the query builder alike, with the same parts in the same order on every screen: the query picker, the filters, Actions (an icon, greyed out without a selection, else with the number selected as a badge) and Columns, on one line, or two where the toolbar itself is narrow (`ONE_LINE_MIN_WIDTH`): on a phone, but also beside open sidebars. The result count follows the title as its `SecondaryText`: in the app header for the Browser, set with `useHeaderSecondaryText` (which any page can use for a detail after its title), and in the query builder's own. In a panel that narrow the table shows one column beside Name (`narrow`, passed to the panel's `children`), the sorted one unless another is picked in its header's menu (`ValueColumnMenu`, `useNarrowTable`; the pick is kept in the `elementsBrowser` slice), which also sorts by it and replaces the Columns menu, and each row's details button opens every value in a bottom sheet (`ResultDetailsDrawer`); the picked columns are kept for the wide table, and rows must stay equally high in both, as their measured heights are shared. The toolbar's height never changes, so the table never shrinks or jumps: the chips scroll sideways (`ElementFilters`' `Scroller`, after the Filter button). The Browser's takes exactly what's left of the window, and the query builder's of its `fullHeight` modal, so the page doesn't scroll, except (in the Browser) in a short window, like a phone held sideways (`useTableFillsPage`). Pass id lists to SQLite through `ids_json`: a bind per id fails past 32,766 ids. Read a list that can hold every element (the tree, a search, the priority order) as one JSON value (`json_group_array`, `parse_json_rows`), as sqlx hands rows over one at a time, several times slower than SQLite finds them. `search_elements` sends tag names only, and `get_priority_info_batch` reads ids only, as both run on every search. Study profiles are resolved only when asked for (`includeStudyProfile`, while that column is shown or sorted by), as it walks the whole tree. When the filters or sort change along with the columns, as on loading or clearing a saved query, the table keeps the old columns until the new results arrive (`useElementSearch`'s `shownColumns`).

A filter chip closed without a value is removed (`isBlankFilter`), and until it has one `useElementSearch` leaves it out, so adding a filter neither empties the table nor searches again; a scope leaves it out too (`ElementFilter::is_blank`, in step). The Content filter matches the stored text as the global search does (`ids_with_text`: `TextPrefilter`, then `find_matches` for what `LIKE` can't settle), looked up before the search's own SQL; folders and PDFs have no stored text, so "does not contain" leaves them out too. A new filter field or operator is skipped by older builds (`SavedQueryFilterRow::into_filter`), so a synced saved query matches more there. **Study these results** (`StudyResultsMenuItem`, in the Browser's ⋯ menu beside the query, as the toolbar has no room to spare) scopes studying to the Browser's query (`queryScope`, shared with the query builder), not to the selection, and starts a session. `useBulkActions` runs the actions of both the Actions menu and a row's right-click menu (`ResultsContextMenu`), which acts on the selection only when the row is in it. The selection stays after an action, for the next one, but for a deletion. **Spread due dates** (`DueSpreadingService`) makes the active ones due evenly over some days, highest priority first, with a preview and an Undo from the backend (`undo_spread`, which leaves alone what was changed since), and **Move to folder** (`ElementMoveService::move_many`) leaves what's inside another selected element there and refuses what holds the target. A finished element has no due date in a search (`DUE_EXPR`), as it's never due again.

The table's columns are declared once in `searchResultColumns.ts`; the picked ones are part of a search: a saved one keeps them (`SavedQuery::columns`, stored in `synced_configurations` rather than its own table, as a migration would stop older devices syncing), and changing them marks it Edited. `SavedQuerySelector`, before the filters, is the scope pickers' `QuerySelect` (clearing it clears the filters too, and resets the sort and columns if a saved query, which set them, was loaded) and a ⋯ menu (`SavedQueryActionsMenu`) to save, revert, rename, duplicate or delete the loaded query, with a dot while it has unsaved changes, so nothing competes with the modal's "Use query". A failed action shows its error under the picker, or in the save or rename modal, which stays open. The query builder starts with the saved query's, else the Browser's. A sortable one also needs a `SearchSortColumn` on both sides. The Browser's search lives in the `elementsBrowser` slice, so leaving and returning keeps its filters, sort, columns, loaded saved query, selection, results (shown at once, then searched again) and scroll position (`useBrowserScroll`, with the measured row heights, as `scrollTop` means other rows without them); the first four also survive a restart (`elementsBrowserStorage`), and `resetElementsBrowser` forgets them when the database changes. Selected elements that no longer match are deselected. `ElementSelect` shows where each element is, from the tree, as several can have the same name, and lists the best name matches first (the `nameMatch` sort, only for pickers, never a table column), so its limit doesn't cut an exact one.

**Set priority** (`SetPriorityModal`) only sends the picked `PriorityChange` (a range, or raise/lower by a percentage): `plan_priorities.rs` works out each element's new position, for the preview (`preview_element_priorities`, which lists only both ends of the plan) and again from the live queue on Apply (`change_element_priorities`), the others keeping their order in the positions left. Undo is `set_element_priorities` with the old positions Apply returned, offered only until the queue changes in another way (`PriorityUndoMessage`). The single-element slider (`usePriorityControls`, in the Priority modal and the import) likewise has `resolve_priority` turn a position or percentile into the place in the queue, so no position math lives in TypeScript.

### Global Search

The sidebar's Search tab (`features/Sidebar/components/GlobalSearch/`, `mod+shift+F`) finds a substring in every live element's stored plain text (`content_text`, `front_text`/`back_text`) through `search_content`, most recently modified element first. Its `QueryPicker` (shared with the study scope: a dropdown plus a button opening `QueryBuilderModal`, which has the Browser's `SavedQuerySelector`) narrows it to a saved or custom query, an `ElementScope` the command resolves to ids with `SearchService::scope_matching_ids`, as the due queue does. There's no index: SQL prefilters with `LIKE`/`instr` (`sqlite_content_search_repository.rs`) and `search/utils/text_matches.rs` matches exactly, overlapping and case-folded like `findMatches.ts`, so each match's `index` is the one find in page gives it. Keep the two in step: a click opens the element through `openSearchAtMatch`, and `useSyncSearchMatches` starts on that index. A newer search supersedes a running one (`LatestContentSearch`, checked between batches of texts), which then returns `null`. PDFs have no stored text and aren't searched.

### Rich Text (Lexical)

The editor uses **Lexical**, built via its extension system (`@lexical/extension`'s `defineExtension`/`buildEditorFromExtensions`), not the older plugin-array API. `src/components/Editor/editorExtension.ts` exports the shared `editorNodes`, `editorExtensionDependencies`, and static `editorTheme` used by **both**:

- `Editor.tsx` — the interactive editor (adds its own `AutoFocusExtension` config and dynamic theme entries like Shiki code-block classes)
- `lexicalJsonConversion.ts` — a headless editor (`runHeadless`) converting HTML/serialized-node fragments to Lexical JSON outside React (e.g. Import, building extract/card content from a highlight)

Highlighting code with Shiki is slow (about 200 ms for a code-heavy learning asset), so in `Editor.tsx` it's `lazy`: past an editor's first 2,000 characters of code, `CodeHighlightExtension` leaves a block plain until it's within a view's height of the screen (`trackCodeNearView`). An update made as the reader scrolls, like that one, needs `SKIP_SCROLL_INTO_VIEW_TAG`, or Lexical scrolls back to the caret, `SKIP_DOM_SELECTION_TAG` while the editor isn't focused, as restoring its caret takes the focus from the field being typed in (`SKIP_SELECTION_FOCUS_TAG` doesn't prevent that), and `HISTORY_MERGE_TAG`, so it isn't saved or undone as an edit.

**Undo reaches beyond the text:** an edit that also changes something outside the editor calls `$addHistoryEffect({ undo, redo })` (`plugins/HistoryPlugin/HistoryEffectsExtension.ts`) inside its `editor.update`, which makes it an undo step of its own; the effects then run, one at a time, whenever exactly that step is undone or redone. Making an extract or cloze from a highlight (undo trashes it, redo restores it) uses it, through `features/ElementViewer/utils/elementHistoryEffects.ts`. Collecting a piece is one too (`collect/pieceCollectedEffect.ts`), though it leaves the text as it is: undoing it takes the piece back, unless it has been used since. Removing highlights always goes through the `remove-highlights` command, sent once the elements are trashed (`trashed`), so one that can't be trashed keeps its highlights: `collect/highlightGroup.ts` keeps an extract's highlights in every editor together, made from collected pieces or removed: undoing either in any of those editors trashes or restores the elements and does the same to the other editors' highlights (and the pieces), stepping through their history instead of adding to it where that edit is their next step (`stepHistoryQuietly`), so Ctrl+Z there doesn't reverse the undo. Don't work out what to undo from which highlights are in the text, as undoing a paste of a highlighted passage would then trash its extract. The history goes with its editor, so a split scrolled away or an element left can't be undone. What that history may not reach, an extract made from collected pieces (whose editors may not have the focus, or may have unmounted) and everything made in the PDF view (which has none), is confirmed with `useElementCreatedNotification` instead, whose Undo trashes the element, sends `remove-highlights` to the open view and brings collected pieces back; it's offered only while the source is open and its view can take that command (`useRemoveHighlightsCommand`, for a PDF once its highlights have loaded). Send the command through `utils/removeHighlights.ts`, which keeps the removal for the next visit when the source was left while its elements were being trashed.

Keep node types, extension dependencies, and the static theme in sync between these two — a mismatch (e.g. a missing theme key like `tableScrollableWrapper`) causes divergent behavior or dev-only warnings between them. Cell content is stored and transferred as Lexical JSON.

On the backend, an editor's content is a `LexicalDocument` (`elements/value_objects/lexical_document.rs`), its JSON text as stored and sent, with what's read from it as methods (`plain_text`, `is_blank`, `headings`, `blocks`, `parse`…), whose helpers are private to it; Lexical's node names and JSON walkers live in `elements/utils/lexical_json.rs`; take and return it rather than a `String` wherever content passes, converting only where it leaves for SQL, the frontend or Anki.

### Card Types

A card holds a `CardContent` (`elements/value_objects/card_content.rs`, `src/types/elements/cardContent.ts`), whose fields depend on its type (`CardType`), each a Lexical document: `basic` a front and a back, `cloze` and `imageOcclusion` one `text`, answered in place, and an optional `extra` shown with the answer (Anki's Back Extra; never blank, `normalized`). The type decides how a card is shown, edited and answered, never how it's scheduled. `cards.type` holds the type and `cards.content` its fields as JSON. `documents()`/`cardDocuments` list the fields in the order search (`front_text`, `back_text`), naming and find in page (editor keys `front`, `back`) go through them, so keep all of them on it. `set_card_type` turns a card into another type without losing anything, never to or from an occlusion; `CardTypeField` runs `saveOpenEditors` before it, as it converts what's saved, and stops when that fails.

What knows no types, above all Anki, reads a card as a question and an answer (`CardContent::sides`) and gives it back with `from_sides` (an import, whose back may say more than the answer) or `from_edited_sides` (an edit in Anki, whose back is now the answer); `elements/utils/cloze_sides.rs` converts between these and a cloze's text (finding a back's answers in `cloze_answers.rs`), and `occlusion_sides.rs` an occlusion's.

**Cards saved before they had content** (migration 22) have `content` NULL and their two sides in `front`/`back`. `convert_cards_without_content` converts them once, on opening the database (`run_data_migrations`, after the SQL migrations, for data changes that need Rust) and after a sync (as rows pushed before the update, or by a device not yet updated, still arrive like that), and empties `front`/`back`; nothing else reads those columns. It's staged for sync like any write, keeping `content_modified_at` so Anki edits are judged by the card's last real change. That assumes every device updates at once and syncs on start: as `cards` syncs whole rows, a device converting stale sides after another device edited them would overwrite those edits, and an edit synced as two sides by a device still on the old version, to a card already converted, is ignored until the card is edited again.

A cloze's text holds its clozes as plain text, as written: `{{answer}}`, `{{answer::hint}}` or Anki's `{{c1::answer::hint}}`, the answer may hold formatting and equations. A `\` makes the `{`, `}`, `:` or `\` after it text (`findEscapes`, `escapes`), so `\{\{name\}\}` is a literal `{{name}}` and `{{std\:\:vector}}` a cloze whose answer is `std::vector`; a lone `{` or `:` needs none. Whatever turns text into a cloze (the Cloze button's `$turnHighlightIntoCloze` and the PDF view's `clozeTextToHtml`; `cloze_from_sides`) escapes what would read as syntax: brace pairs in the text (`escapeClozeText`, `escape_cloze_text`), and in the hidden part every brace and `::` too (`escapeClozeAnswer`, `escape_cloze_answer`), so a template's `{{name}}` or a selected `{{Vec::std}}` stays text, and `sides_of_cloze` gives Anki its sides without the escapes (`unescape_cloze_text`). In the editor each escaping `\` is marked (`escape` part) and folded away unless the caret is beside it, as the reader needn't see it. `clozeSyntax.ts` and `cloze_syntax.rs` read it the same way, a line (block) at a time (a list item or a table's paragraph too), through an extract's highlight over it, never in code or inside an equation; keep them in step. In the editor, `ClozeSyntaxPlugin` (only in a cloze's text) marks each run of the syntax as a `ClozePartNode` (`open`, `answer`, `separator`, `hint`, `close`) to style it: one blue-tinted run, all bold and in one dark blue (blue-9 on blue-1; blue-1 on a deep blue-9 chip in dark mode, mirroring light). Inline code, an equation or a link in one keeps its shape but takes its colour and tint (`data-in-cloze`). Shown, a cloze is folded to `[answer]` unless the caret is in it (`data-cloze-folded`), so showing the answer barely moves the text and it looks as it did asked and the syntax shows only where it's edited. A hint that's blank or only `...` counts as none on both sides (`isEmptyHint`, `is_empty_hint`). The marks are the editor's own: a `ClozePartNode` reads back as plain text, and `ClozeCardView` saves through `toPlainSyntax`, so only the syntax is stored as written, and the stored plain text (search, find in page) holds it as written. The AI's cloze tools write the same syntax. All clozes of a card are hidden together, as it has one schedule. While a card is asked, under its `data-answer-hidden` wrapper, each cloze is a `ClozeTokenNode`: one inline unit shown as `[hint]` (`[...]` with none), in the same colours, as Anki does, holding the nodes it was written with, so the answer isn't in the text at all and nothing needs guarding: a deletion takes it whole (Undo brings it back), and find in page finds its hint but not its answer. Its hint is edited in place, in an editable island in the token that Lexical leaves to the browser as it does an input: `registerClozeHints` only saves what's typed (`setHint`, escaped by `escapeClozeHint`) and moves the caret in and out at its edges. A cloze typed meanwhile becomes a token once closed. A token lives only there: its own transform turns it back into its text once the answer is shown and in any other editor it's pasted into, `$prepareCopiedContent` does so for extracts and cards, and `toPlainSyntax` for saves, so it's never stored. An undo runs no transforms, so the plugin converts again after one. Don't go back to hiding the answer in the text with CSS: the caret, deletions, selections and IMEs then each need a guard. Folded braces (once shown) keep their full height, see-through under the drawn brackets, as a caret beside zero-size text isn't drawn. `ClozeHiddenNode` is only a placeholder on a front in sides.

An image occlusion's text holds the image once, its `occlusionTarget` naming the mask the card quizzes. `OcclusionCardView` keeps that one editor mounted and lifts the mask through `renderOcclusionOverlay`, so the image never reloads or moves; the target's stored `revealed` only matters in sides.

Each type has its own renderer, picked in `features/ElementViewer/cardTypes/CardContentView.tsx`, and those answered in place share `InPlaceCardView`; `CardElementViewer` around it keeps the content and saves it; it's remounted by a refresh or a type change made here, never because the stored type differs, as a sync's reload changes that before it saves what was typed. To add a type, add a migration with it, so older devices stop syncing until they update (they'd read it as basic and save it back as one, dropping its fields), add its variant to `CardContent` and `CardType` on both sides, follow the compiler (its renderer, `documents`, `sides`, `into_type`, its labels in `cardTypeOptions.ts`, the type's and its fields' (`CARD_FIELD_LABELS`, shared by the views and the AI's snippet), and its icon). The type is shown and changed in Element info's Details, in the Type row every element has (`ElementTypeField`, read-only but for a card's `CardTypeField`), which the `change-card-type` command opens and focuses.

### Learning Asset View (`src/features/ElementViewer/LearningAssetView/`)

A learning asset renders as a virtualized stack of splits (live Lexical editors near the viewport, placeholders elsewhere): `core/`'s `ReaderCoreProvider` owns mounting and `navigate(seq, land)`, the only way to scroll somewhere, and each feature is a `LearningAssetPlugin` listed in `plugins/index.ts` — never a new prop on `LearningAssetView`, `SplitSlot` or `ElementEditor`. Load the `learning-asset` skill before changing it. `marks/` and `readPoint/` one level up are shared with the PDF view, and read point and mark commands are dispatched with `runReadingCommand` and handled with `useReadingCommand` (`src/commands/readingCommands.ts`), not window events.

The PDF view (`src/features/ElementViewer/PdfView/`) mirrors this without a plugin registry: `core/PdfCoreProvider` shares the document and `goToPage(page, options)` (`usePdfCore()`), the way to jump (it moves embedpdf 3's `Stage` and hides the header, but for the `opening` jump, which keeps the header and footer shown, as in the text view; a jump made by a plugin, like a search match, calls `announceJump()` instead), and `readPoint/`, `marks/`, `highlights/`, `search/`, `outline/` and `toolbar/` hold its features, nested as providers in `PdfDocumentContent`. Extract and cloze highlights never go into the PDF: `highlights/PdfHighlightsProvider` keeps them as our own JSON (embedpdf 2's annotation transfer format, which older builds still read) and `PdfHighlightLayer` draws them on each page, in the editor's translucent tint (so overlaps deepen) multiplied onto the page (so text stays black). Capture area (embedpdf's snapshot tool, started from the toolbar or `capture-area`; `highlights/PdfCaptureMenu`) makes an image extract whose source regions `create_extract` saves in the same transaction (`CreateExtractDto.pdfRegions` → `PdfHighlightsService::add_capture_regions`). As the backend can thus add highlights the view hasn't loaded, the view saves its whole list with `previousHighlightsJson`, and `PdfHighlightsService::save` applies only what changed between the two (`merge_pdf_highlights`), so a stale save never drops a capture; a stored value that isn't a list counts as empty, as the view shows it. **Collect** gathers selections and captured areas, in every text view (learning assets, extracts and cards) and the PDF view, into one extract: Collect leaves the selection (or captured area) and so its menu in place, with the new piece and Create at hand (its button says "Added" for a moment), until the extract is made or the reader presses elsewhere; `pieceCollected` puts each, once, in the `collectedPieces` slice, per element: `useCollectedPieces` sets them aside on leaving it and brings them back on opening it again, and saves them in local storage for a restart, all but captured images, which local storage's few megabytes can't hold (`collectedPiecesStorage`, dropped when an element is deleted for good, never for being absent from the tree, as each account has its own database), the menus' `CollectedPiecesStrip` lists them (its open state remembered in local storage), a click on a piece sending `reveal-collected-piece` to the view to scroll to it, and `create-collected-extract` makes the extract (with the PDF pieces' highlights as `pdfRegions`), then sends `collectedPiecesCommitted` so each view highlights its pieces as it: the text view's `collect` plugin wraps them in its splits (mounting one off screen just for that with `ReaderCore.keepMounted`, one at a time, from a queue kept in local storage, `pendingSourceEdits`, so leaving the asset only defers them), the PDF view adds them (`usePdfCollectedPiecesCommit`). The text views share `features/ElementViewer/collect/`: each editor has a `CollectPlugin`, told which of the element's editors it is (`seq`: a split, 0 in an extract, 0 or 1 for a card's front or back) and given its view's `CollectHost`, which an extract or a card gets from `useElementCollect` (it must be told of each save, `onEditorSaved`) and the learning asset from its `collect` plugin, as its splits mount on demand. Pieces are drawn over the source until then, never saved into it: lighter extract yellow with a dashed outline, solid while pointed at in the list. `PdfSourceReveal` opens an element's source at its first highlight in reading order (by page, then from the top), falling back to the page when a stored highlight has no `rect`. A view shows its headings in the side panel's table of contents tab by dispatching them to the `tableOfContents` slice (`src/stores/tableOfContents/`) and handles the `go-to-table-of-contents-entry` reading command, as `outline/usePdfOutline` does with the PDF's bookmarks and the text view's `tableOfContents` plugin does with its headings (stored ones from `get_learning_asset_headings`, live ones from mounted splits).

### Splitting into Parts (`src/features/SplitIntoParts/`)

The `split-into-parts` command splits a text learning asset into **parts**, each a learning asset under it named "Original – Heading". A part isn't a _split_, which is only how one asset's content is stored. `LearningAssetPartsService` decides everything: `preview` finds the spots the text can be cut at (its first block, headings, the block after a horizontal rule: `part_starts.rs`) and groups them by the settings (heading level, horizontal rules, short ones joined) and the parts joined by hand (`build_parts.rs`); `split` gets the same settings and the starts of the chosen parts and groups them again, so the modal never works out a range or a title itself. The parts are copies without the original's highlights and image occlusions (`LexicalDocument::copy_of_ranges`), as removing a highlight trashes the element made from it, scheduled like any new learning asset and queued in reading order, and the original stays whole, as its highlights, marks and recall history belong to its text, and is marked finished. `chunk_blocks.rs` cuts a part into splits as the import's `splitContent.ts` does; keep them in step.

### Command Palette (`src/commands/`)

A single registry in `commands.ts` drives the Spotlight palette (`mod+K`), global shortcuts, and in-app buttons — each command declared once, consumed everywhere.

- To add a command, look at `commands.ts` (`commandIds`, `commandGroups`, `commands`) and follow the shape of existing entries.
- To trigger a command from a component, use `useRunCommand()` rather than dispatching the underlying action directly.
- An action of the open learning asset view (read point, marks, `capture-area`) is a command that dispatches a reading command (`runReadingCommand`), handled where its state lives with `useReadingCommand` (`PdfToolbar` for capture), and `enabled` only for the views that handle it; the one entry gives it its shortcut, a palette item and a row in the Shortcuts help.
- For displaying a shortcut, use `useShortcutDisplay()` (or `useCommandShortcut(id)` for a command's own shortcut) — never `formatShortcut()` directly, which doesn't know about touch input. The palette's own open shortcut is `SPOTLIGHT_SHORTCUT` in `src/config/shortcuts.ts`.
- `CommandPalette` is mounted once in `App.tsx`. To open it elsewhere, call `spotlight.open()` from `@mantine/spotlight` — don't mount a second `<Spotlight>`.

### CSS Naming Conventions

CSS Modules are used throughout the frontend. Class names use kebab-case in `.module.css` files, read in TypeScript/TSX by that same name: Vite keeps names as written (no `localsConvention`), so `styles.myClassName` is `undefined`.

```css
/* styles.module.css */
.my-class-name { ... }
```

```tsx
// Component.tsx
<div className={styles["my-class-name"]} />
```

## Testing Conventions

These conventions apply to both Rust (`src-tauri/`) and TypeScript (`src/`) tests.

### Naming

- **Rust:** function names follow `MethodName_Scenario_ExpectedResult` in `snake_case`, e.g. `set_content_on_cloze_added_new_repetitions_correctly`
- **TypeScript:** the string passed to `it()` follows `Should <expected behavior> when <input>`, e.g. `"Should return null when id is invalid"`

### Structure

Each test is divided into three sections using AAA comments, with a blank line between each section:

```rust
#[test]
fn method_name_scenario_expected_result() {
    // Arrange

    let input = ...;

    // Act

    let actual = subject.method(input);

    // Assert

    assert_eq!(expected, actual);
}
```

```typescript
it("Should <expected behavior> when <input>", () => {
    // Arrange

    const input = ...;

    // Act

    const actual = subject.method(input);

    // Assert

    expect(actual).toBe(expected);
});
```

### File locations

- Rust: inline `#[cfg(test)] mod tests { ... }` at the bottom of the source file, or a sibling `tests.rs` (`#[cfg(test)] mod tests;`) once they outgrow it
- TypeScript: `src/__test__/` mirroring the source tree

### React `act()` warnings in Vitest

Two recurring causes, both a state update settling a tick after a synchronous `act()`/`fireEvent` returns:

- Fake-timer async work (e.g. a debounced auto-save): use `await vi.runAllTimersAsync()` / `advanceTimersByTimeAsync(ms)` inside `await act(async () => {...})`, not the synchronous timer variants.
- `@mantine/hooks`' `useLocalStorage`: its cross-instance sync fires via `queueMicrotask`, settling one tick late — flush with `await act(async () => {})` after the triggering render/action.

## Adding a Feature

1. **Backend:** Add entity/DTO → repository trait + SQLite impl → service → register in `create_injector.rs` → expose as a Tauri command (`<module>_api.rs`)
2. **Frontend:** Add typed wrapper in `src/api/` → build UI in the appropriate `features/` module → dispatch to Redux if global state is needed
