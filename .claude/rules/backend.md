---
paths:
    - "src-tauri/**/*.rs"
    - "src/api/**"
---

# Backend and its API

## Command handlers

A handler resolves a service, calls it and commits. No JSON reshaping or business rules in it.

```rust
#[tauri::command]
async fn some_command(injector: State<'_, Arc<Injector>>, ...) -> Result<Dto, ApiError> {
    let scope = injector.start_write_scope().await?;  // `start_scope()` for a command that only reads
    let service = scope.resolve::<dyn SomeService>();
    let result = service.do_work(...).await?;
    scope.save_changes().await?;  // Unit of Work: commits the transaction
    Ok(result)
}
```

- It takes its data in its request DTO, an optional part as a `#[serde(default)]` field, never as an extra argument. When the service the DTO goes to doesn't use a field, the handler takes it out first, as `create_extract` does with `pdf_regions`.
- Bulk commands take an explicit list of element ids, never the search that produced them: the frontend resolves the query first, and the backend knows nothing of `ElementFilter` there.
- All commands return `Result<T, ApiError>`; error types use `thiserror`.

## Write scopes

A command that writes starts with `start_write_scope()`, whose transaction is `BEGIN IMMEDIATE`. A plain scope takes a read snapshot at its first read, and SQLite then refuses its first write at once with `SQLITE_BUSY` ("The database is busy") if another connection is writing, as the busy timeout only waits for a transaction that hasn't read yet.

Keep a plain scope where:

- the command waits on something slow with its transaction open (the network, the frontend request bridge, an AI, Anki, cloud sync: `ai_integration`, `import`, `anki_sync`, `sync`, `backend`, `image_occlusion`), as it would hold the write lock meanwhile. It writes first or keeps its write short;
- a long read only rarely writes (`get_due_elements`).

## Queries

- Pass id lists to SQLite through `ids_json`: a bind per id fails past 32,766.
- Get what belongs together in one query, not one per element.
- Read a list that can hold every element as one JSON value (`json_group_array`, `parse_json_rows`), as sqlx hands rows over one at a time, several times slower than SQLite finds them.
- Startup queries must seek, not scan. Periodic background tasks start through `deferred_interval`, which holds their first run until the startup sync has been attempted, so they never hold the sync lock during it.

## Names and ids

- DTOs are `*RequestDto` and `*ResponseDto`; entities are plain names.
- Write ids to repositories hyphenated (`id().hyphenated()`), never `.to_string()` or `.simple()`. It also keeps them TEXT-affinity, which sync's primary keys need.

## Events

- Queue a frontend-bound event with `EventManager::push(name, body)`. It's sent only after the transaction commits, so the frontend never hears of a change that didn't persist; identical events are sent once.
- One file per event in the module's `events/`, holding the name constant and its payload, mirrored at `src/api/<module>/events/`. Nothing links the two at compile time, so keep names and DTOs identical by hand.

## Asking the frontend for something

Some work (producing Lexical JSON, replaying reviews) only the frontend can do. The backend calls `RequestBridge::request(app_handle, event, payload)`, which waits for the answer with a timeout. The frontend answers with `useFrontendRequestBridge<TEvent>(event, handler)`, called once at the app level, whose `TEvent` extends `FrontendRequestEvent`. `useLexicalConversionBridge` and `tauri_lexical_json_converter.rs` are the pair to follow.

## Platforms

- Never add a `default` feature to `Cargo.toml`: each `tauri.<platform>.conf.json` picks its runtime (CEF on Linux, WRY elsewhere), and a default would silently combine with it.
- Windows are built in `main_window.rs` (the config sets `"create": false`) so the CEF build can use Alloy style: Chrome style reserves Ctrl+N, Ctrl+Shift+N, Ctrl+T and Ctrl+W, which then never reach the page.
- `main_window.rs` hides the system's title bar for the page's own (`TitleBar.tsx`); macOS keeps its window buttons, drawn over it.
- Under CEF on Linux, Tauri's `startDragging` and `startResizeDragging` do nothing, so `linux_window_drag.rs` and `LinuxWindowFrame` stand in, with `gtk4` at the version Tauri uses. Once [tauri#16467](https://github.com/tauri-apps/tauri/pull/16467) or its like is released, delete the Rust file and the dependency, and call Tauri's own.
- Tauri and its plugins are on the v3 alphas, whose APIs still change: when bumping, check the `.changes/` notes on the `v3` branch of `tauri-apps/tauri`. `tauri-plugin-http` no longer re-exports `reqwest`; use the direct dependency.
