import { AnyElementDto } from "../../../api/elements/dto/anyElementDto";

/** What a new chat offers to ask about the open element, sent as it reads; only what the AI can do with it. */
export function promptStarters(element: AnyElementDto | null): string[] {
	if (!element) return [];
	switch (element.type) {
		case "learningAsset":
			// The AI can't read PDFs.
			return element.data.type === "pdf"
				? []
				: [
						"Explain what I'm reading",
						"Make cards from what I'm reading",
						"Summarize this learning asset",
					];
		case "extract":
			return ["Explain this extract", "Make cards from this extract"];
		case "card":
			// An image occlusion's image can't be read or rewritten.
			return element.data.content.type === "imageOcclusion"
				? []
				: ["Explain this card", "Improve this card"];
		case "folder":
			return [];
	}
}
