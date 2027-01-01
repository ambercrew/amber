import { ElementId } from "../../../types/elements/elementId";
import { ViewedBlocks } from "../../../types/elements/viewedBlocks";

export default interface StreamAiRequestDto {
	prompt: string;
	chatId: string | null;
	elementId: ElementId | null;
	contextSnippets: string[];
	/** Asset ids from `attachAiPicture`. */
	pictures: string[];
	/** What's on screen of the element, when it's an open learning asset. */
	viewedBlocks?: ViewedBlocks;
}
