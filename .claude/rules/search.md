---
paths:
    - "src-tauri/src/{search,saved_queries}/**"
    - "src-tauri/src/infrastructure/repositories/sqlite/*{search,quer}*"
    - "src/features/ElementsBrowser/**"
    - "src/features/Sidebar/components/GlobalSearch/**"
    - "src/components/{SearchResultsTable,ElementFilters,ElementSelect,QueryPicker,SavedQuerySelector}/**"
    - "src/stores/{elementsBrowser,search}/**"
    - "src/api/{search,savedQueries}/**"
    - "src/hooks/{useElementSearch,useFilterOptions,useSavedQueryList}.ts"
---

# Browser, queries and global search

The Browser and `QueryBuilderModal` share the results table, its toolbar, `useElementSearch` and `useFilterOptions`, so a change to one shows in both.

## Results table

- It can list every element, so `SearchResultRows` virtualizes it with spacer rows, keeping it a real table. The list rules in `.claude/rules/element-tree.md` apply.
- **Columns need fixed widths**, or they'd shift as rows mount.
- **Rows must be equally high**, narrow or wide, as their measured heights are shared: a cell keeps to one line, the rest in its `CellTooltip`. The first row mounted gives the estimate for the others, as a wrong one has every new row recompute the list.
- It has no border or row lines, only stripes, and a selected row is tinted. Clicking anywhere in a selectable row but its name, a link, toggles it; in the Browser, Escape clears the selection and mod+A selects every result.
- It scrolls in its own area under a sticky header, so its horizontal scrollbar stays in view. The page itself doesn't scroll, except in the Browser in a short window (`useTableFillsPage`).
- In a narrow panel (`narrow`), one column shows beside Name, picked in its header's menu, and a details button opens every value in a bottom sheet (`ResultDetailsDrawer`). The picked columns are kept for the wide table.
- When the filters or sort change along with the columns, the old columns stay until the new results arrive (`shownColumns`).

## Toolbar

- `SearchResultsPanel` puts it right above the table with the same parts in the same order on every screen: the query picker, the filters, Actions, Columns. It takes one line, or two where the toolbar itself is narrow, which also happens beside open sidebars.
- **Its height never changes**, so the table never jumps: the filter chips scroll sideways.
- The result count follows the title as its `SecondaryText` (`useHeaderSecondaryText` for a page).

## Searching and filters

- `search_elements` and `get_priority_info_batch` run on every search, so they send only tag names and ids. Study profiles are resolved only when shown or sorted by (`includeStudyProfile`), as that walks the whole tree.
- A blank filter is left out of the search and of a scope (`isBlankFilter`, `ElementFilter::is_blank`; keep them in step), so adding one neither empties the table nor searches again. A chip closed without a value is removed.
- The Content filter matches stored text as the global search does. Folders and PDFs have none, so "does not contain" leaves them out too.
- A new filter field or operator is skipped by older builds (`SavedQueryFilterRow::into_filter`), so a synced query matches more there.
- **Reviewed** (`reviewedDate`) matches any day an element was reviewed, from the review logs, and Last reviewed only the latest. It counts the same logs as the home page's heatmap, whose days open the Browser with it. The heatmap's upcoming days open it with Due and the Active status, as the forecast counts no suspended elements. Logs outlive a deleted element, with no id, so a day can list fewer elements than it had reviews.
- A finished element has no due date in a search (`DUE_EXPR`), as it's never due again.
- `ElementSelect` shows where each element is, as several can share a name, and sorts by `nameMatch` (only for pickers, never a column), so its limit doesn't cut an exact match.

## Columns and saved queries

- Columns are declared once in `searchResultColumns.ts`; a sortable one also needs a `SearchSortColumn` on both sides.
- A saved query keeps its columns in `synced_configurations` rather than its own table, as a migration would stop older devices syncing. The tables and the `SAVED_SEARCH_COLUMNS` key keep their old name, saved searches, for the same reason.
- The query builder opens again on the sort and columns its query was last used with (`useUsedQueryView`), per picker and device, until another query is picked or the saved query's own change. This only sets up the builder's table: the sort the global search follows is the scope's.
- A failed save, rename or delete shows its error under the picker or in the modal, which stays open.
- The Browser's search lives in the `elementsBrowser` slice, so leaving and returning keeps everything, scroll position included. Its filters, sort, columns and loaded query also survive a restart. `resetElementsBrowser` forgets them when the database changes.

## Actions on results

- `useBulkActions` runs both the Actions menu and a row's right-click menu, which acts on the selection only when the row is in it. The selection stays after an action, for the next one, except a deletion.
- **Study these results** scopes studying to the Browser's query, not to the selection.
- **Spread due dates** (`DueSpreadingService`) has a preview, and an Undo that leaves alone what was changed since. **Move to folder** (`move_many`) leaves what's inside another selected element there and refuses what holds the target.
- **Priorities are worked out in Rust.** `SetPriorityModal` sends only the picked `PriorityChange`; `plan_priorities.rs` plans it for the preview and again from the live queue on Apply. The single-element slider has `resolve_priority` do the same. Undo is offered only until the queue changes in another way.

## Global search

- The sidebar's Search tab finds a substring in every live element's stored plain text through `search_content`. PDFs have no stored text and aren't searched.
- There's no index on the text, as one can't find a substring inside a word: SQL prefilters with `LIKE`/`instr`, and `search/utils/text_matches.rs` matches exactly.
- **Keep `text_matches.rs` in step with `findMatches.ts`**: a match's `index` must be the one find in page gives it, as a click opens the element on that match (`openSearchAtMatch`).
- **A query scopes the search and orders it.** The text search runs first, then the default search filters and sorts only the elements it found (`SearchService::sort_in_scope`), as a Content filter would scan every text a second time. The match cap follows that order; without a sort, it's most recently modified first.
- The backend looks up a saved query's sort, by name when it has none, as the Browser shows it. An unsaved query's travels in its scope (`CustomScopeDto.sort`), left out when it's the default. Studying shares the picker but ignores the sort, so only the search passes `QueryPicker` a `defaultSort`.
- A newer search supersedes a running one (`LatestContentSearch`), which then returns `null`.
