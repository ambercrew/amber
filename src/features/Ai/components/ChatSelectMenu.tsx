import { Box, Group, rem, Select, SelectProps, Text } from "@mantine/core";
import { AddIcon, SelectedIcon } from "../../../config/icons";
import ChatResponseDto from "../../../api/aiIntegration/dto/chatResponseDto";
import { useIsCoarsePointer } from "../../../hooks/useIsCoarsePointer";
import { groupChatsByDate } from "../utils/groupChatsByDate";

const NEW_CHAT_VALUE = "__new_chat__";
const ICON_SIZE = 14;
/** Fits above an open on-screen keyboard. */
const TOUCH_LIST_HEIGHT = rem(300);
const NEW_CHAT_COLOR = "var(--mantine-primary-color-filled)";

// "New chat" is an action rather than a chat, so it gets a plus icon in the primary color.
const renderOption: SelectProps["renderOption"] = ({ option, checked }) => {
	const isNewChat = option.value === NEW_CHAT_VALUE;
	return (
		<Group gap="xs" wrap="nowrap" flex={1} miw={0}>
			<Box w={ICON_SIZE} display="flex" style={{ flexShrink: 0 }}>
				{isNewChat ? (
					<AddIcon
						size={ICON_SIZE}
						weight="bold"
						color={NEW_CHAT_COLOR}
					/>
				) : (
					checked && <SelectedIcon size={ICON_SIZE} />
				)}
			</Box>
			{/* The option and this group are both flex rows, so each needs `miw={0}` to let the title shrink and truncate. */}
			<Text size="sm" truncate flex={1} miw={0}>
				{option.label}
			</Text>
		</Group>
	);
};

interface ChatSelectMenuProps {
	chats: ChatResponseDto[];
	selectedChatId: string | null;
	onSelect: (chatId: string) => void;
	onNewChat: () => void;
}

function ChatSelectMenu({
	chats,
	selectedChatId,
	onSelect,
	onNewChat,
}: ChatSelectMenuProps) {
	const coarsePointer = useIsCoarsePointer();
	// An id missing from the list (e.g. a chat deleted elsewhere) would leave the input blank.
	const isNewChat = !chats.some(chat => chat.id === selectedChatId);
	return (
		<Select
			data={[
				{ value: NEW_CHAT_VALUE, label: "New chat" },
				...groupChatsByDate(chats).map(group => ({
					group: group.label,
					items: group.chats.map(chat => ({
						value: chat.id,
						label: chat.title,
					})),
				})),
			]}
			value={isNewChat ? NEW_CHAT_VALUE : selectedChatId}
			onChange={value => {
				if (!value) return;
				if (value === NEW_CHAT_VALUE) onNewChat();
				else onSelect(value);
			}}
			renderOption={renderOption}
			// Fills the space below the input, but not on touch: tapping it closes the keyboard, which would resize it.
			floatingHeight={coarsePointer ? undefined : "viewport"}
			maxDropdownHeight={TOUCH_LIST_HEIGHT}
			// The scroll area otherwise widens to the longest title, past the dropdown.
			scrollAreaProps={{ styles: { content: { minWidth: 0 } } }}
			styles={{
				input: {
					textOverflow: "ellipsis",
					// Greyed out like a placeholder, since no chat has been picked yet.
					color: isNewChat
						? "var(--mantine-color-dimmed)"
						: undefined,
				},
			}}
			allowDeselect={false}
			style={{ flex: 1, minWidth: 0 }}
		/>
	);
}

export default ChatSelectMenu;
