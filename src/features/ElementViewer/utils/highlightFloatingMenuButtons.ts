import { createElement } from "react";
import {
	AiCardsIcon,
	ClozeIcon,
	ExtractElementIcon,
	OpenIcon,
	RemoveHighlightIcon,
} from "../../../config/icons";
import { FloatingMenuBarButton } from "../../../components/FloatingMenuBar/FloatingMenuBar";
import {
	AiContextButtonIcon,
	AiContextButtonLabel,
	CollectButtonIcon,
	CollectButtonLabel,
} from "../components/AddedButtonParts";
import {
	ADD_TO_AI_CONTEXT_SHORTCUT,
	COLLECT_SELECTION_SHORTCUT,
	CREATE_CLOZE_SHORTCUT,
	CREATE_EXTRACT_SHORTCUT,
	MAKE_AI_CARDS_SHORTCUT,
	OPEN_HIGHLIGHT_SHORTCUT,
	REMOVE_HIGHLIGHT_SHORTCUT,
} from "../../../config/shortcuts";

type ButtonMetadata = Pick<
	FloatingMenuBarButton,
	| "name"
	| "title"
	| "label"
	| "showLabel"
	| "color"
	| "Icon"
	| "shortcut"
	| "row"
>;

/**
 * How the highlight buttons look wherever a selection can act on one (`FloatingMenuPlugin`, the PDF
 * viewer); each supplies its own `isActive`/`isVisible`/`onClick`, as its selection API differs.
 * Row 1 holds what makes something from the selection, row 2 the rest, the same on every screen.
 */
export const EXTRACT_BUTTON: ButtonMetadata = {
	name: "extract",
	title: "Create Extract",
	label: "Extract",
	showLabel: true,
	Icon: ExtractElementIcon,
	shortcut: CREATE_EXTRACT_SHORTCUT,
};

/** Adds the selection to the pieces of one extract to be made, listed under the menu's buttons. */
export const COLLECT_BUTTON: ButtonMetadata = {
	name: "collect",
	title: "Collect pieces into one extract",
	label: createElement(CollectButtonLabel),
	showLabel: true,
	Icon: CollectButtonIcon,
	shortcut: COLLECT_SELECTION_SHORTCUT,
};

export const CLOZE_BUTTON: ButtonMetadata = {
	name: "cloze",
	title: "Create Cloze",
	label: "Cloze",
	showLabel: true,
	Icon: ClozeIcon,
	shortcut: CREATE_CLOZE_SHORTCUT,
};

/** What a cloze made in a learning asset holds, as it doesn't take the whole text. */
export const TEXT_CLOZE_TOOLTIP =
	"Create a cloze with this paragraph, or the extract it's in";
export const PDF_CLOZE_TOOLTIP =
	"Create a cloze with this sentence, or the extract it's in";

/** Attaches the selection to the AI chat once, keeping it so its menu stays open, as Collect does. */
export const ADD_AI_CONTEXT_BUTTON: ButtonMetadata = {
	name: "add-ai-context",
	title: "Add to AI Context",
	label: createElement(AiContextButtonLabel),
	row: 2,
	Icon: AiContextButtonIcon,
	shortcut: ADD_TO_AI_CONTEXT_SHORTCUT,
};

export const AI_CARDS_BUTTON: ButtonMetadata = {
	name: "ai-cards",
	title: "Make cards with AI",
	label: "AI cards",
	row: 2,
	Icon: AiCardsIcon,
	shortcut: MAKE_AI_CARDS_SHORTCUT,
};

/** Acts on the highlight (if any) under the current selection. */
/** Why Open and Remove are greyed out, as they only act on an extract or cloze under the selection. */
export const NO_HIGHLIGHT_REASON = "No extract or cloze under the selection";

export const OPEN_HIGHLIGHT_BUTTON: ButtonMetadata = {
	name: "open-highlight",
	title: "Open",
	label: "Open",
	row: 2,
	Icon: OpenIcon,
	shortcut: OPEN_HIGHLIGHT_SHORTCUT,
};

export const REMOVE_HIGHLIGHT_BUTTON: ButtonMetadata = {
	name: "remove-highlight",
	title: "Remove Highlight",
	label: "Remove",
	row: 2,
	color: "red",
	Icon: RemoveHighlightIcon,
	shortcut: REMOVE_HIGHLIGHT_SHORTCUT,
};
