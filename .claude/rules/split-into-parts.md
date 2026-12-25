---
paths:
    - "src/features/SplitIntoParts/**"
    - "src-tauri/src/elements/utils/{build_parts,part_starts,chunk_blocks}.rs"
    - "src-tauri/src/elements/services/**/*learning_asset_parts*"
---

# Splitting into parts

`split-into-parts` cuts a text learning asset into **parts**, each a learning asset under it named "Original – Heading". A part isn't a _split_, which is only how one asset's content is stored.

- `LearningAssetPartsService` decides everything. `preview` finds where the text can be cut and groups it by the settings and the parts joined by hand; `split` gets the same input and groups again. The modal never works out a range or a title itself.
- Parts are copies without the original's highlights and image occlusions (`copy_of_ranges`), as removing a highlight trashes the element made from it.
- The original stays whole, as its highlights, marks and recall history belong to its text, and is marked finished.
- `chunk_blocks.rs` cuts a part into splits as the import's `splitContent.ts` does; keep them in step.
