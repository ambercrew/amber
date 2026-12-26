---
name: run-amber
description: >
    Starts Amber apart from the user's own app and data, and drives it: clicks, screenshots, benchmarks, and syncing
    with a local amber-backend. Use this skill when asked to run, try, screenshot, benchmark or profile the app, to
    check how something looks, scrolls, flashes or feels on a phone, to reproduce a bug or find out why something is
    slow, or to confirm a change in the real app rather than in tests.
---

# Running Amber

`scripts/amber.mjs` starts it and has the helpers to drive it. Write throwaway scripts in the scratchpad that import it by its full path, and look at every screenshot you take.

| To check                                                         | Use                                                                |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| Looks, layout, themes, phone width, touch                        | `openMock`: the frontend in Chromium on a demo library, in seconds |
| Anything the backend takes part in, and performance              | `start`, then `connect`: the real app, on a hidden display         |
| Syncing                                                          | also `server`, then `signUp`                                       |
| Android itself (system bars, keyboard, WebView), or how it feels | The user, with a short list of what to try                         |

## Leave the user's things alone

- **Their Amber is often running**, on port 1420 with their development data. Never stop it, never start `npm run tauri dev` yourself, and only kill what `stop` ends. The script uses its own ports, data folder (`~/.cache/amber-run`) and server database.
- **Never open their library in place.** When real data matters, ask, then start on a copy with `--db`. It's `<baseDatabaseDirectory>/<profile>/amber.dev.db`, both in `~/.local/share/dev.amberapp.amber/settings.dev.json`. Don't put what's in it in anything that leaves the machine.
- **Finish with `stop --clean`**, which also deletes the data and the server's database.

## The real app

```bash
A=.claude/skills/run-amber/scripts/amber.mjs
node $A start                  # Builds first: a minute or two after Rust changes. Frontend changes only need page.reload()
node $A start --db copy.db     # On a snapshot of a library, signed out
node $A server                 # amber-backend on port 5078, with a database of its own
node $A stop --clean
```

```js
import {
	connect,
	invoke,
	measure,
	signUp,
} from "/path/to/amber/.claude/skills/run-amber/scripts/amber.mjs";
const { browser, page } = await connect(); // A Playwright page
await page.keyboard.press("Control+Shift+N"); // Import, then setInputFiles on its input[type=file]
const tree = await invoke(page, "get_element_tree"); // Any backend command
await page.screenshot({ path: "shot.png" });
await browser.close(); // Only disconnects
```

- It starts with an empty library. Importing Markdown files is the quickest way to fill it.
- When it doesn't start, read `app.log`, `vite.log` or `server.log` in `~/.cache/amber-run`.
- `--show` opens it on the user's screen instead, which takes their focus, so only when they ask for it.
- The page can be driven because development builds open the port in `AMBER_DEBUG_PORT` (`cef_runtime` in `lib.rs`); Tauri's runtime refuses it otherwise.
- It runs on Linux only, and needs KWin, Docker for `server`, and `../amber-website` with its packages installed, for Playwright and the demo library.

## The frontend alone

```js
const { page, browser, missing } = await openMock({
	path: "/learningAsset/la-forget",
	cfg: { dark: true, os: "android" },
	context: {
		viewport: { width: 393, height: 800 },
		hasTouch: true,
		isMobile: true,
	},
});
```

The demo library and its commands are the website's `scripts/screenshots/mock.js`. `missing()` lists commands it doesn't answer, whose results are `null`: when one matters to what you're checking, use the real app.

## Measuring

`measure(page, action, { reset, runs, cpu })` gives medians: `settled` (ms to the last change on the page), `blocked` and `longest` (long tasks) and `dropped` frames.

- Compare with the same script before and after the change, on a large library. Run the unchanged version twice first: a difference within what those two differ by is no result.
- `settled` includes animations, so look at `blocked` for the work done. `cpu: 4` stands in for a slow phone.
- It's a development build with React's development mode, so trust the comparison, not the absolute times. For Rust, time the command in a release build.
- A few runs are enough. Report the numbers, and delete the script.
