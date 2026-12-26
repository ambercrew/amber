<p align="center">
  <img src="public/icon.svg" alt="" width="96" height="96">
</p>

<h1 align="center">Amber</h1>

<p align="center">
  <strong>Remember what you read.</strong><br>
  A free, open-source app for incremental reading. Keep the best parts of your articles, books and PDFs,<br>
  turn them into flashcards, and review each one just before you'd forget it.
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

Incremental reading means working through many texts in small sessions, and keeping what matters from each.

1. **Import** a web page, PDF, EPUB, Word or Markdown file, or an Anki deck, and give it a priority.
2. **Read** a little and stop anywhere. Amber keeps your place, and can ask what you remember after each section.
3. **Extract** the passages worth keeping. Each stays linked to where you found it.
4. **Make cards** by hiding the key words, writing a question, or covering parts of a picture.
5. **Review** texts, extracts and cards in one queue, most important first.

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/read-dark.webp">
        <img src="docs/screenshots/read.webp" alt="An article open partway, with a bookmark, two highlighted extracts and a table of contents">
      </picture>
      <br><sub><b>Read</b>: stop anywhere, and pick up where you left off</sub>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/extract-dark.webp">
        <img src="docs/screenshots/extract.webp" alt="A selected sentence with Amber's menu above it: Extract, Collect, Cloze, AI context and AI cards">
      </picture>
      <br><sub><b>Extract</b>: pull out what's worth keeping</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/cards-dark.webp">
        <img src="docs/screenshots/cards.webp" alt="A phrase selected in an extract, with the menu to turn it into a card">
      </picture>
      <br><sub><b>Make cards</b>: hide the words to remember</sub>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/review-dark.webp">
        <img src="docs/screenshots/review.webp" alt="The study queue beside a card with its answer shown and the Again, Hard, Good and Easy buttons">
      </picture>
      <br><sub><b>Review</b>: one queue, by priority</sub>
    </td>
  </tr>
</table>

## Features

- **Priority queue**: when you run out of time, it's mostly the small stuff that waits.
- **FSRS scheduling** (FSRS-6 and FSRS-7), which you can tune to your own review history.
- **Works with Anki**: import decks, or sync cards, reviews and due dates both ways with Anki on your computer.
- **Study profiles**: a retention goal, daily limit of new cards and reading pace for each subject.
- **Optional AI** that answers questions about what you're reading and the texts and cards you've saved, with links to the passages, drafts cards for you to approve, and checks what you remember of a section. It works with Ollama on your own computer or your key for OpenAI, Gemini or OpenRouter.
- **Image occlusion, equations, highlighted code and tables**, in your texts and on your cards.
- **A Browser** that filters your whole library, so you can study what it finds, spread out due dates or change many items at once.
- **Search** for any phrase in your texts and cards, a command palette, and shortcuts for reading, extracting and reviewing.
- **Yours**: your library is a database on your device that works offline. An account is only for syncing between devices.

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
