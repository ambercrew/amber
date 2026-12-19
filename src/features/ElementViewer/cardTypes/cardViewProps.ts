import { FloatingMenuItem } from "../../../components/Editor/plugins/FloatingMenuPlugin";
import { HighlightCreatedPayload } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { CollectHost } from "../collect/collectHost";

/**
 * A card's two editors, in `cardDocuments` order: the `seq` collected pieces are saved with, and the `key`
 * find in page and search know them by, whatever the card's type.
 */
export const CARD_EDITORS = {
	main: { seq: 0, key: "front" },
	other: { seq: 1, key: "back" },
} as const;
export type CardEditor = keyof typeof CARD_EDITORS;
export const CARD_SEQS = [CARD_EDITORS.main.seq, CARD_EDITORS.other.seq];

/** The keys of the editors shown, which find in page goes through. */
export function shownEditorKeys(showsOther: boolean): string[] {
	const { main, other } = CARD_EDITORS;
	return showsOther ? [main.key, other.key] : [main.key];
}

/** What every card type's renderer gets; it decides how its `content` is shown, edited and answered. */
export interface CardViewProps<TContent> {
	content: TContent;
	/** Saves the changed fields. */
	onChange: (change: Partial<Omit<TContent, "type">>) => Promise<void>;
	/** Whether the card is being asked, its answer not shown yet. */
	answerHidden: boolean;
	buttons: FloatingMenuItem[];
	collect: CollectHost;
	onHighlightCreated?: (payload: HighlightCreatedPayload) => void;
}
