import {
	ComponentType,
	ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
	$getSelection,
	$isRangeSelection,
	COMMAND_PRIORITY_LOW,
	KEY_DOWN_COMMAND,
	LexicalEditor,
	RangeSelection,
} from "lexical";
import { MantineColor } from "@mantine/core";
import type { Placement, VirtualElement } from "@floating-ui/dom";
import {
	isBackwardSelection,
	selectionEndRect,
	TripleClickAnchor,
	tripleClickAnchor,
	tripleClickRect,
} from "./selectionEndRect";
import { useIsCoarsePointer } from "../../../hooks/useIsCoarsePointer";
import styles from "../Editor.module.css";
import FloatingMenuBar, {
	FloatingMenuBarItem,
} from "../../FloatingMenuBar/FloatingMenuBar";
import { floatingMenuPop } from "../../FloatingMenuBar/floatingMenuPop";
import { useFloatingMenuPosition } from "../../FloatingMenuBar/useFloatingMenuPosition";
import { useSelectionGesture } from "../../FloatingMenuBar/useSelectionGesture";
import { useVisibleAreaElement } from "../../AppLayout/appLayoutContext";
import { MOTION_EASING } from "../../../config/motion";
import { useMotionDuration } from "../../../hooks/useMotionDuration";
import { matchesShortcut } from "../../../commands/useAppHotkeys";
import { useIsEditorFocused } from "../hooks/useIsEditorFocused";

export interface FloatingMenuButton {
	divider?: false;
	name: string;
	title: string;
	/** Says more than `title`, which stays the button's name. */
	tooltip?: string;
	label?: ReactNode;
	showLabel?: boolean;
	color?: MantineColor;
	Icon: React.ComponentType<{ size?: number }>;
	/** Runs the button while its selection applies, even with the menu hidden. */
	shortcut?: string;
	/** Let the shortcut act on a collapsed caret, not just a selected range. */
	actsOnCaret?: boolean;
	onClick: (
		editor: LexicalEditor,
		isActive: boolean,
		closeMenu: () => void,
	) => void;
	isActive: (selection: RangeSelection) => boolean;
	isVisible?: (selection: RangeSelection) => boolean;
	/** Whether it applies to `selection`; when not, it stays in place greyed out, `disabledReason` as its tooltip. */
	isEnabled?: (selection: RangeSelection) => boolean;
	disabledReason?: string;
	/** 1 for the main actions, 2 for the rest (`FloatingMenuBar`'s `rows` layout). */
	row?: 1 | 2;
}

export interface FloatingMenuDivider {
	divider: true;
	name: string;
	row?: 1 | 2;
}

/** Content beside the buttons, as wide as the menu. */
export interface FloatingMenuSection {
	section: true;
	name: string;
	/** Told whether the menu sits above its selection. */
	Content: ComponentType<{ above: boolean }>;
}

export type FloatingMenuItem =
	FloatingMenuButton | FloatingMenuDivider | FloatingMenuSection;

function isFloatingMenuButton(
	item: FloatingMenuItem,
): item is FloatingMenuButton {
	return !("divider" in item && item.divider) && !("section" in item);
}

/** Tells selections apart, so an update that leaves the selection alone doesn't count as a new one. */
function selectionKeyOf({ anchor, focus }: RangeSelection) {
	return `${anchor.key}:${anchor.offset}-${focus.key}:${focus.offset}`;
}

interface Props {
	buttons: FloatingMenuItem[];
}

function usePointerInteractions() {
	const [isPointerDown, setIsPointerDown] = useState(false);
	const [isPointerReleased, setIsPointerReleased] = useState(true);
	// Whether the press is a double/triple click, which re-selects a word or paragraph.
	const isMultiClickRef = useRef(false);

	useEffect(() => {
		const handlePointerUp = () => {
			setIsPointerDown(false);
			setIsPointerReleased(true);
			document.removeEventListener("pointerup", handlePointerUp);
			document.removeEventListener("pointercancel", handlePointerUp);
		};
		const handlePointerDown = () => {
			setIsPointerDown(true);
			setIsPointerReleased(false);
			document.addEventListener("pointerup", handlePointerUp);
			// Dragging a native selection handle on Android fires pointercancel instead of pointerup, which would
			// leave isPointerDown stuck and the menu never showing.
			document.addEventListener("pointercancel", handlePointerUp);
		};
		// `mousedown` carries the click count; `pointerdown`'s `detail` doesn't.
		const handleMouseDown = (event: MouseEvent) => {
			isMultiClickRef.current = event.detail > 1;
		};
		document.addEventListener("pointerdown", handlePointerDown);
		document.addEventListener("mousedown", handleMouseDown);
		return () => {
			document.removeEventListener("pointerdown", handlePointerDown);
			document.removeEventListener("mousedown", handleMouseDown);
		};
	}, []);

	return { isPointerDown, isPointerReleased, isMultiClickRef };
}

