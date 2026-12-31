---
paths:
    - "src/features/Sidebar/**"
    - "src/components/{VirtualTree,TableOfContents,DeferredRow}/**"
    - "src/stores/elements/**"
    - "src/hooks/{useFastScroll,useFocusedRow,useRowShown,useVirtualListScroll,useTreeRevealRequest}.ts"
---

# Element tree and virtualized lists

## State

- `elements.tree` holds the whole tree without content. It's fetched at startup and after syncs, restores and bulk operations. Everything else patches it in place, so the sidebar never waits on a reload: `setElementName`, `moveTreeNode`, `removeTreeNode`, `addTreeNodes`.
- Reducers find nodes with `findTreePath` on the original state, as walking the Immer draft proxies every node it passes.
- Keep unchanged subtrees the same objects, as `dtosToTreeData` reuses their conversion.

## Expansion

The tree never expands on its own: opening, studying or creating an element elsewhere leaves it as it is, and the open element's collapsed parents are highlighted instead. It expands only when the user asks for it: its search box, creating from a node's menu (`onAfterCreate`), the `focus-tree` command, an import (down to the one element it opens, through `requestTreeReveal`) and splitting into parts (which reveals the first one). The last two don't take focus.

Its Collapse all closes every depth and forgets what was expanded, before a search too (`collapseAll`). It has no Expand all, which would open the whole collection.

## Virtualized lists

The sidebar (`VirtualElementTree`, which adds drag and drop) and the table of contents share `VirtualTree`. The study queue, trash and results table follow the same rules:

- Only rows near the scroll position are mounted, so never query the DOM for one that may be off screen. A row being renamed, dragged or focused stays mounted (`useFocusedRow`).
- Components using `useVirtualizer` need `"use no memo"`, as the React Compiler would cache its results.
- **Keep rows cheap to mount**, as scrolling mounts several per frame. A row's tooltip is a `HoverTooltip`, mounted once it opens, never an `AppTooltip`, and its actions menu mounts only while its button shows.
- While a list is scrolled by more than its height at every step (dragging the scrollbar), `useFastScroll` has mounting rows show only their name (`DeferredRow`). A row once shown in full stays so. The AI chat is the exception, as its messages have no name.
- Keep the estimated row height exact, or rows shift as they fill in. `getItemKey` runs per row on every remeasure, so keep it allocation-free.
- A list that measures its rows inside a `ScrollArea` sets `useAnimationFrameWithResizeObserver`. Otherwise the virtualizer resizes the list inside its `ResizeObserver` callback, which the `ScrollArea` watches too, and each row that misses its estimate logs a "ResizeObserver loop" error.
- jsdom has no layout, so tests get every row through the mock in `src/__test__/setup.ts`.
