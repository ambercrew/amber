import {
	use,
	useCallback,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useLexicalNodeSelection } from "@lexical/react/useLexicalNodeSelection";
import { useLexicalEditable } from "@lexical/react/useLexicalEditable";
import { calculateZoomLevel } from "@lexical/utils";
import { Box, Image, Portal, Transition } from "@mantine/core";
import { ViewImageIcon } from "../../../../config/icons";
import {
	$getNodeByKey,
	$getSelection,
	$isNodeSelection,
	CLICK_COMMAND,
	COMMAND_PRIORITY_LOW,
	DRAGSTART_COMMAND,
	LexicalEditor,
	mergeRegister,
} from "lexical";
import { $isImageNode } from "./ImageNode";
import { openImageLightbox } from "./imageLightbox";
import { ImageMenuItemsContext } from "./imageMenuContext";
import {
	ImageOcclusionOverlayContext,
	OcclusionTarget,
} from "./imageOcclusionOverlayContext";
import FloatingMenuBar from "../../../FloatingMenuBar/FloatingMenuBar";
import { floatingMenuPop } from "../../../FloatingMenuBar/floatingMenuPop";
import { useFloatingMenuPosition } from "../../../FloatingMenuBar/useFloatingMenuPosition";
import { assetIdFromSrc, resolveImageSrc } from "../../../../utils/assetUrl";
import { useIsEditorFocused } from "../../hooks/useIsEditorFocused";
import { MOTION_DURATION_MS } from "../../../../config/motion";

interface Props {
	src: string;
	altText: string;
	width: "inherit" | number;
	height: "inherit" | number;
	occlusionId: string | null;
	occlusionTarget: OcclusionTarget | null;
	nodeKey: string;
}

const DIRECTIONS = ["ne", "se", "sw", "nw"] as const;
type Direction = (typeof DIRECTIONS)[number];

const HANDLE_OFFSETS: Record<
	Direction,
	{
		top?: number;
		bottom?: number;
		left?: number;
		right?: number;
		cursor: string;
	}
> = {
	ne: { top: -4, right: -4, cursor: "nesw-resize" },
	se: { bottom: -4, right: -4, cursor: "nwse-resize" },
	sw: { bottom: -4, left: -4, cursor: "nesw-resize" },
	nw: { top: -4, left: -4, cursor: "nwse-resize" },
};

const MIN_SIZE = 50;

// True only when the image is the whole selection, so a wider selection's own menu doesn't stack with this one.
function useIsSoleSelection(editor: LexicalEditor, nodeKey: string) {
	const subscribe = useCallback(
		(onStoreChange: () => void) =>
			editor.registerUpdateListener(onStoreChange),
		[editor],
	);
	const getSnapshot = useCallback(
		() =>
			editor.getEditorState().read(() => {
				const selection = $getSelection();
				if (!$isNodeSelection(selection)) return false;
				const nodes = selection.getNodes();
				return nodes.length === 1 && nodes[0].getKey() === nodeKey;
			}),
		[editor, nodeKey],
	);
	return useSyncExternalStore(subscribe, getSnapshot);
}

