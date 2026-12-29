---
paths:
    - "src/__test__/**"
    - "src-tauri/**/tests.rs"
    - "src-tauri/**/tests/**"
---

# Tests

Naming, structure and where tests go are in CLAUDE.md.

- A fixed bug gets a test that fails without the fix. When a test breaks, find out whether the code or the test is wrong before changing either.
- Render with `renderWithProviders` (`src/__test__/test-utils/`), never a file's own set of providers. Look there for a shared helper before writing one.
- Build Rust services from `create_test_injector` (`test_utils.rs`) rather than by hand; `create_file_backed_test_injector` is for tests that open a second connection.
- Frontend tests run in Cairo's time (`vite.config.ts`), whose clocks skip a midnight, so mistakes in counting days show on any machine.
- A passing test prints nothing: fix what logs a warning or an error rather than leaving it in the output.

## Pitfalls

**`act()` warnings** come from a state update settling a tick after a synchronous `act()` or `fireEvent` returns:

- Async work on fake timers (a debounced save): use `await vi.runAllTimersAsync()` or `advanceTimersByTimeAsync(ms)` inside `await act(async () => {…})`, not the synchronous variants.
- `useLocalStorage` from `@mantine/hooks` syncs its instances through `queueMicrotask`: flush with `await act(async () => {})` after the render or action that triggers it.

**jsdom has no layout.** Virtualized lists get every row through the mock in `src/__test__/setup.ts`; check scrolling and measuring in the app (`run-amber` skill).
