import {
	flattenTreeData,
	Menu,
	RenderTreeNodePayload,
	Stack,
	Text,
	TextInput,
} from "@mantine/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { MoveElementDto } from "../../../../api/elements/api/elementsApi";
import { useFocusOnRequest } from "../../../../hooks/useFocusRequest";
import { useIsCoarsePointer } from "../../../../hooks/useIsCoarsePointer";
import { paths } from "../../../../paths";
import { ElementId } from "../../../../types/elements/elementId";
import { ElementNodeType } from "../../../../types/elements/elementNodeType";
import {
	ElementNodeProps,
	findNodeType,
	getAncestorsOf,
} from "../../utils/elementTreeUtils";
import TrashElementModal from "../TrashElementModal";
import ElementTreeMenuItems from "./ElementTreeMenuItems";
import ElementTreeNode from "./ElementTreeNode";
import VirtualElementTree from "./VirtualElementTree";
import useAppDispatch from "../../../../hooks/useAppDispatch";
import useAppSelector from "../../../../hooks/useAppSelector";
import { moveElementAction } from "../../../../stores/elements/elementsActions";
import {
	selectElementTreeError,
	selectElementTreeIsLoading,
} from "../../../../stores/elements/elementsSelectors";
import { matchesShortcut } from "../../../../commands/useAppHotkeys";
import {
	GO_BACK_SHORTCUT,
	GO_FORWARD_SHORTCUT,
	NEXT_TREE_ELEMENT_SHORTCUT,
	OPEN_FOCUSED_TREE_ELEMENT_SHORTCUT,
	PREVIOUS_TREE_ELEMENT_SHORTCUT,
} from "../../../../config/shortcuts";
import { ElementTreeState } from "../../hooks/useElementTreeState";

// Mantine's tree nodes act on arrow keys whatever the modifiers, and stop them.
const PASS_THROUGH_SHORTCUTS = [
	GO_BACK_SHORTCUT,
	GO_FORWARD_SHORTCUT,
	NEXT_TREE_ELEMENT_SHORTCUT,
	PREVIOUS_TREE_ELEMENT_SHORTCUT,
];

interface ElementTreeProps {
	state: ElementTreeState;
}

