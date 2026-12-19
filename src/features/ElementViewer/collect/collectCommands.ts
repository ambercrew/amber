import { createCommand } from "lexical";

/** Asks the split holding the selection to add it to the collected pieces. */
export const COLLECT_SELECTION_COMMAND = createCommand<void>(
	"COLLECT_SELECTION_COMMAND",
);