export default function ImageComponent({
	src,
	altText,
	width,
	height,
	occlusionId,
	occlusionTarget,
	nodeKey,
}: Props) {
	const getExtraMenuItems = use(ImageMenuItemsContext);
	const renderOcclusionOverlay = use(ImageOcclusionOverlayContext);
	const [editor] = useLexicalComposerContext();
	const [isSelected, setSelected, clearSelection] =
		useLexicalNodeSelection(nodeKey);
	const [isResizing, setIsResizing] = useState(false);
	const isEditable = useLexicalEditable();
	const isEditorFocused = useIsEditorFocused();
	const isSoleSelection = useIsSoleSelection(editor, nodeKey);
	const imageRef = useRef<HTMLImageElement | null>(null);

	const onClick = useCallback(
		(event: MouseEvent) => {
			if (isResizing) return true;
			if (event.target === imageRef.current) {
				if (event.shiftKey) {
					setSelected(!isSelected);
				} else {
					clearSelection();
					setSelected(true);
				}
				return true;
			}
			return false;
		},
		[isResizing, isSelected, setSelected, clearSelection],
	);

	useEffect(
		() =>
			mergeRegister(
				editor.registerCommand(
					CLICK_COMMAND,
					onClick,
					COMMAND_PRIORITY_LOW,
				),
				editor.registerCommand(
					DRAGSTART_COMMAND,
					event => {
						if (event.target === imageRef.current) {
							event.preventDefault();
							return true;
						}
						return false;
					},
					COMMAND_PRIORITY_LOW,
				),
			),
		[editor, onClick],
	);

	const onResizeStart = () => setIsResizing(true);

	const onResizeEnd = (
		nextWidth: "inherit" | number,
		nextHeight: "inherit" | number,
	) => {
		setTimeout(() => setIsResizing(false), 200);
		editor.update(() => {
			const node = $getNodeByKey(nodeKey);
			if ($isImageNode(node)) {
				node.setWidthAndHeight(nextWidth, nextHeight);
			}
		});
	};

	const isFocused = (isSelected || isResizing) && isEditable;
	// Node selection survives blur, so also gate on focus to keep it from floating over modals.
	const menuOpened =
		isSoleSelection && isEditable && isEditorFocused && !isResizing;
	const [imageBox, setImageBox] = useState<HTMLSpanElement | null>(null);
	const [menuElement, setMenuElement] = useState<HTMLDivElement | null>(null);
	const menuPosition = useFloatingMenuPosition({
		open: menuOpened,
		floating: menuElement,
		reference: imageBox,
		placement: "bottom",
		strategy: "fixed",
	});
	// The lightbox shows the bare image, which would give away masked answers, even sibling cards' on the back.
	const canView = !occlusionTarget;
	const openLightbox = () => openImageLightbox(src, altText);
	const setOcclusionId = (id: string) =>
		editor.update(() => {
			const node = $getNodeByKey(nodeKey);
			if ($isImageNode(node)) node.setOcclusionId(id);
		});

	return (
		<>
			<Box
				ref={setImageBox}
				component="span"
				pos="relative"
				display="inline-block"
				// Subtracting the image resizer from max width to not have x-scroll.
				maw="calc(100% - 8px)"
				style={{ cursor: "default" }}>
				<Image
					ref={imageRef}
					src={resolveImageSrc(src)}
					// CORS-loaded so exportDOM can inline it for external pastes without tainting the canvas.
					crossOrigin={
						assetIdFromSrc(src) === null ? undefined : "anonymous"
					}
					alt={altText}
					draggable={isSelected}
					w={width}
					h={height}
					m={0}
					fit="fill"
					radius={0}
					onDoubleClick={canView ? openLightbox : undefined}
					style={{
						outline: isFocused
							? "2px solid var(--mantine-primary-color-filled)"
							: undefined,
					}}
				/>
				{occlusionId &&
					renderOcclusionOverlay?.({
						occlusionId,
						target: occlusionTarget,
					})}
				{isEditable && isFocused && (
					<ImageResizer
						imageRef={imageRef}
						onResizeStart={onResizeStart}
						onResizeEnd={onResizeEnd}
					/>
				)}
			</Box>
			<Portal>
				<Transition
					mounted={menuOpened}
					transition={{
						...floatingMenuPop(!menuPosition.below),
						common: {
							transformOrigin: `${menuPosition.below ? "top" : "bottom"} center`,
						},
					}}
					duration={MOTION_DURATION_MS}>
					{transitionStyles => (
						<div
							ref={setMenuElement}
							style={{
								position: "fixed",
								top: 0,
								left: 0,
								zIndex: "var(--mantine-z-index-popover)",
								visibility:
									menuPosition.placed &&
									!menuPosition.referenceHidden
										? undefined
										: "hidden",
							}}>
							<FloatingMenuBar
								style={transitionStyles}
								items={[
									...(canView
										? [
												{
													name: "view",
													title: "View image",
													label: "View",
													showLabel: true,
													Icon: ViewImageIcon,
													onClick: openLightbox,
												},
											]
										: []),
									...(getExtraMenuItems?.({
										src,
										altText,
										occlusionId,
										setOcclusionId,
									}) ?? []),
								]}
							/>
						</div>
					)}
				</Transition>
			</Portal>
		</>
	);
}

