import { act, renderHook } from "@testing-library/react";
import { PropsWithChildren } from "react";
import { Provider } from "react-redux";
import { Channel } from "@tauri-apps/api/core";
import useAiChats from "../../../../features/Ai/hooks/useAiChats";
import useAiStreaming from "../../../../features/Ai/hooks/useAiStreaming";
import { ElementId } from "../../../../types/elements/elementId";
import {
	generateAiChatTitle,
	getAllAiChatsSortedByDateDesc,
	getChatMessagesOrdered,
	stopAiGeneration,
	streamAiResponse,
} from "../../../../api/aiIntegration/api/aiApi";
import ChatDto from "../../../../api/aiIntegration/dto/chatDto";
import { toChatResponseDto } from "../../../../api/aiIntegration/dto/chatResponseDto";
import MessageDto from "../../../../api/aiIntegration/dto/messageDto";
import StreamLlmResponseEventDto from "../../../../api/aiIntegration/dto/streamLlmResponseEventDto";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../../../../managers/syncEventManager";
import { SAVE_FAILED } from "../../../../features/ElementViewer/utils/saveOpenEditors";
import { setupStore } from "../../../../stores/store";

vi.mock(import("../../../../api/aiIntegration/api/aiApi"));

vi.mock("@tauri-apps/api/core", () => {
	class MockChannel {
		onmessage: unknown = null;
	}

	return { Channel: MockChannel };
});

const chat1: ChatDto = { id: "chat-1", title: "Chat 1", createdDate: "date" };
const chat2: ChatDto = { id: "chat-2", title: "Chat 2", createdDate: "date" };

const message1: MessageDto = {
	id: "message-1",
	createdDate: "date",
	chatId: "chat-1",
	content: { type: "human", value: "hi" },
	contextSnippets: [],
	pictures: [],
};

// eslint-disable-next-line @typescript-eslint/no-empty-function
function noop() {}

/** Lets the open editors' save, awaited before the prompt is sent, settle. */
function flushSave() {
	return new Promise(resolve => setTimeout(resolve));
}

function getCapturedChannel() {
	const calls = vi.mocked(streamAiResponse).mock.calls;
	return calls[calls.length - 1][0] as Channel<StreamLlmResponseEventDto>;
}

function makeStore(
	snippets: { id: string; text: string }[] = [],
	pictures: string[] = [],
) {
	return setupStore({
		ai: {
			snippets,
			pictures,
			attachingPictures: 0,
			pendingPrompt: null,
			pendingPromptElementId: null,
			viewedBlocks: null,
		},
	});
}

function makeWrapper(store: ReturnType<typeof makeStore>) {
	return function Wrapper({ children }: PropsWithChildren) {
		return <Provider store={store}>{children}</Provider>;
	};
}

// `useAiStreaming` relies on state/setters owned by `useAiChats` (the same
// way `AiPanel` composes them), so tests exercise both together.
function useTestHarness() {
	const chats = useAiChats();
	const streaming = useAiStreaming({
		...chats,
		currentElementId: null,
		contextSnippets: [],
	});
	return { ...chats, ...streaming };
}

