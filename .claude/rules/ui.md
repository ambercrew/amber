---
paths:
    - "src/{components,features}/**/*.{tsx,css}"
    - "src/{commands,config}/**"
    - "src/theme.{ts,css}"
---

# UI

## How it should feel

- **Alike everywhere**: every element type, inside and outside a study session, desktop and phone. Differ only where the device or type forces it.
- **Nothing shifts, flashes or resizes** as something loads, opens, is selected or shows its answer. Keep a control in place and disable it, with the reason in its tooltip, rather than have it appear.
- **Switching elements goes straight from the old values to the new ones**, never through "—", an empty field or a section closing and opening again:
    - `loadCurrentElementAction` sets an element and its details in one tick, so a field takes what it shows from them (or a name from the tree, as `useElementName` does) and never fetches it once mounted. A "—" means there's no value, not that it's loading.
    - Nothing is cached: each switch loads afresh, and what arrives for an element no longer open is dropped (`requestedElement`). An action that awaits before writing to `currentElement` or its details checks that it's still the same element.
    - Whatever remounts per element reads its remembered state on its first render (`useLocalStorage` with `getInitialValueInEffect: false`), or it starts from the default and animates to what was saved.
    - A closed `Collapse` pauses its children's effects, so something in it can't open it: whatever holds the `Collapse` does (`InfoGroup`'s `focusTarget`).
- **Nothing overflows or gets squeezed.** A long name wraps, or ends in an ellipsis with the whole name in its tooltip, and never pushes a control out. Icons and buttons beside it keep their size (`flexShrink: 0`). Check it at phone width, and with both sidebars open.
- **Quiet and compact.** Leave out text, icons, borders, shadows, dividers and buttons that say nothing new, and don't show an optional field's box before it's used. Headers and toolbars take as little height as they can.
- **Feedback where the click was**: a button says "Added" for a moment, progress and errors show on the item they're about.
- **Readable in both themes.** Check contrast against WCAG in light and dark, on the surface it's really on (a popover, a selected row), and keep the two themes' colors alike. Values aren't dimmed; gray is for secondary text.
- **An empty panel or list in a sidebar says so** in one dimmed `sm` line at its top left, where its content would start, never centered, and not while it's still loading.
- **A sidebar list panel is titled with `PanelHeader`**, its actions beside the title. Where rows open, it has both Expand all and Collapse all (`expandAllActions`), not one button that switches between them. The element tree only has Collapse all. They're never disabled, even with nothing to open or close.
- **Aligned and even**: controls side by side are the same size, padding looks equal on all sides, icons are centered with their label. An icon stays legible when small and means one thing in the app.
- **Remember what the user set** (filters, columns, the last choice) when they leave and come back, in local storage.
- **Works from the keyboard**: sensible first focus, tab order as on screen, Escape to back out, a shortcut for what's done often. Don't focus a text field that isn't what the view is for, as that opens a phone's keyboard.
- **Motion is short and shared**: durations come from `src/config/motion.ts`, and a view replacing another (tabs, panels, forms) comes in with `useViewReveal`, both ways. Jumps and scrolling are instant.
- When a pattern is in doubt, look at what similar apps do (Anki, spreadsheets) and say so.

## Texts

- Say what it does for the user, in one short sentence, not how it works inside. An explanation goes in a tooltip rather than on the page.
- Use the app's own words, in code too: **learning asset** (not "reading" or "asset"), **finished** (not "done"), **read point**, **mark**, **saved query** (not "saved search"), **origin**, **piece** (Collect), **snippet** (AI).

## Components and styling

- Build with **Mantine** (`@mantine/core`, `@mantine/hooks`) and its style props (`p`, `px`, `h`, `w`, `gap`, `justify`, `align`). Use an inline `style` only when they can't express it, and never add a `.module.css` for layout or looks that Mantine covers.
- Size with Mantine's scales, never pixels: components' `size` and spacing tokens for padding, margins and gaps (a compact menu's tighter gaps are half of `xs`, `COMPACT_SPACING`). Don't add sizes to the theme. Only icons take a number (`size={16}`); a dimension with no token (a menu's width) is a named rem constant.
- **Colors** are Mantine's or the theme's (`src/theme.ts`). A default several places need goes in the theme; don't add a variable for one place.
- **Dates** are written by `formatDate`, `formatDateTime` and `formatTime`, never `toLocaleString` or a format of your own: they name the month, so a date can't be read two ways. The theme gives the date fields the same look. Days (today, start of day, days between) come from `utils/localDay.ts`, and what changes at midnight reloads with `useNewDay`.
- **Icons** come from `src/config/icons.ts`, which names each concept once (`ClozeIcon`, `DeleteIcon`…) so it looks the same everywhere. Add a concept there rather than importing a glyph from `@phosphor-icons/react` (lint enforces it; types like `Icon` may still come from the package).
- **Tooltips** are `AppTooltip` (`src/components/AppTooltip/`), never Mantine's `Tooltip` or a `title`. Pass `touch` to also open on tap, only where the meaning is otherwise unreachable on touch (info icons, study session buttons, icon-only toolbar buttons), not where the label is already visible.
- **Modals and drawers** are `AppModal` (`ConfirmModal` for a yes or no, `SectionedModal` for one with a side list) and `AppDrawer`, never Mantine's own: they keep clear of a phone's status and gesture bars, close on Android's back button, and let Escape close only the topmost. Another overlay takes the back button with `useBackButtonPress`, and anything else at a screen edge its padding from `src/utils/safeArea.ts`.
- **Whatever floats is `fixed`**, as the theme sets for `Popover` and so for menus, selects and hover cards: an absolute one past the screen's edge widens the page, and on a phone everything flickers sideways. Don't pass another `floatingStrategy`.
- **Name and title fields** are `AutosizeTextInput`, which grows to show a long one whole.
- **Tag fields** are `TagInput`, never Mantine's `TagsInput`: it completes from the tags in use and folds a new tag into one differing only by case.
- **Scrollbars** come in two sizes: Mantine's 12 px, which `theme.css` also gives the browser's own, and 4 px (`THIN_SCROLLBAR_SIZE`) in dropdowns and other small lists. The results table's is 10 px, its cells' padding, so it covers no text, and the thin one where the table is narrow.
- CSS Module classes are kebab-case and read by that same name, `styles["my-class-name"]`: Vite keeps names as written, so `styles.myClassName` is `undefined`.

## Shortcuts and commands

- Every shortcut string lives in `src/config/shortcuts.ts` (raw `useHotkeys` notation, e.g. `"mod+K"`); never inline one.
- Never show a shortcut on touch input, as there's no keyboard to press it with. Display one through `useShortcutDisplay()`, `useCommandShortcut(id)` or `AppTooltip`'s `shortcut` prop, which handle that, never through `formatShortcut` or appended to a label by hand.
- `src/commands/commands.ts` is the one registry behind the palette (`mod+K`), global shortcuts and in-app buttons. Declare a command there once, following the existing entries, and trigger it with `useRunCommand()` rather than dispatching its action.
- An action of the open learning asset view (read point, marks, `capture-area`) is a command that dispatches a reading command (`runReadingCommand`), handled where its state lives with `useReadingCommand`, and `enabled` only for the views that handle it.
- `CommandPalette` is mounted once, in `App.tsx`. To open it elsewhere, call `spotlight.open()`; don't mount a second `<Spotlight>`.

## Where an action goes

- **Quick settings** (`QuickSettings.tsx`, the header's ⋯ card) holds only what a user changes or does often while reading. Set-once preferences belong in Settings.
- **A tool that switches a view into a mode** (the PDF view's capture area) goes in that view's toolbar on every device, showing that it's on and how to leave it ("Cancel capture"), with a command and a shortcut.
- **A right-click menu** holds only actions on the clicked spot (the read point, marks).
- **A menu on a selection or a captured area** is a `FloatingMenuBar` (below).

## Quick settings

- With a learning asset open, the read point's source and each mark slot show below the display rows, so those never move, through the right-click menu's `MarkSplitButton`, so both stay alike.
- Every row is a `SettingRow` (an icon at Mantine's `lg` font size, level with its label, and an optional dimmed description), with related buttons joined in an `ActionIcon.Group` and every control as tall as an `input-xs` field (`SIZES`).
- Hide a row that can never apply on the device (zoom on mobile, line width on a small screen). Disable one that doesn't apply right now, with its reason in its label's tooltip rather than on the card.

## Selection menus (`FloatingMenuBar`)

- Use `layout="rows"`, the shared metadata in `features/ElementViewer/utils/highlightFloatingMenuButtons.ts` and `floatingMenuPop`/`centeredFloatingMenuPop`, never plain `Button`s, so every such menu looks alike and binds the same shortcuts.
- It's the same on every screen (327 px, fitting a phone): row 1 what makes something from the selection (Extract, Collect, Cloze), labelled beside the icon; row 2 the rest (AI, Open, Remove), labelled below; then its `section`s. An empty row isn't shown.
- A button whose result needs explaining (Cloze on a learning asset) says so in its `tooltip`, its `title` staying its name.
- **A button never moves.** One that doesn't apply to this selection right now stays in place greyed out, its reason as its tooltip (`isEnabled`, `disabledReason`). Hide one (`isVisible`) only when it never applies to that kind of selection: a captured PDF area has no Cloze (text only) or AI buttons (no image support yet).
- It opens where the selection ended, or above it on touch, clear of the handles: at once after a drag, after a pause for the keyboard or a double click (`useSelectionGesture`), its shortcuts working meanwhile. After a triple click it's level with the pointer below the paragraph, or beside the clicked line when the paragraph's end is out of view.
- It never leaves the view. `useFloatingMenuPosition` flips it by its height with the pieces listed (`menuSide.ts`), so it doesn't change sides as they're added; above its selection the sections come before the rows, so the buttons stay put. Its height is capped at what's left there (`--floating-menu-available-height`, at least `MIN_MENU_HEIGHT`) and only its sections shrink. The PDF menus, placed by embedpdf, take `UNPLACED_MENU_STYLE`.

## Title bar and header

- On desktop, `TitleBar` replaces the system's title bar and holds the header, so it never hides; on a phone the header is on its own and slides away on scroll. What reacts to the header hiding therefore only matters on a phone, or for the trashed element banner.
- **`SAFE_AREA_TOP` is what always covers the top**: the title bar on desktop, the status bar on a phone. Keep anything at the top edge clear of it with `src/utils/safeArea.ts`, never with a fixed height.
- The bar's ends continue the open sidebars up to the window's top and hold their toggles, which never move: the left one in the corner (beside macOS's window buttons), the right one beside the window buttons. The page's header sits between them. They follow the sidebars through Mantine's `--app-shell-*-offset` and transition variables, never by measuring. `ASIDE_MIN` leaves room for what the right end holds, and for the AI chat's input. As the toggles stay in reach over a sidebar that covers the page, only a phone's sidebars have a close button; a toggle whose sidebar covers the page is highlighted and says that it closes it.
- **Up to Mantine's `md` width, only one sidebar is open at a time** (`useAppPanels`), or the page between them would be narrower than a phone. Opening one closes the other. Mantine applies a sidebar's `max` only while it's dragged, so the hook also caps the width it opens at.
- Its icons are dimmed gray and the sidebars' other tabs the text's color, as dimmed is too faint on their track, so amber marks only what's on: the selected tab, or a running study session. The sidebars' own icon buttons are the same gray (`color="gray" c="dimmed"`), as a `subtle` one is amber by default.
- **Size the header's controls with `headerSizes`**: compact in the title bar, larger on a phone, where they're tapped.
- Anything in the bar that isn't a button or a label moves the window. It sits above modals, so the window can be moved and closed while one is open; it's darkened like the page meanwhile (`TitleBarOverlay`), and `theme.css` turns off the rest of its controls (`PageControls`).
- Every screen needs a `TitleBar`, error and loading ones too, or the window can't be moved or closed there.

## Toolbars and modals

- Separate toolbar groups with a vertical `Divider` and keep the controls one size (the PDF toolbar's `ActionIcon size="lg"` with 18 px icons).
- A modal closes once its action succeeded, and opens empty the next time (a `key` from its parent) rather than with what was typed last.
- End a modal that's `fullScreenOnSmallScreen` with `ModalActions`, which on a small screen makes its buttons full width and pins them to the bottom. The elements around it need `flex={1}` to reach the body's height.
- Ask before deleting (`ConfirmModal`), or offer Undo when it can be undone.
