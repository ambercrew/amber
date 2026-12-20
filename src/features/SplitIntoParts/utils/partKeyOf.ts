import { ReadingPosition } from "../../../types/elements/readingPosition";

/** Tells a part from the others, by where it starts. */
export function partKeyOf({ start }: { start: ReadingPosition }): string {
	return `${start.split}:${start.block}`;
}
