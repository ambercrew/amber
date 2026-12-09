import {
	ArrowSquareOutIcon,
	CardsIcon,
	EraserIcon,
	ScissorsIcon,
	PlusIcon,
} from "@phosphor-icons/react";
import { AiCardsIcon, AiIcon } from "../../../config/icons";
import { FloatingMenuBarButton } from "../../../components/FloatingMenuBar/FloatingMenuBar";
import {
	ADD_TO_AI_CONTEXT_SHORTCUT,
	CREATE_CLOZE_SHORTCUT,
	CREATE_EXTRACT_SHORTCUT,
	MAKE_AI_CARDS_SHORTCUT,
	OPEN_HIGHLIGHT_SHORTCUT,
	REMOVE_HIGHLIGHT_SHORTCUT,
} from "../../../config/shortcuts";

type ButtonMetadata = Pick<
	FloatingMenuBarButton,
	"name" | "title" | "label" | "showLabel" | "color" | "Icon" | "shortcut"
>;

/**
 * How the highlight buttons look wherever a selection can act on one (`FloatingMenuPlugin`, the PDF
 * viewer); each supplies its own `isActive`/`isVisible`/`onClick`, as its selection API differs.
 */
export const EXTRACT_BUTTON: ButtonMetadata = {
	name: "extract",
	title: "Create Extract",
	label: "Extract",
	showLabel: true,
	Icon: ScissorsIcon,
	shortcut: CREATE_EXTRACT_SHORTCUT,
};

export const ADD_TO_EXTRACT_BUTTON: ButtonMetadata = {
	name: "add-to-extract",
	title: "Add to extract",
	Icon: PlusIcon,
};

export const CLOZE_BUTTON: ButtonMetadata = {
	name: "cloze",
	title: "Create Cloze",
	label: "Cloze",
	showLabel: true,
	Icon: CardsIcon,
	shortcut: CREATE_CLOZE_SHORTCUT,
};

export const ADD_AI_CONTEXT_BUTTON: ButtonMetadata = {
	name: "add-ai-context",
	title: "Add to AI Context",
	Icon: AiIcon,
	shortcut: ADD_TO_AI_CONTEXT_SHORTCUT,
};

export const AI_CARDS_BUTTON: ButtonMetadata = {
	name: "ai-cards",
	title: "Make Cards with AI",
	Icon: AiCardsIcon,
	shortcut: MAKE_AI_CARDS_SHORTCUT,
};

/** Acts on the highlight (if any) under the current selection. */
export const OPEN_HIGHLIGHT_BUTTON: ButtonMetadata = {
	name: "open-highlight",
	title: "Open",
	Icon: ArrowSquareOutIcon,
	shortcut: OPEN_HIGHLIGHT_SHORTCUT,
};

export const REMOVE_HIGHLIGHT_BUTTON: ButtonMetadata = {
	name: "remove-highlight",
	title: "Remove Highlight",
	color: "red",
	Icon: EraserIcon,
	shortcut: REMOVE_HIGHLIGHT_SHORTCUT,
};