function clamp(value: number, min: number, max: number) {
	return Math.min(Math.max(value, min), max);
}

function ImageResizer({
	imageRef,
	onResizeStart,
	onResizeEnd,
}: {
	imageRef: React.RefObject<HTMLImageElement | null>;
	onResizeStart: () => void;
	onResizeEnd: (
		width: "inherit" | number,
		height: "inherit" | number,
	) => void;
}) {
	const [editor] = useLexicalComposerContext();
	const positioningRef = useRef({
		direction: "" as Direction,
		startX: 0,
		startY: 0,
		startWidth: 0,
		startHeight: 0,
		ratio: 1,
		currentWidth: 0,
		currentHeight: 0,
		// Measured fresh at drag-start: how wide the editor currently
		// renders, since there's no longer a fixed per-image cap.
		maxWidth: Infinity,
	});

	function handlePointerMove(event: PointerEvent) {
		const image = imageRef.current;
		const positioning = positioningRef.current;
		if (!image) return;

		const zoom = calculateZoomLevel(image);
		const isSouth = positioning.direction.includes("s");

		let diff = Math.floor(positioning.startY - event.clientY / zoom);
		diff = isSouth ? -diff : diff;
		let height = clamp(positioning.startHeight + diff, MIN_SIZE, Infinity);
		let width = height * positioning.ratio;

		// Re-derive height from the clamped width so the two stay
		// proportional instead of width getting capped independently.
		if (width > positioning.maxWidth) {
			width = positioning.maxWidth;
			height = width / positioning.ratio;
		} else if (width < MIN_SIZE) {
			width = MIN_SIZE;
			height = width / positioning.ratio;
		}

		positioning.currentWidth = width;
		positioning.currentHeight = height;
		image.style.width = `${width}px`;
		image.style.height = `${height}px`;
	}

	function handlePointerUp() {
		const positioning = positioningRef.current;
		document.removeEventListener("pointermove", handlePointerMove);
		document.removeEventListener("pointerup", handlePointerUp);
		document.body.style.removeProperty("cursor");
		onResizeEnd(positioning.currentWidth, positioning.currentHeight);
	}

	const handlePointerDown = (
		event: React.PointerEvent<HTMLSpanElement>,
		direction: Direction,
	) => {
		const image = imageRef.current;
		if (!image) return;
		event.preventDefault();

		const { width, height } = image.getBoundingClientRect();
		const zoom = calculateZoomLevel(image);
		const positioning = positioningRef.current;
		positioning.direction = direction;
		positioning.startX = event.clientX / zoom;
		positioning.startY = event.clientY / zoom;
		positioning.startWidth = width;
		positioning.startHeight = height;
		positioning.currentWidth = width;
		positioning.currentHeight = height;
		positioning.ratio = width / height;
		positioning.maxWidth =
			editor.getRootElement()?.getBoundingClientRect().width ?? Infinity;

		document.body.style.setProperty(
			"cursor",
			getComputedStyle(event.currentTarget).cursor,
		);
		onResizeStart();

		document.addEventListener("pointermove", handlePointerMove);
		document.addEventListener("pointerup", handlePointerUp);
	};

	return (
		<>
			{DIRECTIONS.map(direction => {
				const { top, bottom, left, right, cursor } =
					HANDLE_OFFSETS[direction];
				return (
					<Box
						key={direction}
						component="span"
						pos="absolute"
						w={8}
						h={8}
						bg="var(--mantine-primary-color-filled)"
						bd="1px solid var(--editor-surface-bg)"
						bdrs={2}
						top={top}
						bottom={bottom}
						left={left}
						right={right}
						style={{ cursor }}
						onPointerDown={event =>
							handlePointerDown(event, direction)
						}
					/>
				);
			})}
		</>
	);
}
