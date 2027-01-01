---
name: store-listing
description: Writes and updates what the app stores ask for when Amber is published - names, descriptions, keywords, release notes, review notes, privacy and AI declarations - and takes the screenshots, icons and banners at each store's sizes. Use this skill whenever a task mentions Google Play, Play Console, the App Store, App Store Connect, the Mac App Store, the Microsoft Store, Partner Center, the Snap Store or Flathub, a store listing or submission, a rejected review, or a feature graphic, even for one field or one picture, and when a feature changes what the listings say or show.
---

# Store listings

| What                                        | Where                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------- |
| Texts and form answers, a heading a field   | `docs/store/<store>.md`, to copy into the store's form                        |
| Screenshots, icons and banners              | `build/store/`, not in Git: make them again when needed                       |
| The Snap Store's title, summary, text       | `snapcraft.yaml`, which the store reads                                       |
| Flathub's                                   | `dev.amberapp.amber.metainfo.xml`                                             |
| Limits on lengths, sizes and counts         | `scripts/check.mjs`, the only place they're written down                      |
| What each store forbids and asks of the app | `references/stores.md`: read the store's section before writing or submitting |

```bash
S=.claude/skills/store-listing/scripts
node $S/screenshots.mjs                            # All, in about two minutes
node $S/screenshots.mjs raw/android-phone review   # One set, or one of its scenes
node $S/slides.mjs                                 # Google Play's and the App Store's pictures, from the raw ones
node $S/graphics.mjs                               # Icons and the Snap Store's banner
node $S/check.mjs                                  # Texts and pictures against the limits, and what's still TODO
```

## Order of work

1. Read the store's section in `references/stores.md`, and `docs/store/<store>.md` if it's there.
2. Check on the store's own help page that the limits you rely on still hold, as they change. Correct `check.mjs` when one has.
3. Write the texts, then take the pictures and **look at every one**.
4. Run `check.mjs`.
5. Tell the user what's left: each `TODO`, each requirement the app doesn't meet yet, and each declaration to confirm.

**Never submit, upload or sign in to a store.** The user does that, as declarations are legal statements in their name. Leave a `TODO` for what only they know (a contact email, a demo account) instead of inventing it, and never write a password into these files, which are public.

## Texts

Load the `copywriting` skill for the wording, and run its self-check (`references/ai-tells.md`) before showing a text. "Writing the texts" in the `amber-website` skill applies: check each claim in the code, and say what the reader gets first. Also:

- **Write for the store's platform.** Sync with Anki is desktop only, so it's left out of Google Play and the App Store. Apple rejects texts that name another mobile platform.
- **AI isn't labelled "optional"**: the user finds that unneeded. Say that it takes a short setup, so nobody installs Amber expecting it to work at once. Show its range, not only search: it explains, answers from what's saved, drafts cards and checks recall (`AiCapabilitiesModal` and the `amber-ai` skill say what it can't do, such as read a PDF in the library). Say plainly that it's generative AI and where the text goes, as the stores require.
- **Sell what the reader can do, not the parts.** Each section opens with a result ("Read many things at once") and names the feature after it; a bare feature list undersells the app, as the user pointed out. The queue and the AI tutor set Amber apart, so they get the most room.
- **The first two lines count most**, as stores fold the rest away.
- The descriptions share most of their text on purpose. Change them together, and with the README when the story changes.
- **Say that everything is read in one quiet place**, and that the tutor can use an AI plan the reader already pays for. Name only plans that store's build can use: Claude Code and Antigravity don't work on phones, or in the Snap Store, Flathub and Mac App Store builds. Choosing a font is desktop only.
- Leave out rankings, praise, prices and "free" from names, short descriptions and pictures: Google and Apple reject them.
- Declarations about data come from `docs/LEGAL.md`. When the two disagree with the code, stop and tell the user.
- Release notes follow "Release notes" in the `amber-website` skill, cut to the store's limit.

## Pictures

- They're the app's real frontend on the website's demo library, through `openMock` in the `run-amber` skill. The scenes are in `screenshots.mjs`, and the headlines in `slides.mjs`, in the order the stores show them.
- **A set tells one story, and the first three pictures carry it**, as few people scroll further: what Amber is for, the AI tutor explaining it, then save, make cards, review and see progress, with search and import last. The passage saved in `extract` is the one made into a card in `cards` (`PASSAGE`), so change the two together.
- **A headline says what the reader gains**, in words a newcomer knows: "Save the best parts", not "Extract". Prefer a scene full of content, as a mostly white screen looks unfinished.
- **Phones and tablets get slides**: a short headline over a device with the app on it, the first device across two pictures. The user chose this look. A headline is two or three words in amber and a few more in ink, true of the app, and never a call to action or a ranking. Keep the text under a fifth of the picture, as Google asks.
- Google also advises against pictures of devices, and may promote a listing less for them. That's advice, not a rule, and the user has been told.
- **Desktop pictures are the bare window**, as the Microsoft Store and Flathub want no captions or slogans.
- An iPhone or iPad is never drawn as an Android device, or the other way round: Apple rejects that.
- A new store or size is an entry in `sets` (in `slides.mjs` for phones and tablets) and one in `IMAGES` in `check.mjs`. `width` × `scale` must come out at exactly the store's pixels. Pick a `width` that a real device of that kind has, or the layout is one nobody sees.
- A scene that fails is listed at the end, usually as a label or shortcut has changed. One that succeeds can still be wrong: look for a menu over what it's about, a scrollbar, or an empty page.
- The window buttons on macOS are drawn by the script, as the system draws them in the real app.
- For what the mock can't show, use the real app (`run-amber`), never the user's own library.
