import { ReadingPosition } from "./readingPosition";

/** The first and last block of a learning asset on screen. */
export interface ViewedBlocks {
	first: ReadingPosition;
	last: ReadingPosition;
}
