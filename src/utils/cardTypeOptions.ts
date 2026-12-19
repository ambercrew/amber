import { CardType } from "../types/elements/cardType";

const CARD_TYPE_LABELS: Record<CardType, string> = {
	basic: "Basic",
	cloze: "Cloze",
	imageOcclusion: "Image occlusion",
};

/** How each type is asked and answered, shown where the type is picked. */
export const CARD_TYPE_DESCRIPTIONS: Record<CardType, string> = {
	basic: "A question on the front and its answer on the back, shown once you've tried to recall it.",
	cloze: "A text with parts hidden, written {{answer}} or {{answer::hint}}. You recall them in place, then show them.",
	imageOcclusion:
		"An image with parts masked, one card per mask. You recall the masked part, then uncover it.",
};

export const cardTypeOptions = Object.entries(CARD_TYPE_LABELS).map(
	([value, label]) => ({ value: value as CardType, label }),
);

/** What a card's two fields are called, by its type. */
export const CARD_FIELD_LABELS: Record<
	CardType,
	{ main: string; other: string }
> = {
	basic: { main: "Front", other: "Back" },
	cloze: { main: "Cloze", other: "Extra" },
	imageOcclusion: { main: "Image", other: "Extra" },
};

export function cardTypeLabel(type: CardType): string {
	return CARD_TYPE_LABELS[type];
}