export function FloatingMenuPlugin({ buttons }: Props) {
	const [editor] = useLexicalComposerContext();
	const [isOpen, setIsOpen] = useState(false);
	const [activeState, setActiveState] = useState<Record<string, boolean>>({});
	const [visibleState, setVisibleState] = useState<Record<string, boolean>>(
		{},
	);
	const [enabledState, setEnabledState] = useState<Record<string, boolean>>(
		{},
	);
	const isEditorFocused = useIsEditorFocused();
	const [isMenuFocused, setIsMenuFocused] = useState(false);
	const [menuElement, setMenuElement] = useState<HTMLDivElement | null>(null);
	const escapedRef = useRef(false);
	const { isPointerDown, isPointerReleased, isMultiClickRef } =
		usePointerInteractions();
	const motionDuration = useMotionDuration();

	// The selection the menu is placed against, re-measured on every placement as the page scrolls.
	const anchorRef = useRef<{
		range: Range;
		backward: boolean;
		tripleClick: TripleClickAnchor | null;
	} | null>(null);
	const [reference, setReference] = useState<VirtualElement | null>(null);
	const coarsePointer = useIsCoarsePointer();
	const [placement, setPlacement] = useState<Placement>("bottom");
	const position = useFloatingMenuPosition({
		open: isOpen,
		floating: menuElement,
		reference,
		placement,
		growing: buttons.some(btn => "section" in btn),
	});

	const { getOpenDelay, getTripleClick } = useSelectionGesture();
	const visibleAreaElement = useVisibleAreaElement();
	/** The selection the menu is open for or about to open for. */
	const placedKeyRef = useRef<string | null>(null);
	const pendingOpenRef = useRef<number | null>(null);
	const cancelPendingOpen = useCallback(() => {
		if (pendingOpenRef.current === null) return;
		clearTimeout(pendingOpenRef.current);
		pendingOpenRef.current = null;
	}, []);
	useEffect(() => cancelPendingOpen, [cancelPendingOpen]);

	const hideMenu = useCallback(() => {
		cancelPendingOpen();
		setIsOpen(false);
	}, [cancelPendingOpen]);

	const openAtSelection = useCallback(
		(sameSelection: boolean) => {
			const domSelection = getSelection();
			if (!domSelection?.rangeCount) {
				hideMenu();
				return;
			}
			const range = domSelection.getRangeAt(0);
			const backward = isBackwardSelection(domSelection, range);
			const click = backward ? null : getTripleClick();
			const visibleBottom =
				visibleAreaElement?.getBoundingClientRect().bottom ??
				window.innerHeight;
			anchorRef.current = {
				range,
				backward,
				// Kept for the same selection, as the page may have scrolled since the click.
				tripleClick: sameSelection
					? (anchorRef.current?.tripleClick ?? null)
					: click && tripleClickAnchor(range, click, visibleBottom),
			};
			const root = editor.getRootElement() ?? undefined;
			setReference(current =>
				current?.contextElement === root
					? current
					: {
							contextElement: root,
							getBoundingClientRect: () => {
								const anchor = anchorRef.current;
								if (!anchor) return new DOMRect();
								const { range, backward, tripleClick } = anchor;
								return tripleClick
									? tripleClickRect(range, tripleClick)
									: selectionEndRect(range, backward);
							},
						},
			);
			// Away from the rest of the selection so it isn't covered, except on touch, where the
			// menu stays above to clear the selection handles. It flips when scrolling leaves no room.
			setPlacement(backward || coarsePointer ? "top" : "bottom");
			setIsOpen(true);
			position.update();
		},
		[
			editor,
			coarsePointer,
			hideMenu,
			position,
			getTripleClick,
			visibleAreaElement,
		],
	);

	const calculatePosition = useCallback(
		(selectionKey: string) => {
			// A double/triple click keeps the open menu in place, then moves it on release.
			if (isPointerDown && isMultiClickRef.current && isOpen) return;
			if (!menuElement || isPointerDown) {
				hideMenu();
				return;
			}
			const sameSelection = selectionKey === placedKeyRef.current;
			if (sameSelection && pendingOpenRef.current !== null) return;
			placedKeyRef.current = selectionKey;
			cancelPendingOpen();
			if (isOpen && sameSelection) {
				openAtSelection(true);
				return;
			}
			const delay = getOpenDelay();
			if (delay === 0) {
				openAtSelection(false);
				return;
			}
			// Out of the way while the selection is still being made.
			setIsOpen(false);
			pendingOpenRef.current = window.setTimeout(() => {
				pendingOpenRef.current = null;
				openAtSelection(false);
			}, delay);
		},
		[
			isPointerDown,
			isMultiClickRef,
			isOpen,
			menuElement,
			hideMenu,
			cancelPendingOpen,
			getOpenDelay,
			openAtSelection,
		],
	);

	const $handleSelectionChange = useCallback(() => {
		if (
			editor.isComposing() ||
			editor.getRootElement() !== document.activeElement
		) {
			hideMenu();
			return;
		}

		const selection = $getSelection();
		if (
			$isRangeSelection(selection) &&
			!selection.anchor.is(selection.focus)
		) {
			if (!escapedRef.current)
				calculatePosition(selectionKeyOf(selection));
		} else {
			escapedRef.current = false;
			hideMenu();
		}
	}, [editor, calculatePosition, hideMenu]);

	useEffect(() => {
		return editor.registerUpdateListener(({ editorState }) => {
			editorState.read(() => {
				$handleSelectionChange();

				const selection = $getSelection();
				if (!$isRangeSelection(selection)) return;

				const newActive: Record<string, boolean> = {};
				const newVisible: Record<string, boolean> = {};
				const newEnabled: Record<string, boolean> = {};
				for (const btn of buttons) {
					if (!isFloatingMenuButton(btn)) continue;
					newActive[btn.name] = btn.isActive(selection);
					newVisible[btn.name] = btn.isVisible
						? btn.isVisible(selection)
						: true;
					newEnabled[btn.name] = btn.isEnabled
						? btn.isEnabled(selection)
						: true;
				}
				setActiveState(newActive);
				setVisibleState(newVisible);
				setEnabledState(newEnabled);
			});
		});
	}, [editor, $handleSelectionChange, buttons]);

	useEffect(() => {
		if ((!isOpen || isMultiClickRef.current) && isPointerReleased) {
			editor.getEditorState().read(() => $handleSelectionChange());
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isPointerReleased, $handleSelectionChange, editor]);

	useEffect(() => {
		return editor.registerCommand(
			KEY_DOWN_COMMAND,
			e => {
				const opening = pendingOpenRef.current !== null;
				if (e.key === "Escape" && (isOpen || opening)) {
					e.stopPropagation();
					escapedRef.current = true;
					hideMenu();
					return true;
				}
				return false;
			},
			COMMAND_PRIORITY_LOW,
		);
	}, [editor, isOpen, hideMenu]);

	const closeMenu = useCallback(() => {
		escapedRef.current = true;
		hideMenu();
	}, [hideMenu]);

	useEffect(() => {
		return editor.registerCommand(
			KEY_DOWN_COMMAND,
			event => {
				const button = buttons.find(
					(btn): btn is FloatingMenuButton =>
						isFloatingMenuButton(btn) &&
						!!btn.shortcut &&
						matchesShortcut(btn.shortcut, event),
				);
				if (!button) return false;
				const isActive = editor.getEditorState().read(() => {
					const selection = $getSelection();
					if (!$isRangeSelection(selection)) return null;
					if (selection.isCollapsed() && !button.actsOnCaret)
						return null;
					if (button.isVisible && !button.isVisible(selection))
						return null;
					if (button.isEnabled && !button.isEnabled(selection))
						return null;
					return button.isActive(selection);
				});
				if (isActive === null) return false;
				event.preventDefault();
				button.onClick(editor, isActive, closeMenu);
				return true;
			},
			COMMAND_PRIORITY_LOW,
		);
	}, [editor, buttons, closeMenu]);

	const shouldShow =
		(isEditorFocused || isMenuFocused) &&
		isOpen &&
		position.placed &&
		!position.referenceHidden;
	const below = position.below;
	const pop = floatingMenuPop(!below);
	const popState = shouldShow ? pop.in : pop.out;

	const items: FloatingMenuBarItem[] = buttons.map(btn => {
		if (!isFloatingMenuButton(btn)) return btn;
		return {
			name: btn.name,
			title: btn.title,
			tooltip: btn.tooltip,
			label: btn.label,
			showLabel: btn.showLabel,
			color: btn.color,
			Icon: btn.Icon,
			shortcut: btn.shortcut,
			row: btn.row,
			isActive: activeState[btn.name] ?? false,
			isVisible: visibleState[btn.name] ?? true,
			disabledReason:
				enabledState[btn.name] === false
					? (btn.disabledReason ?? btn.title)
					: undefined,
			onClick: () =>
				btn.onClick(editor, activeState[btn.name] ?? false, closeMenu),
		};
	});

	return (
		<FloatingMenuBar
			ref={setMenuElement}
			items={items}
			layout="rows"
			above={!below}
			className={styles["floating-menu"]}
			style={{
				transform: popState.transform,
				transformOrigin: below ? "top center" : "bottom center",
				opacity: popState.opacity,
				// Stays mounted (it's measured to be positioned), so it animates rather than `<Transition>`.
				// `visibility` flips at the end on hide and at once on show, letting the fade play out.
				visibility: shouldShow ? "visible" : "hidden",
				transitionProperty: "opacity, transform, visibility",
				transitionDuration: `${motionDuration}ms`,
				transitionTimingFunction: MOTION_EASING,
				pointerEvents: shouldShow ? "auto" : "none",
			}}
			onFocus={() => setIsMenuFocused(true)}
			onBlur={() => setIsMenuFocused(false)}
			onKeyDown={(e: React.KeyboardEvent) => {
				if (e.key === "Escape") {
					hideMenu();
					editor.focus();
				}
			}}
		/>
	);
}
