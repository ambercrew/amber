import { fireEvent, screen } from "@testing-library/react";
import { AnyElementDto } from "../../../../api/elements/dto/anyElementDto";
import { setCurrentElement } from "../../../../stores/elements/elementsReducer";
import { setupStore } from "../../../../stores/store";
import ChatMessages from "../../../../features/Ai/components/ChatMessages";
import { DisplayMessage } from "../../../../features/Ai/utils/buildDisplayMessages";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";
import {
	virtualizerScrollToEnd,
	virtualizerScrollToIndex,
} from "../../../test-utils/virtualizerScrollToIndex";

function makeMessage(id: string): DisplayMessage {
	return { id, content: { type: "human", value: `message ${id}` } };
}

function renderChatMessages(
	messages: DisplayMessage[],
	chatId: string | null = "chat-1",
) {
	return renderWithProviders(
		<ChatMessages chatId={chatId} messages={messages} onAsk={vi.fn()} />,
	);
}

describe("ChatMessages", () => {
	it("Should render every message", () => {
		// Arrange

		const messages = [makeMessage("1"), makeMessage("2")];

		// Act

		const { getByText } = renderChatMessages(messages);

		// Assert

		expect(getByText("message 1")).toBeInTheDocument();
		expect(getByText("message 2")).toBeInTheDocument();
	});

	it("Should show a placeholder when there are no messages", () => {
		// Arrange

		// Act

		const { getByText } = renderChatMessages([]);

		// Assert

		expect(
			getByText("Ask a question to start a conversation."),
		).toBeInTheDocument();
	});

	it("Should open at its end when mounted", () => {
		// Arrange

		// Act

		renderChatMessages([makeMessage("1")]);

		// Assert

		expect(virtualizerScrollToEnd).toHaveBeenCalledOnce();
	});

	it("Should open at its end when switching chats", () => {
		// Arrange

		const { rerender } = renderChatMessages([makeMessage("1")], "chat-1");
		virtualizerScrollToEnd.mockClear();

		// Act

		rerender(
			<ChatMessages
				chatId="chat-2"
				messages={[makeMessage("2")]}
				onAsk={vi.fn()}
			/>,
		);

		// Assert

		expect(virtualizerScrollToEnd).toHaveBeenCalledOnce();
	});

	it("Should leave the scroll position alone when the same chat receives a new message", () => {
		// Arrange

		const { rerender } = renderChatMessages([makeMessage("1")], "chat-1");
		virtualizerScrollToEnd.mockClear();

		// Act

		rerender(
			<ChatMessages
				chatId="chat-1"
				messages={[makeMessage("1"), makeMessage("2")]}
				onAsk={vi.fn()}
			/>,
		);

		// Assert

		expect(virtualizerScrollToEnd).not.toHaveBeenCalled();
	});

	it("Should scroll to the rejected call when the message asking to change it is clicked", () => {
		// Arrange

		const call: DisplayMessage = {
			id: "call-1",
			content: {
				type: "toolCall",
				value: { id: "tc-1", name: "create_card", arguments: {} },
			},
			approval: {
				messageId: "m-1",
				status: "rejected",
				markdown: "The card",
				rejectionReason: "Shorter",
			},
		};
		const { getByRole } = renderChatMessages([
			makeMessage("1"),
			call,
			{
				...makeMessage("2"),
				rejectedCall: {
					messageId: "m-1",
					toolName: "create_card",
					text: "Why?",
				},
			},
		]);

		// Act

		fireEvent.click(
			getByRole("button", { name: "Rejected creating a card: Why?" }),
		);

		// Assert

		expect(virtualizerScrollToIndex).toHaveBeenCalledWith(1, {
			align: "center",
		});
	});

	it("Should disable an empty chat's prompts when asking would have to wait", () => {
		// Arrange

		const store = setupStore();
		store.dispatch(
			setCurrentElement({
				type: "extract",
				data: {},
			} as unknown as AnyElementDto),
		);

		// Act

		renderWithProviders(
			<ChatMessages
				chatId={null}
				messages={[]}
				isAskDisabled
				onAsk={vi.fn()}
			/>,
			{ store },
		);

		// Assert

		for (const starter of screen.getAllByRole("button"))
			expect(starter).toBeDisabled();
	});
});
