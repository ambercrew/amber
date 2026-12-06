import { useEffect, useLayoutEffect, useState } from "react";
import { Box, Menu, Text, ThemeIcon, UnstyledButton } from "@mantine/core";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { RecallIcon } from "../../../../../config/icons";
import { useBlockTop } from "../../../../../components/Editor/plugins/useBlockTop";
import {
	COMPACT_MARKER_HEIGHT_IN_PX,
	COMPACT_MARKER_WIDTH_IN_PX,
	GUTTER_MARKER_SIZE_IN_PX,
} from "../../../marks/gutterLayout";
import { useMarksContext } from "../../../marks/marksContext";
import { useGutterWidth } from "../../../marks/useGutterWidth";
import { useDisplayedReadPoint } from "../../../readPoint/readPointContext";
import { RecallGutterPoint } from "./recallCheckpointsContext";
import { recallGutterPlacement } from "./recallGutterPlacement";
import {
	RECALL_TONE_STYLES,
	RECALL_COLOR,
	RECALL_ICON_TINT,
	RECALL_COMPACT_MARKER_COLOR,
	THEME_ICON_GLYPH_SIZE,
	toneIconTint,
} from "./recallToneStyles";
import { pointLabel, pointTone } from "./recallTones";
import { quoteBlock, selectQuote } from "./quoteRange";

const MENU_STYLES = { item: { alignItems: "flex-start" } } as const;
/** One line of the items' `sm` text, so a glyph centers on it. */
const FIRST_LINE_HEIGHT = "calc(var(--mantine-line-height-sm) * 1em)";

/** How long typing pauses before the markers find their quotes again. */
const QUOTE_SEARCH_DELAY_MS = 150;

interface BlockMarkerProps {
	block: number;
	points: RecallGutterPoint[];
	/** Read point and mark markers already beside this block. */
	others: number;
	gutterWidth: number;
}

/** One block's missed and wrong points: a marker that opens a menu of them, each selecting its quote in the text. */
function BlockMarker({ block, points, others, gutterWidth }: BlockMarkerProps) {
	const [editor] = useLexicalComposerContext();
	const top = useBlockTop(block);
	if (top === null) return null;

	const {
		top: offset,
		marginRight,
		compact,
	} = recallGutterPlacement(others, gutterWidth);
	const label = points
		.map(point => `${pointLabel(point.kind)}: ${point.point}`)
		.join("\n");

	function select(point: RecallGutterPoint) {
		const root = editor.getRootElement();
		const element = root?.children[block];
		if (root && element) selectQuote(root, element, point.quote);
	}

	return (
		<Box
			pos="absolute"
			top={top + offset}
			right="100%"
			mr={marginRight}
			style={{ zIndex: 1 }}>
			{/* Mantine returns focus to the marker on close, which would take it from the editor and hide its floating menu. */}
			<Menu
				position="left-start"
				shadow="md"
				withinPortal
				returnFocus={false}
				// Wrapped points keep their glyph by the first line, as the card's rows do.
				styles={MENU_STYLES}>
				<Menu.Target>
					<UnstyledButton aria-label={label} display="flex">
						{compact ? (
							<Box
								w={COMPACT_MARKER_WIDTH_IN_PX}
								h={COMPACT_MARKER_HEIGHT_IN_PX}
								bg={RECALL_COMPACT_MARKER_COLOR}
								style={{
									borderRadius:
										COMPACT_MARKER_WIDTH_IN_PX / 2,
								}}
							/>
						) : (
							// The recall box's own icon, so it reads as its; one look for every point, as the menu tells them apart.
							<ThemeIcon
								size={GUTTER_MARKER_SIZE_IN_PX}
								radius="xl"
								variant="light"
								color={RECALL_COLOR}
								style={RECALL_ICON_TINT}>
								<RecallIcon size={THEME_ICON_GLYPH_SIZE} />
							</ThemeIcon>
						)}
					</UnstyledButton>
				</Menu.Target>
				<Menu.Dropdown maw="36ch">
					<Menu.Label>Select a passage in the text</Menu.Label>
					{points.map((point, index) => {
						const style = RECALL_TONE_STYLES[pointTone(point.kind)];
						return (
							<Menu.Item
								key={index}
								leftSection={
									<Box
										component="span"
										display="flex"
										h={FIRST_LINE_HEIGHT}
										style={{ alignItems: "center" }}>
										<ThemeIcon
											size="xs"
											radius="xl"
											variant="light"
											color={style.color}
											style={toneIconTint(style.color)}>
											{style.icon(THEME_ICON_GLYPH_SIZE)}
										</ThemeIcon>
									</Box>
								}
								onClick={() => select(point)}>
								<Text size="sm">
									<Text span fw={600} inherit>
										{pointLabel(point.kind)}:
									</Text>{" "}
									{point.point}
								</Text>
							</Menu.Item>
						);
					})}
				</Menu.Dropdown>
			</Menu>
		</Box>
	);
}