function ElementTree({ state }: ElementTreeProps) {
	const navigate = useNavigate();
	const coarsePointer = useIsCoarsePointer();
	const dispatch = useAppDispatch();
	const isLoading = useAppSelector(selectElementTreeIsLoading);
	const error = useAppSelector(selectElementTreeError);
	const [contextMenuNode, setContextMenuNode] = useState<{
		value: string;
		type: ElementNodeType;
	} | null>(null);
	const [trashTarget, setTrashTarget] = useState<ElementId | null>(null);
	const [renamingTarget, setRenamingTarget] = useState<ElementId | null>(
		null,
	);

	const {
		data,
		selected,
		openNode,
		treeController,
		filteredData,
		search,
		handleSearchChange,
		reveal,
	} = state;

	const rows = useMemo(
		() => flattenTreeData(filteredData, treeController.expandedState),
		[filteredData, treeController.expandedState],
	);

	// Highlighted like the table of contents' headings above the current one.
	const selectedAncestors = useMemo(
		() =>
			new Set(selected ? (getAncestorsOf(data, selected.id) ?? []) : []),
		[data, selected],
	);

	// An empty tree that is still loading, or failed to, doesn't mean an empty collection.
	const isCollectionEmpty = data.length === 0 && !isLoading && !error;
	const hasNoMatches = data.length > 0 && filteredData.length === 0;

	const containerRef = useRef<HTMLDivElement>(null);
	const filterRef = useRef<HTMLInputElement>(null);
	useFocusOnRequest("treeFilter", () => {
		filterRef.current?.focus();
		filterRef.current?.select();
	});

	// Hand app shortcuts on tree items to the app's hotkeys, before Mantine's nodes swallow them.
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;
		const passThrough = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement;
			if (target.getAttribute("role") !== "treeitem") return;
			if (!PASS_THROUGH_SHORTCUTS.some(s => matchesShortcut(s, event)))
				return;
			event.stopPropagation();
			event.preventDefault();
			document.documentElement.dispatchEvent(
				new KeyboardEvent("keydown", event),
			);
		};
		container.addEventListener("keydown", passThrough, { capture: true });
		return () =>
			container.removeEventListener("keydown", passThrough, {
				capture: true,
			});
	}, []);

	function renderNode(payload: RenderTreeNodePayload) {
		const { node } = payload;
		const { type } = node.nodeProps as ElementNodeProps;
		const isSelected =
			selected?.id === node.value && selected?.type === type;

		const isRenaming =
			renamingTarget?.id === node.value && renamingTarget?.type === type;

		return (
			<ElementTreeNode
				payload={payload}
				search={search}
				isSelected={isSelected}
				isSelectedAncestor={selectedAncestors.has(node.value)}
				isContextMenuOpen={
					contextMenuNode?.value === node.value &&
					contextMenuNode?.type === type
				}
				isRenaming={isRenaming}
				coarsePointer={coarsePointer}
				onSelect={() => void navigate(paths.element(type, node.value))}
				onContextMenu={() => {
					// The context menu itself is disabled for coarse (touch)
					// pointers, so it would never open to clear this again.
					if (coarsePointer) return;
					setContextMenuNode({ value: node.value, type });
				}}
				onRenameClick={() =>
					setRenamingTarget({ type, id: node.value })
				}
				onRenameClose={() => setRenamingTarget(null)}
				onTrashClick={() => setTrashTarget({ type, id: node.value })}
				onAfterCreate={() => treeController.expand(node.value)}
			/>
		);
	}

	const treeElement = (
		<VirtualElementTree
			rows={rows}
			tree={treeController}
			selectedValue={selected?.id ?? null}
			renamingValue={renamingTarget?.id ?? null}
			renderNode={renderNode}
			onReveal={reveal}
			onKeyDown={event => {
				// Mantine's tree moves focus with the arrows; this opens the focused element.
				const target = event.target as HTMLElement;
				if (
					!matchesShortcut(
						OPEN_FOCUSED_TREE_ELEMENT_SHORTCUT,
						event.nativeEvent,
					) ||
					target.getAttribute("role") !== "treeitem"
				)
					return;
				event.preventDefault();
				if (target.dataset.value) openNode(target.dataset.value);
			}}
			onMove={({ draggedNode, targetNode, position }) => {
				const draggedType = findNodeType(data, draggedNode);
				const targetType = findNodeType(data, targetNode);
				if (!draggedType) return;
				const dto: MoveElementDto = {
					draggedId: {
						type: draggedType,
						id: draggedNode,
					},
					targetId: targetType
						? { type: targetType, id: targetNode }
						: null,
					position,
				};
				void dispatch(moveElementAction(dto));
			}}
		/>
	);

	return (
		<Stack gap="xs" ref={containerRef}>
			<TextInput
				ref={filterRef}
				placeholder="Filter elements..."
				value={search}
				onChange={e => handleSearchChange(e.currentTarget.value)}
			/>
			{(isCollectionEmpty || hasNoMatches) && (
				<Text size="sm" c="dimmed">
					{isCollectionEmpty
						? "No elements yet."
						: "No elements match the filter."}
				</Text>
			)}
			<Menu
				withinPortal
				onClose={() => setContextMenuNode(null)}
				shadow="lg">
				{/* On coarse (touch) pointers, long-pressing to drag-reorder a node
				also satisfies the browser's long-press gesture for opening a
				context menu. Touch users already have an explicit "..." button per
				node, so the context menu itself is disabled for touch input. */}
				<Menu.ContextMenu disabled={coarsePointer}>
					{treeElement}
				</Menu.ContextMenu>
				<Menu.Dropdown>
					{contextMenuNode && (
						<ElementTreeMenuItems
							elementId={{
								type: contextMenuNode.type,
								id: contextMenuNode.value,
							}}
							onRenameClick={() =>
								setRenamingTarget({
									type: contextMenuNode.type,
									id: contextMenuNode.value,
								})
							}
							onTrashClick={() =>
								setTrashTarget({
									type: contextMenuNode.type,
									id: contextMenuNode.value,
								})
							}
							onAfterCreate={() =>
								treeController.expand(contextMenuNode.value)
							}
						/>
					)}
				</Menu.Dropdown>
			</Menu>
			<TrashElementModal
				elementId={trashTarget}
				onClose={() => setTrashTarget(null)}
			/>
		</Stack>
	);
}

export default ElementTree;
