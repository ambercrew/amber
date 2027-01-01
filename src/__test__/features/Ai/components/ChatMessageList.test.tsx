import { fireEvent, screen } from "@testing-library/react";
import { Range, Virtualizer } from "@tanstack/react-virtual";
import ChatMessageList from "../../../../features/Ai/components/ChatMessageList";
import { DisplayMessage } from "../../../../features/Ai/utils/buildDisplayMessages";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

// The shared mock mounts every message, and these tests are about the ones that aren't.
const visible = vi.hoisted(() => ({
	startIndex: 0,
	endIndex: 0,
	scrollEndThreshold: 0,
}));

type ObserveOffset = (
	virtualizer: Virtualizer<HTMLElement, Element>,
	onOffset: (offset: number, isScrolling: boolean) => void,
) => void;

const observed = vi.hoisted(() => ({
	observeElementOffset: undefined as ObserveOffset | undefined,
}));

vi.mock("@tanstack/react-virtual", async importOriginal => ({
	...(await importOriginal<typeof import("@tanstack/react-virtual")>()),
	useVirtualizer: ({
		count,
		rangeExtractor,
		scrollEndThreshold,
		observeElementOffset,
	}: {
		count: number;
		rangeExtractor: (range: Range) => number[];
		scrollEndThreshold: number;
		observeElementOffset: ObserveOffset;
	}) => {
		observed.observeElementOffset = observeElementOffset;
		visible.scrollEndThreshold = scrollEndThreshold;
		return {
			getVirtualItems: () =>
				rangeExtractor({ ...visible, overscan: 0, count }).map(
					index => ({
						index,
						key: index,
						start: 0,
					}),
				),
			getTotalSize: () => 0,
			measureElement: () => undefined,
			scrollToEnd: () => undefined,
		};
	},
}));

function makeCall(status: "pending" | "approved"): DisplayMessage {
	return {
		id: `call-${status}`,
		content: {
			type: "toolCall",
			value: { id: status, name: "create_card", arguments: {} },
		},
		approval: { messageId: status, status, markdown: `The ${status} card` },
	};
}

function makeMessage(id: string): DisplayMessage {
	return { id, content: { type: "human", value: `message ${id}` } };
}

function showOnly(index: number) {
	visible.startIndex = index;
	visible.endIndex = index;
}

/** The scrolling part, scrolled to its end, with the sizes jsdom doesn't give it. */
function getViewportAtEnd(container: HTMLElement) {
	const viewport = container.querySelector<HTMLElement>(
		"[style*='overflow-y']",
	)!;
	Object.defineProperty(viewport, "scrollHeight", { value: 1000 });
	Object.defineProperty(viewport, "clientHeight", { value: 200 });
	fireEvent.scroll(viewport, { target: { scrollTop: 800 } });
	return viewport;
}

function isLatestOffered() {
	return (
		screen.queryByRole("button", { name: "Go to the latest message" }) !==
		null
	);
}

function openMenuItem(name: string) {
	fireEvent.click(screen.getByRole("button", { name: "More actions" }));
	fireEvent.click(screen.getByRole("menuitem", { name }));
}

