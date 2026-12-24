import { LearningAssetSplitMetaDto } from "../../../../../types/elements/learningAssetSplitMetaDto";
import { ReadingPosition } from "../../../../../types/elements/readingPosition";

/** Where block `block`, counted from 0 through the whole learning asset, is; the last one when it's past the end. */
export function positionOfBlock(
	splits: LearningAssetSplitMetaDto[],
	block: number,
): ReadingPosition | null {
	let left = block;
	for (const { seq, blockCount } of splits) {
		if (left < blockCount) return { split: seq, block: left };
		left -= blockCount;
	}
	const last = splits.length > 0 ? splits[splits.length - 1] : null;
	return last
		? { split: last.seq, block: Math.max(0, last.blockCount - 1) }
		: null;
}