describe("useAiStreaming", () => {
	beforeEach(() => window.localStorage.clear());

	it("Should call stopAiGeneration when stopping generation", async () => {
		// Act

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			await result.current.stopGeneration();
		});

		// Assert

		expect(stopAiGeneration).toHaveBeenCalled();
	});

	it("Should set pending and streaming state synchronously when sending a prompt", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});

		// Act

		await act(async () => {
			void result.current.sendPrompt("hello");
			await Promise.resolve();
		});

		// Assert

		expect(result.current.pendingHumanText).toBe("hello");
		expect(result.current.streamingAssistantText).toBe("");
		expect(result.current.isStreaming).toBe(true);
		expect(streamAiResponse).toHaveBeenCalledWith(expect.anything(), {
			prompt: "hello",
			chatId: null,
			elementId: null,
			contextSnippets: [],
			pictures: [],
		});
	});

	it("Should forward the current element id when sending a prompt", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));
		const elementId: ElementId = {
			type: "learningAsset",
			id: "learningAsset-1",
		};

		const { result } = renderHook(
			() => {
				const chats = useAiChats();
				return {
					...chats,
					...useAiStreaming({
						...chats,
						currentElementId: elementId,
						contextSnippets: [],
					}),
				};
			},
			{ wrapper: makeWrapper(makeStore()) },
		);

		// Act

		await act(async () => {
			void result.current.sendPrompt("hello");
			await flushSave();
		});

		// Assert

		expect(streamAiResponse).toHaveBeenCalledWith(expect.anything(), {
			prompt: "hello",
			chatId: null,
			elementId,
			contextSnippets: [],
			pictures: [],
		});
	});

	it("Should forward the prompt's own element instead of the open one when a prompt is about another element", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));
		const openElement: ElementId = { type: "card", id: "next-card" };
		const leech: ElementId = { type: "card", id: "leech-card" };

		const { result } = renderHook(
			() => {
				const chats = useAiChats();
				return {
					...chats,
					...useAiStreaming({
						...chats,
						currentElementId: openElement,
						contextSnippets: [],
					}),
				};
			},
			{ wrapper: makeWrapper(makeStore()) },
		);

		// Act

		await act(async () => {
			void result.current.sendPrompt("rewrite it", leech);
			await flushSave();
		});

		// Assert

		expect(streamAiResponse).toHaveBeenCalledWith(expect.anything(), {
			prompt: "rewrite it",
			chatId: null,
			elementId: leech,
			contextSnippets: [],
			pictures: [],
		});
	});

	it("Should forward context snippets when sending a prompt", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));

		const { result } = renderHook(
			() => {
				const chats = useAiChats();
				return {
					...chats,
					...useAiStreaming({
						...chats,
						currentElementId: null,
						contextSnippets: [
							"Selected text one",
							"Selected text two",
						],
					}),
				};
			},
			{ wrapper: makeWrapper(makeStore()) },
		);

		// Act

		await act(async () => {
			void result.current.sendPrompt("hello");
			await Promise.resolve();
		});

		// Assert

		expect(streamAiResponse).toHaveBeenCalledWith(expect.anything(), {
			prompt: "hello",
			chatId: null,
			elementId: null,
			contextSnippets: ["Selected text one", "Selected text two"],
			pictures: [],
		});
	});

	it("Should clear ai context snippets once a prompt finishes without error", async () => {
		// Arrange

		let resolveStream: () => void = noop;
		vi.mocked(streamAiResponse).mockImplementation(
			() =>
				new Promise(resolve => {
					resolveStream = resolve;
				}),
		);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);
		const store = makeStore([{ id: "snippet-1", text: "Selected text" }]);

		const { result } = renderHook(
			() => {
				const chats = useAiChats();
				return {
					...chats,
					...useAiStreaming({
						...chats,
						currentElementId: null,
						contextSnippets: ["Selected text"],
					}),
				};
			},
			{ wrapper: makeWrapper(store) },
		);

		let sendPromise!: Promise<void>;
		await act(async () => {
			sendPromise = result.current.sendPrompt("hello");
			await Promise.resolve();
		});

		// Act

		await act(async () => {
			resolveStream();
			await sendPromise;
		});

		// Assert

		expect(store.getState().ai.snippets).toEqual([]);
	});

	it("Should keep ai context snippets when a prompt errors", async () => {
		// Arrange

		let resolveStream: () => void = noop;
		vi.mocked(streamAiResponse).mockImplementation(
			() =>
				new Promise(resolve => {
					resolveStream = resolve;
				}),
		);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);
		const snippet = { id: "snippet-1", text: "Selected text" };
		const store = makeStore([snippet]);

		const { result } = renderHook(
			() => {
				const chats = useAiChats();
				return {
					...chats,
					...useAiStreaming({
						...chats,
						currentElementId: null,
						contextSnippets: ["Selected text"],
					}),
				};
			},
			{ wrapper: makeWrapper(store) },
		);

		let sendPromise!: Promise<void>;
		await act(async () => {
			sendPromise = result.current.sendPrompt("hello");
			await Promise.resolve();
		});
		const channel = getCapturedChannel();
		act(() => {
			channel.onmessage({ event: "error", data: "Something went wrong" });
		});

		// Act

		await act(async () => {
			resolveStream();
			await sendPromise;
		});

		// Assert

		expect(store.getState().ai.snippets).toEqual([snippet]);
	});

	it("Should append inProgress chunks to streamingAssistantText as they arrive", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			void result.current.sendPrompt("hello");
			await Promise.resolve();
		});
		const channel = getCapturedChannel();
		act(() => {
			channel.onmessage({ event: "createdChat", data: chat1 });
		});

		// Act

		act(() => {
			channel.onmessage({
				event: "inProgress",
				data: { chatId: "chat-1", text: "Hi" },
			});
		});
		act(() => {
			channel.onmessage({
				event: "inProgress",
				data: { chatId: "chat-1", text: " there" },
			});
		});

		// Assert

		expect(result.current.streamingAssistantText).toBe("Hi there");
	});

	it("Should keep text above a tool call when it was written before it", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);
		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			void result.current.sendPrompt("hello");
			await Promise.resolve();
		});
		const channel = getCapturedChannel();

		// Act

		act(() => {
			channel.onmessage({ event: "createdChat", data: chat1 });
			channel.onmessage({
				event: "inProgress",
				data: { chatId: "chat-1", text: "Looking it up." },
			});
			channel.onmessage({
				event: "toolCall",
				data: {
					chatId: "chat-1",
					toolCall: {
						id: "tc-1",
						name: "search_documents",
						arguments: {},
					},
					messageId: "message-tc-1",
				},
			});
			channel.onmessage({
				event: "inProgress",
				data: { chatId: "chat-1", text: "Found it." },
			});
		});

		// Assert

		expect(
			result.current.streamingToolMessages.map(m => m.content.type),
		).toEqual(["assistant", "toolCall"]);
		expect(result.current.streamingToolMessages[0].content.value).toBe(
			"Looking it up.",
		);
		expect(result.current.streamingAssistantText).toBe("Found it.");
	});

	it("Should show the generated title when the reply to a new chat's first prompt ends", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(channel => {
			channel.onmessage({ event: "createdChat", data: chat1 });
			return Promise.resolve();
		});
		vi.mocked(getChatMessagesOrdered).mockResolvedValue([message1]);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([
			toChatResponseDto(chat1),
		]);
		vi.mocked(generateAiChatTitle).mockResolvedValueOnce("Better title");
		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});

		// Act

		await act(async () => {
			await result.current.sendPrompt("hello");
		});

		// Assert

		expect(generateAiChatTitle).toHaveBeenCalledWith("chat-1");
		expect(result.current.chats[0].title).toBe("Better title");
	});

	it("Should title the new chat when another chat was opened while its reply streamed", async () => {
		// Arrange

		let resolveStream: () => void = noop;
		vi.mocked(streamAiResponse).mockImplementation(
			() =>
				new Promise(resolve => {
					resolveStream = resolve;
				}),
		);
		vi.mocked(getChatMessagesOrdered).mockResolvedValue([]);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);
		vi.mocked(generateAiChatTitle).mockClear();
		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		let sendPromise!: Promise<void>;
		await act(async () => {
			sendPromise = result.current.sendPrompt("hello");
			await Promise.resolve();
		});
		act(() => {
			getCapturedChannel().onmessage({
				event: "createdChat",
				data: chat1,
			});
		});
		await act(async () => {
			await result.current.openChat("chat-2");
		});

		// Act

		await act(async () => {
			resolveStream();
			await sendPromise;
		});

		// Assert

		expect(generateAiChatTitle).toHaveBeenCalledExactlyOnceWith("chat-1");
	});

	it("Should surface toolCall and toolResult events in streamingToolMessages as they arrive", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			void result.current.sendPrompt("hello");
			await Promise.resolve();
		});
		const channel = getCapturedChannel();
		act(() => {
			channel.onmessage({ event: "createdChat", data: chat1 });
		});

		// Act

		act(() => {
			channel.onmessage({
				event: "toolCall",
				data: {
					chatId: "chat-1",
					toolCall: {
						id: "tc-1",
						name: "search_documents",
						arguments: { query: "test" },
					},
					messageId: "message-tc-1",
				},
			});
		});
		act(() => {
			channel.onmessage({
				event: "toolResult",
				data: {
					chatId: "chat-1",
					toolResult: { id: "tc-1", text: "Found nothing" },
				},
			});
		});

		// Assert

		expect(result.current.streamingToolMessages).toEqual([
			{
				id: "streaming-tool-call-tc-1",
				messageId: "message-tc-1",
				content: {
					type: "toolCall",
					value: {
						id: "tc-1",
						name: "search_documents",
						arguments: { query: "test" },
					},
				},
			},
			{
				id: "streaming-tool-result-tc-1",
				content: {
					type: "toolResult",
					value: { id: "tc-1", text: "Found nothing" },
				},
			},
		]);
	});

	it("Should leave the attached snippets alone when a prompt is sent without them", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockResolvedValue(undefined);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);
		const snippet = { id: "snippet-1", text: "Selected text" };
		const store = makeStore([snippet]);
		const { result } = renderHook(
			() => {
				const chats = useAiChats();
				return useAiStreaming({
					...chats,
					currentElementId: null,
					contextSnippets: ["Selected text"],
				});
			},
			{ wrapper: makeWrapper(store) },
		);

		// Act

		await act(() => result.current.sendPrompt("shorter", null, false));

		// Assert

		expect(streamAiResponse).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({ contextSnippets: [] }),
		);
		expect(store.getState().ai.snippets).toEqual([snippet]);
	});

	it("Should keep the element a prompt was about when sending it fails", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockRejectedValue("Unreachable");
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);
		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		const element = { type: "card", id: "card-1" } as const;

		// Act

		await act(() => result.current.sendPrompt("shorter", element, false));
		const kept = result.current.failedElementId;
		await act(() => result.current.sendPrompt("hello"));

		// Assert

		expect(kept).toEqual(element);
		expect(result.current.failedElementId).toBeUndefined();
	});

	it("Should keep the open chat's messages when the prompt was for the chat left just before", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockResolvedValue(undefined);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);
		vi.mocked(getChatMessagesOrdered).mockImplementation(id =>
			Promise.resolve([{ ...message1, id: `of-${id}`, chatId: id }]),
		);
		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(() => result.current.openChat("chat-1"));
		const sendToFirst = result.current.sendPrompt;
		await act(() => result.current.openChat("chat-2"));

		// Act

		await act(() => sendToFirst("shorter", null, false));

		// Assert

		expect(streamAiResponse).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({ chatId: "chat-1" }),
		);
		expect(result.current.selectedChatId).toBe("chat-2");
		expect(result.current.messages.map(m => m.id)).toEqual(["of-chat-2"]);
	});

	it("Should hide pendingHumanText and streamingAssistantText when the user switches to a different chat", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([
			toChatResponseDto(chat1),
			toChatResponseDto(chat2),
		]);
		vi.mocked(getChatMessagesOrdered).mockResolvedValue([]);

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			await result.current.openChat("chat-1");
		});
		await act(async () => {
			void result.current.sendPrompt("hello");
			await Promise.resolve();
		});
		const channel = getCapturedChannel();
		act(() => {
			channel.onmessage({
				event: "inProgress",
				data: { chatId: "chat-1", text: "Hi" },
			});
		});

		// Act

		await act(async () => {
			await result.current.openChat("chat-2");
		});

		// Assert

		expect(result.current.pendingHumanText).toBeNull();
		expect(result.current.streamingAssistantText).toBeNull();
	});

	it("Should select the newly created chat and prepend it to the chat list on createdChat", async () => {
		// Arrange

		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([
			toChatResponseDto(chat1),
		]);
		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			await result.current.refreshChats();
		});
		await act(async () => {
			void result.current.sendPrompt("hello");
			await Promise.resolve();
		});
		const channel = getCapturedChannel();

		// Act

		act(() => {
			channel.onmessage({ event: "createdChat", data: chat2 });
		});

		// Assert

		expect(result.current.selectedChatId).toBe("chat-2");
		expect(result.current.chats).toEqual([
			toChatResponseDto(chat2),
			toChatResponseDto(chat1),
		]);
	});

	it("Should set streamError when an error event is received", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			void result.current.sendPrompt("hello");
			await Promise.resolve();
		});
		const channel = getCapturedChannel();

		// Act

		act(() => {
			channel.onmessage({
				event: "error",
				data: "Something went wrong",
			});
		});

		// Assert

		expect(result.current.streamError).toBe("Something went wrong");
	});

	it.each([
		[false, "hello"],
		[true, null],
	])(
		"Should give the failed prompt back only when no tool call saved it (saved: %j)",
		async (isSaved, expected) => {
			// Arrange

			vi.mocked(streamAiResponse).mockImplementation(async channel => {
				if (isSaved)
					channel.onmessage({
						event: "toolCall",
						data: {
							chatId: "chat-1",
							messageId: "message-1",
							toolCall: {
								id: "call-1",
								name: "search_library",
								arguments: {},
							},
						},
					});
				channel.onmessage({ event: "error", data: "Boom" });
				await Promise.resolve();
			});
			const { result } = renderHook(() => useTestHarness(), {
				wrapper: makeWrapper(makeStore()),
			});

			// Act

			await act(() => result.current.sendPrompt("hello"));

			// Assert

			expect(result.current.streamError).toBe("Boom");
			expect(result.current.failedPrompt).toBe(expected);
		},
	);

	it("Should clear streamError when starting a new prompt", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(() => new Promise(noop));

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			void result.current.sendPrompt("hello");
			await Promise.resolve();
		});
		let channel = getCapturedChannel();
		act(() => {
			channel.onmessage({ event: "error", data: "Boom" });
		});
		expect(result.current.streamError).toBe("Boom");

		// Act

		await act(async () => {
			void result.current.sendPrompt("hello again");
			await Promise.resolve();
		});
		channel = getCapturedChannel();

		// Assert

		expect(result.current.streamError).toBeNull();
	});

	it("Should reset streaming state and refresh messages and chats once the stream finishes", async () => {
		// Arrange

		let resolveStream: () => void = noop;
		vi.mocked(streamAiResponse).mockImplementation(
			() =>
				new Promise(resolve => {
					resolveStream = resolve;
				}),
		);
		vi.mocked(getChatMessagesOrdered).mockResolvedValue([message1]);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([
			toChatResponseDto(chat1),
		]);

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		let sendPromise!: Promise<void>;
		await act(async () => {
			sendPromise = result.current.sendPrompt("hello");
			await Promise.resolve();
		});
		const channel = getCapturedChannel();
		act(() => {
			channel.onmessage({ event: "createdChat", data: chat1 });
		});

		// Act

		await act(async () => {
			resolveStream();
			await sendPromise;
		});

		// Assert

		expect(result.current.isStreaming).toBe(false);
		expect(result.current.pendingHumanText).toBeNull();
		expect(result.current.streamingAssistantText).toBeNull();
		expect(getChatMessagesOrdered).toHaveBeenCalledWith("chat-1");
		expect(result.current.messages).toEqual([message1]);
		expect(getAllAiChatsSortedByDateDesc).toHaveBeenCalled();
	});

	it("Should keep showing the reply when its saved messages are still loading", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockImplementation(channel => {
			channel.onmessage({ event: "createdChat", data: chat1 });
			channel.onmessage({
				event: "inProgress",
				data: { chatId: "chat-1", text: "Hi" },
			});
			return Promise.resolve();
		});
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);
		let finishLoading: (messages: MessageDto[]) => void = noop;
		vi.mocked(getChatMessagesOrdered).mockImplementation(
			() =>
				new Promise(resolve => {
					finishLoading = resolve;
				}),
		);
		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});

		// Act

		await act(async () => {
			void result.current.sendPrompt("hello");
			await flushSave();
		});
		const whileLoading = result.current.streamingAssistantText;
		await act(async () => {
			finishLoading([message1]);
			await flushSave();
		});

		// Assert

		expect(whileLoading).toBe("Hi");
		expect(result.current.streamingAssistantText).toBeNull();
		expect(result.current.messages).toEqual([message1]);
	});

	it("Should not fetch messages when the stream finishes without an active chat id", async () => {
		// Arrange

		let resolveStream: () => void = noop;
		vi.mocked(streamAiResponse).mockImplementation(
			() =>
				new Promise(resolve => {
					resolveStream = resolve;
				}),
		);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		let sendPromise!: Promise<void>;
		await act(async () => {
			sendPromise = result.current.sendPrompt("hello");
			await Promise.resolve();
		});

		// Act

		await act(async () => {
			resolveStream();
			await sendPromise;
		});

		// Assert

		expect(getChatMessagesOrdered).not.toHaveBeenCalled();
	});

	it("Should keep streaming the same chat's messages when continuing an existing chat", async () => {
		// Arrange

		vi.mocked(getChatMessagesOrdered).mockResolvedValue([]);
		let resolveStream: () => void = noop;
		vi.mocked(streamAiResponse).mockImplementation(
			() =>
				new Promise(resolve => {
					resolveStream = resolve;
				}),
		);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([
			toChatResponseDto(chat1),
		]);

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			await result.current.openChat("chat-1");
		});

		// Act

		let sendPromise!: Promise<void>;
		await act(async () => {
			sendPromise = result.current.sendPrompt("hello again");
			await Promise.resolve();
		});
		await act(async () => {
			resolveStream();
			await sendPromise;
		});

		// Assert

		expect(streamAiResponse).toHaveBeenCalledWith(expect.anything(), {
			prompt: "hello again",
			chatId: "chat-1",
			elementId: null,
			contextSnippets: [],
			pictures: [],
		});
		expect(getChatMessagesOrdered).toHaveBeenLastCalledWith("chat-1");
	});

	it("Should set errorMessage when streamAiResponse throws, while still resetting streaming state", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => undefined);
		vi.mocked(streamAiResponse).mockRejectedValue(
			new Error("Network error"),
		);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);

		// Act

		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			await result.current.sendPrompt("hello");
		});

		// Assert

		expect(result.current.errorMessage).toBe("Network error");
		expect(result.current.isStreaming).toBe(false);
		expect(result.current.pendingHumanText).toBeNull();
	});

	it("Should not send the prompt when the open editors can't be saved", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => undefined);
		vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);
		vi.mocked(streamAiResponse).mockClear();
		const failToSave = () => Promise.resolve(SAVE_FAILED);
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PreSyncStart,
			failToSave,
		);
		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});

		// Act

		await act(async () => {
			await result.current.sendPrompt("improve this", {
				type: "card",
				id: "card-1",
			});
		});
		defaultGlobalSyncEventManager.removeListener(
			ListenerType.PreSyncStart,
			failToSave,
		);

		// Assert

		expect(streamAiResponse).not.toHaveBeenCalled();
		expect(result.current.errorMessage).toContain("couldn't be saved");
		expect(result.current.failedPrompt).toBe("improve this");
	});

	it("Should clear an earlier error when sending a new prompt", async () => {
		// Arrange

		vi.mocked(getChatMessagesOrdered).mockRejectedValueOnce(
			new Error("Failed to load"),
		);
		vi.mocked(streamAiResponse).mockResolvedValue(undefined);
		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(makeStore()),
		});
		await act(async () => {
			await result.current.openChat("chat-1");
		});
		expect(result.current.errorMessage).not.toBeNull();

		// Act

		await act(async () => {
			void result.current.sendPrompt("hello");
		});

		// Assert

		expect(result.current.errorMessage).toBeNull();
	});

	it("Should put the pictures back when a prompt sent with them fails", async () => {
		// Arrange

		vi.mocked(streamAiResponse).mockRejectedValue("Model not found");
		const store = makeStore([], ["cell"]);
		const { result } = renderHook(() => useTestHarness(), {
			wrapper: makeWrapper(store),
		});

		// Act

		await act(async () => {
			await result.current.sendPrompt("");
		});

		// Assert

		expect(streamAiResponse).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({ prompt: "", pictures: ["cell"] }),
		);
		expect(store.getState().ai.pictures).toEqual(["cell"]);
	});

	it.each([
		{
			fails: false,
			expected: expect.stringContaining("refused") as string,
		},
		{ fails: true, expected: null },
	])(
		"Should say the pictures were refused when asking without them fails: $fails",
		async ({ fails, expected }) => {
			// Arrange

			vi.mocked(getAllAiChatsSortedByDateDesc).mockResolvedValue([]);
			vi.mocked(getChatMessagesOrdered).mockResolvedValue([]);
			vi.mocked(streamAiResponse).mockImplementation(channel => {
				channel.onmessage({
					event: "picturesRefused",
					data: { chatId: "chat-1" },
				});
				if (fails) channel.onmessage({ event: "error", data: "Down" });
				return Promise.resolve();
			});
			const { result } = renderHook(() => useTestHarness(), {
				wrapper: makeWrapper(makeStore()),
			});
			await act(async () => {
				await result.current.openChat("chat-1");
			});

			// Act

			await act(async () => {
				await result.current.sendPrompt("What's this?");
			});

			// Assert

			expect(result.current.picturesNotice).toEqual(expected);
		},
	);
});
