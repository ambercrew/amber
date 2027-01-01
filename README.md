<p align="center">
  <img src="public/icon.svg" alt="" width="96" height="96">
</p>

<h1 align="center">Amber</h1>

<p align="center">
  <strong>Remember what you read.</strong><br>
  Read your books, articles and PDFs in one quiet place, and turn them into knowledge you keep.<br>
  Every day, Amber shows you what to read next and what to review before you forget it. Free and open source.
</p>

<p align="center">
  <a href="https://github.com/ambercrew/amber/releases/latest"><img src="https://img.shields.io/github/v/release/ambercrew/amber?label=release&color=cd7f05" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-cd7f05" alt="MIT license"></a>
  <a href="https://discord.gg/krb7uWTQjt"><img src="https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white" alt="Join the Discord"></a>
</p>

<p align="center">
  <a href="https://amberapp.dev/#download"><strong>Download</strong></a> ·
  <a href="https://amberapp.dev/">Website</a> ·
  <a href="https://discord.gg/krb7uWTQjt">Discord</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/main-dark.webp">
  <img src="docs/screenshots/main.webp" alt="Amber with an article open: two highlighted extracts in the text, and the same extracts and their flashcards nested under it in the sidebar">
</picture>

## How it works

You read an article, a chapter, a paper, and a month later most of it is gone. With incremental reading, you work through many texts in small sessions, keep what matters from each, and meet it again before you forget it.

1. **Import** a web page, PDF, EPUB, Word or Markdown file, or an Anki deck, and give it a priority.
2. **Read** a little and stop anywhere. Amber keeps your place, and can ask what you remember after each section.
3. **Extract** the passages and figures worth keeping. Each comes back another day, linked to where you found it.
4. **Make cards**: select the words to remember and press Cloze to hide them, write a question, or cover parts of a picture.
5. **Review** texts, extracts and cards in one queue, most important first.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/extract-dark.webp">
  <img src="docs/screenshots/extract.webp" alt="A selected sentence with Amber's menu above it: Extract, Collect, Cloze, AI context and AI cards">
</picture>
<p align="center"><sub><b>Extract</b> what's worth keeping</sub></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/review-dark.webp">
  <img src="docs/screenshots/review.webp" alt="The study queue beside a diagram card with one label uncovered, and the Again, Hard, Good and Easy buttons">
</picture>
<p align="center"><sub><b>Review</b> in one queue, most important first</sub></p>

## Features

- **One quiet page for everything you read.** Articles, e-books, Word files and PDFs all open the same way, in your font and line width. A PDF can also keep its own layout.
- **Many texts at once.** Have ten books and papers on the go: Amber keeps your place in each. After a break, spread what's due over the coming days.
- **An AI tutor that knows your material.** It explains what you're reading, finds what you've saved, drafts cards for you to approve and checks what you remember. Use the AI plan you already have, such as ChatGPT or Claude. Ollama or an API key works too.
- **Reviews timed to your memory.** FSRS works out when you're about to forget each card. Set a goal for each subject, such as remembering 90% of its cards.
- **Cards for any subject**, with pictures, equations, code and tables.
- **Works with Anki.** Import decks, or sync cards, reviews and due dates both ways with Anki on your computer.
- **Find anything** by phrase, tag, due date or priority, then study the results or change them all at once.
- **Made for the keyboard**, with a command palette.
- **Yours, and offline.** Your library stays on your device. An account is only for syncing between devices.

## Download

The [download page](https://amberapp.dev/#download) picks the right file for your device. All of them are also on the [releases page](https://github.com/ambercrew/amber/releases/latest):

| System  | Files                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------- |
| Windows | `.exe` installer (recommended) or `.msi`                                                       |
| macOS   | `.dmg`: `aarch64` for Apple silicon, `x64` for Intel                                           |
| Linux   | `.AppImage` for any distribution, `.deb` for Ubuntu and Debian, `.rpm` for Fedora and openSUSE |
| Android | `.apk`                                                                                         |

Google Play, App Store (iPhone and iPad), Microsoft Store, Snap Store and Flatpak are coming.

## Building from source

Amber is a [Tauri](https://tauri.app/) app with a React frontend and a Rust backend. You need [Node.js](https://nodejs.org/), [Rust](https://rustup.rs/), [`protoc`](https://protobuf.dev/installation/) and [Tauri's prerequisites](https://v2.tauri.app/start/prerequisites/) for your system.

```bash
npm install
npm run tauri dev      # run it in development
npm run tauri build    # build it for your system
```

[CLAUDE.md](CLAUDE.md) describes the architecture, the conventions and the other commands.

## Contributing

Found a bug or have an idea? [Open an issue](https://github.com/ambercrew/amber/issues/new) or say hi on [Discord](https://discord.gg/krb7uWTQjt).

## License

[MIT](LICENSE). See also the [privacy policy and terms](docs/LEGAL.md).
