---
name: amber-website
description: >
    How to update Amber's website (amberapp.dev, the separate `amber-website` repository), what must stay in step with
    it here (the README, store metadata, screenshots and privacy policy), and how to write release notes. Use this skill
    whenever a task touches the website, landing page, download button, marketing text, screenshots, the README,
    `docs/LEGAL.md`, `snapcraft.yaml` or `dev.amberapp.amber.metainfo.xml`, when the user asks for a release log or
    release notes, and also when a change here renames a release file, adds or removes a platform, store, import format
    or AI provider, sends data somewhere new, or ships a feature users would choose Amber for, even if nobody mentions
    the site.
---

# Amber's website and release notes

The site is its own repository, `ambercrew/amber-website`, usually checked out beside this one as
`../amber-website` (from a worktree, `~/projects/amber-website`). Ask where it is if it isn't there.
Read its `CLAUDE.md` first: it covers the site's structure, conventions and commands. This skill
covers what connects the two repositories.

**Pushing the site's `main` publishes it to amberapp.dev**, so commit and push there only when the
user asks for it.

## What a change here means for the site

| Change in this repository                         | Update                                                                                        |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| A normal release                                  | Nothing: the site finds the latest release by itself. Bump `<release>` in the metainfo file   |
| A release file is renamed, added or dropped       | `assetPatterns` in the site's `src/release.ts`, `platforms` in `src/platforms.ts`, the README |
| Amber gets into a store                           | Turn its button in the site's `ComingStores.tsx` into a link; the README's Download section   |
| A new platform, import format, AI provider        | The site's texts, `index.html`'s `operatingSystem` for a platform, the README                 |
| A major feature, or one the site shows is changed | The site's `Steps.tsx` (the five steps), or a tile in `More.tsx`; the README; screenshots     |
| The look of a screen that's in a screenshot       | Retake the screenshots (below)                                                                |
| Data is sent somewhere new, or kept differently   | The privacy policy, in both places (below)                                                    |

The site matches release files by how their names end, so renaming one in `publish.yml` makes that
download vanish from the site with no error anywhere. The release tagged `latest` holds only the
updater's `latest.json`; the site skips it.

## Writing the texts

The `copywriting` skill helps with the wording; these rules win over it.

- **Check every claim in the code first**: that the feature exists, on which platforms it works (Anki sync is
  desktop only, and there's no iOS app) and whether it's on by default (recall checkpoints are).
- Say what the reader gets, in plain words, before naming the feature. Explain a term such as "cloze"
  or "FSRS" where it first appears.
- Present AI as a tutor that adds to Amber, never as the only way to do something, and without labelling it "optional" everywhere. Say which providers it works with.
- Follow what the user does: Import, Read, Extract, Make cards, Review. A new feature belongs to one of
  these steps or in the features grid, not in a section of its own. Keep the page short: when something
  goes in, look for what can come out.
- Only quote real users, and never invent numbers.
- The README tells the same story in the same order, shorter, so change them together.

## Release notes

For each release the user posts a short text for people who use Amber, on Discord too. It's separate from the changelog that git-cliff puts on the GitHub release.

- **Write what the reader can do now**, not what changed in the code. Leave out refactoring, and fixes for what was never released.
- **Keep it short and easy to scan**: a sentence on what the release is about, then what matters most first, related changes grouped, one or two short sentences each with space between. It has to fit a Discord message (2,000 characters).
- Start from the user's own list when there is one, correct its grammar, and add what it misses from the commits since the last tag.
- Suggest which screenshots to add.

## Screenshots

They're taken from this repository's real frontend, with the backend mocked, so no real library shows:

```bash
cd ../amber-website
AMBER_DIR=/path/to/this/checkout npm run screenshots            # all, light and dark
AMBER_DIR=/path/to/this/checkout npm run screenshots -- cards   # one
```

- The demo library and the mocked commands are in its `scripts/screenshots/mock.js`, and the scenes in
  `capture.js`. It prints any command the mock doesn't answer: a new command the app calls on start or
  in a scene needs an entry in `H`, shaped like its DTO in `src/api/`.
- Look at every picture before keeping it. A changed label or shortcut breaks a scene, and a scene that
  fails halfway can still leave a wrong picture.
- The mock's clock runs from the last November 12, so Home's year of activity is nearly full.
- Demo content must be our own writing, with no real person's data.
- The `close-*` scenes are close-ups for the site, as a whole window shrinks until it can't be read, and the `phone-*` ones replace them on a phone.
- The sentence selected in `extract` is the one on the card in `cards` and `close-review`, so change them together. `extract`, `cards` and `review` are whole windows, used only here, by the README and the stores.

Then copy the ones used here, and remake the PNGs the store metadata needs:

```bash
for n in main extract cards review; do
  cp ../amber-website/src/assets/screenshots/$n{,-dark}.webp docs/screenshots/
done
for n in main cards review; do magick docs/screenshots/$n.webp -strip -colors 256 docs/screenshots/$n.png; done
```

The metainfo file links to these PNGs on `main` by URL, so don't rename or remove them.

## Privacy policy

The same policy is in `docs/LEGAL.md`, which the sign-up screen links to (`TERMS_AND_PRIVACY_URL`), and
on the site at `/privacy/` (`src/components/Privacy.tsx`), which the stores link to. Change both in one
go, with the date. Update it when the app or `amber-backend` starts sending data to another service,
stores something new, or changes how long it's kept. It's a legal text: base it on what the code does,
don't add promises, and ask the user to confirm it before it's published.

## Store metadata

`snapcraft.yaml` and `dev.amberapp.amber.metainfo.xml` tell the README's story in short (Flathub wants a summary of 35 characters at most) and repeat the license
(MIT, as in `LICENSE`). The other stores' texts and pictures are in the `store-listing` skill. Check the second with `appstreamcli validate --no-net dev.amberapp.amber.metainfo.xml`.
