---
paths:
    - "src-tauri/src/sync/**"
    - "src-tauri/migrations/**"
    - "src/stores/sync/**"
    - "src/api/sync/**"
    - "src/managers/syncEventManager.ts"
    - "src/hooks/{useElementSyncRefresh,usePostSyncRefresh}.ts"
---

# Cloud sync

Sync between Amber devices. Sync with Anki is the `anki-sync` skill.

The `SyncEngine` pulls and applies remote changes, then pushes local ones. Its unit is a **cell** (one column of one row, a `CellChange` protobuf message); conflicts resolve last-writer-wins by Hybrid Logical Clock (`sync/hlc/`).

## Migrations and tables

- **Any migration stops older devices syncing until they update**: each device publishes its latest one in `device_schema_versions`, and a page from a newer one is refused (`SyncError::AppUpdateRequired`). Their local changes wait. Where a synced setting would do, store it in `synced_configurations` instead.
- **One new migration per release.** Never edit one that shipped in a release tag (`git tag --contains` its commit), but fold new changes into the unreleased one instead of adding another. A development database that already ran it doesn't matter.
- After changing a migration, `touch src-tauri/build.rs`: it embeds them when it's compiled, so otherwise sqlx checks the queries against the old schema ("no such table").
- A change to the data that SQL can't make goes in `run_data_migrations`, which runs after the SQL migrations.
- Every device can be assumed to update and to sync on start, so don't build support for older versions beyond the version check above.
- The server is its own repository, usually at `../amber-backend`. Check a change to the protocol, retries or auth against it.
- A synced table's primary key must be TEXT-affinity (a hyphenated UUID), as it's sent as JSON text; a BLOB key is refused at registration. A row-mode table can't have a BLOB column either.
- `sync/` stays generic: table names and domain rules live only in `sync/bootstrap.rs`'s `table_configs()`.
- **Never write to a synced table past its triggers.** `sync_cells` holds only metadata and a push reads values from the rows, so such a write would go out under the old HLC. That's why app triggers that write synced columns (`modified_at`) skip while `sync_applying` is set.

## Keeping devices consistent

- **An invariant spanning rows** (only one default study profile) is a `PostSyncTask`, implemented in the owning module and registered in `register_post_sync_tasks`. It must be deterministic: decide from `created_at` and `id`, never local time or `modified_at`.
- **FK repair discards a row only when its parent has a tombstone**, as a discard reaches every device. A row whose parent is merely absent is kept, orphaned, until the parent arrives.
- **`TableSyncConfig::delete_guard`** refuses a remote delete and resurrects the row everywhere. `assets` uses it so a device still using an image undoes another's sweep.

## The app keeps working during a sync

- Transactions stay short and start with a write. Each pulled page is staged in `sync_inbox` with the cursor, so a restart resumes, then applied in batches of `APPLY_BATCH_CELLS`. A batch takes every staged cell of its rows, so an element's meta commits with its content, and writes each row it completes, as one left in `PendingBuffer` would be lost if the sync stopped there.
- Anything that deletes what looks unreferenced must skip while `has_unapplied_remote_changes`, as the asset sweep and trash purge do.
- `SyncLock` serializes cycles. A push's own cells aren't pulled back (`skip_pushed_server_seqs`).

## The frontend

- A sync requested during another waits for it and shares its result (`syncEnded`), unless it passes `afterRunning` to push what was written meanwhile (closing, the end of an Anki sync).
- Only closing blocks, through `syncBeforeClose`, which the user may skip or leave to keep working; a close handler resolving `false` calls the close off.
- `sync` returns the changed rows' keys per table (`changedKeys`, `null` when too many or on failure); test them with `syncChangedKey`. `useElementSyncRefresh` remounts the open element's editors only when it's among them, once `PreSyncComplete` has saved what was typed, and leaves out the tables a viewer reloads itself (`recall_…`).
- An action that switches the backend's database (sign-out, deleting the account, a new directory) runs through `withoutSync` and finishes its own state changes inside, so a sync queued behind it sees them. It sets `isSyncHeld`, not `isSyncing`, so the sync button doesn't spin.

## Testing

After changing the engine, the store or the backend's sync, also run `sqlite_sync_store/tests/live_backend.rs`, which needs a running amber-backend and a verified account (ignored by default; its header has the command).
