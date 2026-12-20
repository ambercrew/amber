import {
	SerializedLexicalNodeTree,
	serializedNodesToLexicalJson,
} from "../../../components/Editor/lexicalJsonConversion";
import { CollectedPiece } from "../../../types/elements/collectedPiece";

const PREVIEW_LENGTH = 120;

/** A piece's first stretch of text, on one line, for the list of collected pieces. */
export function piecePreview(text: string): string {
	const line = text.replace(/\s+/g, " ").trim();
	return line.length > PREVIEW_LENGTH
		? `${line.slice(0, PREVIEW_LENGTH)}…`
		: line;
}

function rootChildren(content: string): SerializedLexicalNodeTree[] {
	if (!content.trim()) return [];
	return (
		JSON.parse(content) as {
			root: { children: SerializedLexicalNodeTree[] };
		}
	).root.children;
}

/** One Lexical document holding every piece's blocks, in the pieces' order. */
export function combinePieceContents(pieces: CollectedPiece[]): string {
	return serializedNodesToLexicalJson(
		pieces.flatMap(piece => rootChildren(piece.content)),
	);
}
