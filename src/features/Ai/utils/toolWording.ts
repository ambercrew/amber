/** How the chat says what a tool call does, wherever it's mentioned. */
export interface ToolWording {
	/** What the user is asked to allow, e.g. "create a card". */
	action: string;
	/** While it runs, and for a call that never did, e.g. "Creating a card". */
	running: string;
	/** Once it ran, e.g. "Created a card". */
	done: string;
}

const REWRITE_CARD: ToolWording = {
	action: "rewrite the card",
	running: "Rewriting the card",
	done: "Rewrote the card",
};

const TOOL_WORDINGS: Partial<Record<string, ToolWording>> = {
	search_documents: {
		action: "search the uploaded files",
		running: "Searching the uploaded files",
		done: "Searched the uploaded files",
	},
	search_open_element: {
		action: "search what's open",
		running: "Searching what's open",
		done: "Searched what's open",
	},
	search_library: {
		action: "search your library",
		running: "Searching your library",
		done: "Searched your library",
	},
	read_element: {
		action: "read an element",
		running: "Reading an element",
		done: "Read an element",
	},
	create_card: {
		action: "create a card",
		running: "Creating a card",
		done: "Created a card",
	},
	create_cloze_card: {
		action: "create a cloze card",
		running: "Creating a cloze card",
		done: "Created a cloze card",
	},
	update_card: REWRITE_CARD,
	update_cloze_card: REWRITE_CARD,
	clear_leech: {
		action: "clear the leech",
		running: "Clearing the leech",
		done: "Cleared the leech",
	},
	finish_extract: {
		action: "finish the extract",
		running: "Finishing the extract",
		done: "Finished the extract",
	},
};

/** A tool without a wording of its own, such as one a newer version saved, is called by its name. */
export function toolWording(toolName: string | undefined): ToolWording {
	const wording = toolName && TOOL_WORDINGS[toolName];
	if (wording) return wording;
	const name = toolName?.replace(/_/g, " ") ?? "a tool";
	return {
		action: `run ${name}`,
		running: `Running ${name}`,
		done: `Ran ${name}`,
	};
}

export function capitalize(text: string) {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function uncapitalize(text: string) {
	return text.charAt(0).toLowerCase() + text.slice(1);
}
