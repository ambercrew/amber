# The recall card, gutter and look

## The card

- **Room:** the card is absolutely positioned in the editor's anchor, in room `useSpaceAfterBlock`
  leaves after the section's last block. The room is the slot's border box, which takes in the card's
  `my="xl"` margins, so a removed card leaves none. It's added to what the block already has:
    - in the block's `padding-bottom`;
    - in its `margin-bottom` when its background or border would stretch over the card;
    - in the root's `padding-bottom` for a split's last block, whose margin would collapse out of the
      measured split.

    The card stays hidden until its height is measured, and the room is made before the frame it shows in
    paints (`useLayoutEffect`), or it would cover the text after its section for a moment on opening.
    A new height is rendered at the start of the next frame (`useBoxHeight`), never inside a
    `ResizeObserver`.

    The block is followed by node key (`useTrackedBlock`), so edits before the sections are fetched
    again keep it under the same block. Styles are set on Lexical's elements and set again on content
    updates and resizes, as Lexical may replace an element. Never insert DOM into the root.

- **Typography:** the anchor is inside Mantine's `Typography`, which spaces every `<p>` and `<h3>` as
  prose, so `RecallCheckpointCard.module.css` resets that inside the card.
- **Blur:** while the reader writes, every mounted split's root is blurred (`blurText` →
  `textBlurred`, applied by `useBlurredText`). That's only while writing, never on reopening. What's
  painted over the text, like the collected pieces' boxes (`CollectOverlay`) and find in page's matches (`SearchOverlay`), isn't in the root, so it
  blurs itself with `textBlurStyle`.
    - Writing ends on Esc, or on a click outside the card (`useClickOutside` on `mousedown`/`click`, as
      a `touchstart` also starts a scroll). It doesn't end on blur, which the card's own buttons cause.
    - "Try again" focuses the box a frame later, as the accordion panel shows only then.
    - `SUBMIT_RECALL_SHORTCUT` (mod+Enter) in the box runs the forward button: AI feedback, or "I'm done"
      with AI off; it does nothing on a draft under three words. Plain Enter stays a new line.
- **Scrolling:** the card scrolls itself into view (`revealRange` through `navigate`) only:
    - when writing starts, and again as an on-screen keyboard opens;
    - when the reader opens a step;
    - when feedback for the viewed try arrives while the card is on screen.

    It never scrolls on mount, or when the reader picks a try that already has feedback.

- **Removing:** a removed checkpoint renders nothing. `showRecallRemovedNotification` undoes it to
  the status it had.

## Feedback and the gutter

- **When it's sent:** feedback is offered whenever AI is on and sent only when the reader asks, so it
  has no switch of its own.
- **What it's sent:** the try, and each earlier non-empty try with its feedback, so a retry is judged
  consistently. A draft under three words (`isRecallWritten`) can't be finished or sent, so a stray
  key never costs an AI call: its buttons, shown even on an empty draft, are `data-disabled` (not `disabled`), so their tooltip
  still says why.
- **Locating quotes:** the backend locates each quote in the section and drops points whose quote
  isn't there. Positions are hints: blocks move once the text is edited. So both "Select in text" and
  the gutter find the block again with `quoteBlock(root, quote, from)`, where `from` is
  `quoteSearchStart`'s section start, never the saved `position`.
- **Selecting:** selecting a quote focuses the root so Lexical takes the selection and its floating
  menu offers Extract and Cloze.
- **Gutter markers:** each shown checkpoint's viewed try (the one its picker shows, the latest by
  default) marks its missed and wrong points beside the block their quote is in, one per block
  (covered points need nothing done), whether or not its feedback step is expanded, as the reader
  needs them while reading the text. A new try clears them until it has feedback of its own; skipping
  or removing the checkpoint hides them.
    - No markers show while the text is blurred, as they'd give answers away, or with AI off.
    - A point whose quote was edited away gets none.
    - `recallGutterPlacement` puts the marker beside the read point's and marks' markers without
      covering them, from the marks gutter's `gutterLayout`; keep the two in step.
    - The marker's menu uses `returnFocus={false}`, or closing it would take focus from the editor and
      hide the floating menu.

## Look and accessibility

- **Icons:** every recall icon is `RecallIcon` or a tone glyph (`RecalledIcon`, `PartlyRecalledIcon`,
  `MissedIcon`), all from `config/icons.ts`, in a light,
  circular `ThemeIcon` with `toneIconTint` or `RECALL_ICON_TINT` (Mantine's light background barely shows on the card).
  Glyphs are `THEME_ICON_GLYPH_SIZE` of their icon. Use Mantine sizes and relative units, not pixels.
- **Gutter marker:** the card's lightbulb icon (simple enough to read at gutter size), one look for every point, as its menu labels each one. The menu (`shadow="md"`, like the app's other menus) shows each point's tone icon by its first line, as the card's rows do.
  The compact tab is one color (`RECALL_COMPACT_MARKER_COLOR`), so color never tells missed from
  wrong on its own.
- **Recall's color:** the primary, amber (`RECALL_COLOR`), but only ever as a tint
  (`RECALL_ICON_TINT`, amber-6 at 35%, stronger than the tones' so the circle shows), never filled
  amber, the read point's look.
- **Tones:** blue for covered, orange for missed, red for wrong, from `RECALL_TONE_STYLES`.
    - Solid marks (the quote bar, the compact tab) use an `accent`, one shade that clears 3:1 on the
      card in both schemes.
    - Colored text uses the theme's `--mantine-color-<color>-text`, set per scheme in `theme.ts`, as no
      shade clears 4.5:1 in both.
- **The text:** it's never tinted.