/** The block each point's quote is in now, found again whenever the text changes, as edits move blocks. */
function useQuoteBlocks(points: RecallGutterPoint[]): (number | null)[] {
	const [editor] = useLexicalComposerContext();
	// Kept with the points they were found for, so new points never pair with the old ones' blocks.
	const [found, setFound] = useState<{
		key: string;
		blocks: (number | null)[];
	}>({ key: "[]", blocks: [] });
	const pointsKey = JSON.stringify(
		points.map(({ quote, from }) => [quote, from]),
	);
	// Before paint, so markers move with their points rather than a frame later.
	useLayoutEffect(() => {
		const quotes = JSON.parse(pointsKey) as [string, number][];
		const locate = () => {
			const root = editor.getRootElement();
			const blocks = quotes.map(([quote, from]) =>
				root ? quoteBlock(root, quote, from) : null,
			);
			setFound(previous =>
				previous.key === pointsKey &&
				previous.blocks.every((block, index) => block === blocks[index])
					? previous
					: { key: pointsKey, blocks },
			);
		};
		locate();
		// On text changes only, not caret moves, and once typing pauses, so keystrokes don't search.
		let timer: ReturnType<typeof setTimeout> | undefined;
		const unregister = editor.registerTextContentListener(() => {
			clearTimeout(timer);
			timer = setTimeout(locate, QUOTE_SEARCH_DELAY_MS);
		});
		return () => {
			clearTimeout(timer);
			unregister();
		};
	}, [editor, pointsKey]);
	return found.key === pointsKey ? found.blocks : [];
}

/** Markers in this split's gutter beside the blocks the open feedback's missed and wrong points quote. */
export default function RecallGutter({
	seq,
	points,
}: {
	seq: number;
	points: RecallGutterPoint[];
}) {
	const [editor] = useLexicalComposerContext();
	const [anchor, setAnchor] = useState<HTMLElement | null>(null);
	useEffect(
		() =>
			editor.registerRootListener(root =>
				setAnchor(root?.parentElement ?? null),
			),
		[editor],
	);
	const gutterWidth = useGutterWidth(anchor);
	const { marks } = useMarksContext();
	const readPoint = useDisplayedReadPoint();
	const quoteBlocks = useQuoteBlocks(points);
	if (gutterWidth === null || points.length === 0) return null;

	// A point whose quote was edited away has nothing left to point at.
	const byBlock = new Map<number, RecallGutterPoint[]>();
	points.forEach((point, index) => {
		const block = quoteBlocks[index];
		if (block === null || block === undefined) return;
		byBlock.set(block, [...(byBlock.get(block) ?? []), point]);
	});

	return [...byBlock].map(([block, blockPoints]) => {
		const others =
			marks.filter(
				({ anchor: mark }) =>
					mark.split === seq && mark.block === block,
			).length +
			(readPoint?.split === seq && readPoint.block === block ? 1 : 0);
		return (
			<BlockMarker
				key={block}
				block={block}
				points={blockPoints}
				others={others}
				gutterWidth={gutterWidth}
			/>
		);
	});
}
