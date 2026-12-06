import { KeyboardEvent } from "react";
import {
	createScopedKeydownHandler,
	Group,
	Stack,
	Text,
	useMenuContext,
} from "@mantine/core";
import { MarkIcon } from "../../../config/icons";
import { useRunCommand } from "../../../commands/useRunCommand";
import {
	MARK_SLOTS,
	MarkSlot,
} from "../../../types/elements/learningAssetMark";
import { findMark, MARKS_DESCRIPTION } from "./markLogic";
import { useMarksContext } from "./marksContext";
import MarkSplitButton from "./MarkSplitButton";

const MARKS_ROW_SELECTOR = "[data-marks-row]";
const MENU_ITEM_SELECTOR = "[data-menu-item]:not([data-disabled])";

// Left/right moves within the marks row; up/down continues through the rest of the menu.
const moveWithinRow = createScopedKeydownHandler({
	parentSelector: MARKS_ROW_SELECTOR,
	siblingSelector: MENU_ITEM_SELECTOR,
	activateOnFocus: false,
	loop: true,
	orientation: "horizontal",
});
const moveThroughMenu = createScopedKeydownHandler({
	parentSelector: "[data-menu-dropdown]",
	siblingSelector: MENU_ITEM_SELECTOR,
	activateOnFocus: false,
	loop: true,
	orientation: "vertical",
});
function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
	if (event.key === "ArrowLeft" || event.key === "ArrowRight")
		moveWithinRow(event);
	else moveThroughMenu(event);
}

/** A slot's split button, running its command and closing the menu like a `Menu.Item`. */
function MenuMarkButton({ slot }: { slot: MarkSlot }) {
	const { marks, progressOf } = useMarksContext();
	const runCommand = useRunCommand();
	const menu = useMenuContext();
	const mark = findMark(marks, slot);

	return (
		<MarkSplitButton
			slot={slot}
			isSet={!!mark}
			progress={mark ? progressOf(mark.anchor) : null}
			size="compact-sm"
			menuItem={{ onKeyDown: handleKeyDown }}
			onRun={command => {
				runCommand(command);
				if (menu.closeOnItemClick !== false) menu.closeDropdown();
			}}
		/>
	);
}

/** The three mark slots under their heading, shown below the read point items in a learning asset's right-click menu. */
export default function MarksMenuRow() {
	return (
		<Stack gap="xs" px="sm" py="xs">
			{/* Its icon sits where the items' icons do, level with the label above what marks are for. */}
			<Group gap="xs" wrap="nowrap" align="flex-start">
				<Group
					fz="sm"
					h="calc(var(--mantine-font-size-sm) * var(--mantine-line-height-sm))"
					style={{ flexShrink: 0 }}>
					<MarkIcon />
				</Group>
				<Stack gap={0}>
					<Text size="sm" fw={500}>
						Marks
					</Text>
					<Text size="xs" c="dimmed">
						{MARKS_DESCRIPTION}
					</Text>
				</Stack>
			</Group>
			<Group gap="sm" wrap="nowrap" data-marks-row>
				{MARK_SLOTS.map(slot => (
					<MenuMarkButton key={slot} slot={slot} />
				))}
			</Group>
		</Stack>
	);
}
