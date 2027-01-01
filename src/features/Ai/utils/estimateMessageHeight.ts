import { DisplayMessage } from "./buildDisplayMessages";

const TOOL_LINE_HEIGHT = 30;
const APPROVAL_CARD_HEIGHT = 200;
/** A bubble's padding, its actions and the space below it. */
const BUBBLE_EXTRAS_HEIGHT = 60;
const SENT_PICTURES_HEIGHT = 90;
const TEXT_LINE_HEIGHT = 20;
const CHARACTERS_PER_LINE = 45;

/** A guess at how high a message is until it's mounted and measured, so the scrollbar barely moves then. */
export function estimateMessageHeight({
	content,
	approval,
	pictures,
}: DisplayMessage) {
	if (approval) return APPROVAL_CARD_HEIGHT;
	if (content.type !== "human" && content.type !== "assistant")
		return TOOL_LINE_HEIGHT;
	const lines = Math.ceil(content.value.length / CHARACTERS_PER_LINE);
	return (
		BUBBLE_EXTRAS_HEIGHT +
		lines * TEXT_LINE_HEIGHT +
		(pictures ? SENT_PICTURES_HEIGHT : 0)
	);
}