describe("ChatMessageList", () => {
	it("Should mount only the messages in view when others are scrolled away", () => {
		// Arrange

		showOnly(1);
		const messages = [
			makeMessage("1"),
			makeMessage("2"),
			makeCall("approved"),
		];

		// Act

		const { getByText, queryByText } = renderWithProviders(
			<ChatMessageList messages={messages} />,
		);

		// Assert

		expect(getByText("message 2")).toBeInTheDocument();
		expect(queryByText("message 1")).not.toBeInTheDocument();
		expect(queryByText("The approved card")).not.toBeInTheDocument();
	});

	it.each([
		["at its end when it's long", 1000, 800],
		["at its start when it fits", 200, 0],
	])(
		"Should say without being scrolled that the chat opened %s",
		(_, scrollHeight, expected) => {
			// Arrange

			showOnly(0);
			renderWithProviders(
				<ChatMessageList messages={[makeMessage("1")]} />,
			);
			let scrollTop = 0;
			const viewport = Object.defineProperties(
				document.createElement("div"),
				{
					scrollHeight: { value: scrollHeight },
					// Stops at the end, as in a browser.
					scrollTop: {
						get: () => scrollTop,
						set: (top: number) => {
							scrollTop = Math.min(top, scrollHeight - 200);
						},
					},
				},
			);
			const onOffset = vi.fn();

			// Act

			observed.observeElementOffset?.(
				{
					scrollElement: viewport,
					targetWindow: window,
					options: {},
				} as unknown as Virtualizer<HTMLElement, Element>,
				onOffset,
			);

			// Assert

			expect(onOffset).toHaveBeenCalledExactlyOnceWith(expected, false);
		},
	);

	it("Should keep what's written on a card awaiting approval when it's scrolled away", () => {
		// Arrange

		showOnly(0);
		const messages = [makeCall("pending"), makeMessage("2")];
		const list = (
			<ChatMessageList messages={messages} onAskForChanges={vi.fn()} />
		);
		const { getByLabelText, rerender } = renderWithProviders(list);
		openMenuItem("Reject and say what to change");
		fireEvent.change(getByLabelText("What should change?"), {
			target: { value: "Shorter" },
		});
		fireEvent.blur(getByLabelText("What should change?"));

		// Act

		showOnly(1);
		rerender(
			<ChatMessageList
				messages={[...messages]}
				onAskForChanges={vi.fn()}
			/>,
		);

		// Assert

		expect(getByLabelText("What should change?")).toHaveValue("Shorter");
	});

	it("Should offer to go to the latest message only when scrolled away from it", () => {
		// Arrange

		showOnly(0);
		const { container } = renderWithProviders(
			<ChatMessageList messages={[makeMessage("1")]} />,
		);
		const viewport = getViewportAtEnd(container);

		// Act

		fireEvent.scroll(viewport, { target: { scrollTop: 100 } });
		const whenAway = isLatestOffered();
		fireEvent.scroll(viewport, { target: { scrollTop: 800 } });
		const whenAtEnd = isLatestOffered();

		// Assert

		expect(whenAway).toBe(true);
		expect(whenAtEnd).toBe(false);
	});

	it.each([
		[true, 0],
		[false, 70],
	])(
		"Should only stop following when scrolled up a little if a reply is being written (isBusy %s)",
		(isBusy, expected) => {
			// Arrange

			showOnly(0);
			const { container } = renderWithProviders(
				<ChatMessageList
					messages={[makeMessage("1")]}
					isBusy={isBusy}
				/>,
			);
			const viewport = getViewportAtEnd(container);

			// Act

			fireEvent.wheel(viewport, { deltaY: -20 });
			fireEvent.scroll(viewport, { target: { scrollTop: 780 } });

			// Assert

			expect(visible.scrollEndThreshold).toBe(expected);
			expect(isLatestOffered()).toBe(isBusy);
		},
	);

	it.each([
		["ArrowUp", false, 0],
		["PageUp", false, 0],
		["Home", false, 0],
		[" ", true, 0],
		[" ", false, 70],
		["ArrowDown", false, 70],
	])(
		"Should only stop following a reply when the key pressed scrolls up (%s, shift %s)",
		(key, shiftKey, expected) => {
			// Arrange

			showOnly(0);
			const { container } = renderWithProviders(
				<ChatMessageList messages={[makeMessage("1")]} isBusy />,
			);
			const viewport = getViewportAtEnd(container);

			// Act

			fireEvent.keyDown(viewport, { key, shiftKey });

			// Assert

			expect(visible.scrollEndThreshold).toBe(expected);
		},
	);

	it.each([
		["the scrollbar is dragged", true, 0],
		["the list moves up by itself", false, 70],
	])(
		"Should follow a reply or not when %s up a little",
		(_, isScrollbarHeld, expected) => {
			// Arrange

			showOnly(0);
			const { container } = renderWithProviders(
				<ChatMessageList messages={[makeMessage("1")]} isBusy />,
			);
			const viewport = getViewportAtEnd(container);

			// Act

			if (isScrollbarHeld) fireEvent.pointerDown(viewport);
			fireEvent.scroll(viewport, { target: { scrollTop: 780 } });

			// Assert

			expect(visible.scrollEndThreshold).toBe(expected);
		},
	);
});
