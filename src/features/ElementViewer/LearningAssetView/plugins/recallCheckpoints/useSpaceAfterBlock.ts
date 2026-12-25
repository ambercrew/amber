import { RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LexicalEditor } from "lexical";
import { useTrackedBlock } from "../../../../../components/Editor/plugins/useTrackedBlock";

/** Where the room after a block goes, on top of what that property already holds (`base`). */
interface Room {
	element: HTMLElement;
	property: "padding-bottom" | "margin-bottom";
	base: number;
}

function paints(style: CSSStyleDeclaration): boolean {
	return (
		!["transparent", "rgba(0, 0, 0, 0)"].includes(style.backgroundColor) ||
		style.backgroundImage !== "none" ||
		parseFloat(style.borderBottomWidth) > 0
	);
}

/** The block's padding, unless its background or border would stretch over the room; then its margin, or,
 * for the root's last block, whose margin would collapse out of the measured split, the root's padding. */
function roomAfter(root: HTMLElement, block: HTMLElement): Room {
	const style = getComputedStyle(block);
	if (!paints(style))
		return {
			element: block,
			property: "padding-bottom",
			base: parseFloat(style.paddingBottom) || 0,
		};
	if (block.nextElementSibling)
		return {
			element: block,
			property: "margin-bottom",
			base: parseFloat(style.marginBottom) || 0,
		};
	return {
		element: root,
		property: "padding-bottom",
		base: parseFloat(getComputedStyle(root).paddingBottom) || 0,
	};
}

/** Leaves `space` px below block `blockIndex` and moves the box in `boxRef`, positioned in the editor's anchor,
 * to where it starts. Returns whether the box has been placed yet. */
export function useSpaceAfterBlock(
	editor: LexicalEditor,
	blockIndex: number,
	space: number,
	boxRef: RefObject<HTMLElement | null>,
): boolean {
	const [placed, setPlaced] = useState(false);
	// Followed by node key, so edits before the sections are found again keep the space under the same block.
	const getBlock = useTrackedBlock(editor, blockIndex);
	// Read by the long-lived listeners, so a card growing frame by frame doesn't set them up again.
	const spaceRef = useRef(space);
	const applyRef = useRef<(() => void) | null>(null);

	useEffect(() => {
		let room: Room | null = null;
		let roomBlock: HTMLElement | null = null;
		let roomLast = false;
		const apply = () => {
			const root = editor.getRootElement();
			const anchor = root?.parentElement;
			const block = anchor ? getBlock() : null;
			const last = !block?.nextElementSibling;
			if (block !== roomBlock || last !== roomLast) {
				room?.element.style.removeProperty(room.property);
				room = root && block ? roomAfter(root, block) : null;
				roomBlock = block;
				roomLast = last;
			}
			if (!room || !anchor) return;
			const space = spaceRef.current;
			// Set again on every update, as Lexical may have replaced the block's style.
			const value = space > 0 ? `${room.base + space}px` : "";
			if (room.element.style.getPropertyValue(room.property) !== value)
				room.element.style.setProperty(room.property, value);
			const padded = room.property === "padding-bottom";
			const top =
				room.element.getBoundingClientRect().bottom -
				(padded ? space : 0) -
				anchor.getBoundingClientRect().top;
			if (boxRef.current) boxRef.current.style.top = `${top}px`;
			setPlaced(true);
		};
		applyRef.current = apply;

		// Deferred a frame: a block just swapped in from a placeholder hasn't painted its real geometry yet.
		const raf = requestAnimationFrame(apply);
		// Only content changes can move or replace the block; caret moves can't.
		const unregister = editor.registerUpdateListener(
			({ dirtyElements, dirtyLeaves }) => {
				if (dirtyElements.size > 0 || dirtyLeaves.size > 0) apply();
			},
		);
		const root = editor.getRootElement();
		const observer =
			typeof ResizeObserver === "undefined"
				? null
				: // Before this layout paints, and without a render, as in `BlockLevelBox`.
					new ResizeObserver(apply);
		if (root) observer?.observe(root);
		return () => {
			cancelAnimationFrame(raf);
			unregister();
			observer?.disconnect();
			room?.element.style.removeProperty(room.property);
			applyRef.current = null;
		};
	}, [editor, getBlock, boxRef]);

	// Before the browser paints, so what the room is for never shows over the text.
	useLayoutEffect(() => {
		spaceRef.current = space;
		applyRef.current?.();
	}, [space]);

	return placed;
}
