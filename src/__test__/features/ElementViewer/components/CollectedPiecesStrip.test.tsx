import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { addListener } from "@reduxjs/toolkit";
import CollectedPiecesStrip from "../../../../features/ElementViewer/components/CollectedPiecesStrip";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";
import { setupStore } from "../../../../stores/store";
import { pieceCollected } from "../../../../stores/collectedPieces/collectedPiecesReducer";
import { selectCollectedPieces } from "../../../../stores/collectedPieces/collectedPiecesSelectors";
import { runReadingCommand } from "../../../../commands/readingCommands";
import { CollectedPiece } from "../../../../types/elements/collectedPiece";

function makePiece(id: string): CollectedPiece {
	return {
		id,
		preview: `Piece ${id}`,
		content: "",
		source: {
			kind: "text",
			seq: 0,
			start: 0,
			end: 1,
			text: id,
			before: "",
			after: "",
		},
	};
}

function renderStrip(...ids: string[]) {
	const store = setupStore();
	for (const id of ids) store.dispatch(pieceCollected(makePiece(id)));
	return {
		...renderWithProviders(<CollectedPiecesStrip />, { store }),
		store,
	};
}

function pieceIds(store: ReturnType<typeof setupStore>) {
	return selectCollectedPieces(store.getState()).map(({ id }) => id);
}

describe("CollectedPiecesStrip", () => {
	beforeEach(() => localStorage.clear());

	it("Should show nothing when no pieces are collected", () => {
		// Arrange & Act

		renderStrip();

		// Assert

		expect(screen.queryByText(/pieces?$/)).toBeNull();
		expect(
			screen.queryByRole("button", { name: /Create extract/ }),
		).toBeNull();
	});

	it("Should show how many pieces are collected with the list closed when it opens first", () => {
		// Arrange & Act

		renderStrip("a", "b");

		// Assert

		expect(screen.getByText("2 pieces")).toBeInTheDocument();
		expect(screen.queryByRole("list")).toBeNull();
	});

	it("Should keep the list open for the next menu when it was opened", async () => {
		// Arrange

		const user = userEvent.setup();
		const { unmount } = renderStrip("a");
		await user.click(screen.getByText("1 piece"));
		unmount();

		// Act

		renderStrip("a");
		await act(async () => {});

		// Assert

		expect(
			screen.getByRole("list", { name: "Collected pieces" }),
		).toBeInTheDocument();
	});

	it("Should remove a piece when its remove button is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store } = renderStrip("a", "b");
		await user.click(screen.getByText("2 pieces"));

		// Act

		await user.click(
			screen.getAllByRole("button", { name: "Remove piece" })[0],
		);

		// Assert

		expect(pieceIds(store)).toEqual(["b"]);
	});

	it("Should move a piece up when its move up button is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store } = renderStrip("a", "b");
		await user.click(screen.getByText("2 pieces"));

		// Act

		await user.click(screen.getAllByRole("button", { name: "Move up" })[1]);

		// Assert

		expect(pieceIds(store)).toEqual(["b", "a"]);
	});

	it("Should disable moving past the ends when the list is open", async () => {
		// Arrange

		const user = userEvent.setup();
		renderStrip("a", "b");

		// Act

		await user.click(screen.getByText("2 pieces"));

		// Assert

		expect(
			screen.getAllByRole("button", { name: "Move up" })[0],
		).toHaveAttribute("aria-disabled", "true");
		expect(
			screen.getAllByRole("button", { name: "Move down" })[1],
		).toHaveAttribute("aria-disabled", "true");
	});

	it("Should leave the order as it is when a disabled move button is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store } = renderStrip("a", "b");
		await user.click(screen.getByText("2 pieces"));

		// Act

		await user.click(screen.getAllByRole("button", { name: "Move up" })[0]);

		// Assert

		expect(pieceIds(store)).toEqual(["a", "b"]);
	});

	it.each([
		{
			scenario: "a disabled move button",
			target: () => screen.getAllByRole("button", { name: "Move up" })[0],
		},
		{
			scenario: "the space around a piece",
			target: () => screen.getAllByRole("listitem")[0],
		},
		{
			scenario: "the gap between pieces",
			target: () => screen.getByRole("list"),
		},
	])(
		"Should leave the focus in the editor when $scenario is pressed",
		async ({ target }) => {
			// Arrange

			const user = userEvent.setup();
			renderStrip("a", "b");
			await user.click(screen.getByText("2 pieces"));
			const editor = document.createElement("textarea");
			document.body.append(editor);
			editor.focus();

			// Act

			await user.click(target());

			// Assert

			expect(editor).toHaveFocus();
			editor.remove();
		},
	);

	it("Should ask to create the extract when Create extract is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store } = renderStrip("a");
		const requested = vi.fn();
		store.dispatch(
			addListener({
				actionCreator: runReadingCommand,
				effect: requested,
			}),
		);

		// Act

		await user.click(
			screen.getByRole("button", { name: /Create extract/ }),
		);

		// Assert

		expect(requested).toHaveBeenCalledWith(
			runReadingCommand({ type: "create-collected-extract" }),
			expect.anything(),
		);
	});

	it("Should ask to show a piece in its source when its text is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store } = renderStrip("a");
		await user.click(screen.getByText("1 piece"));
		const requested = vi.fn();
		store.dispatch(
			addListener({
				actionCreator: runReadingCommand,
				effect: requested,
			}),
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Piece a" }));

		// Assert

		expect(requested).toHaveBeenCalledWith(
			runReadingCommand({ type: "reveal-collected-piece", pieceId: "a" }),
			expect.anything(),
		);
	});

	it.each([
		{ ctrlKey: false, reaches: 0, scenario: "the list is scrolled" },
		{ ctrlKey: true, reaches: 1, scenario: "Ctrl is held to zoom" },
	])(
		"Should pass the wheel on to the page $reaches times when $scenario",
		async ({ ctrlKey, reaches }) => {
			// Arrange

			const user = userEvent.setup();
			const { container } = renderStrip("a");
			await user.click(screen.getByText("1 piece"));
			const onPageWheel = vi.fn();
			container.addEventListener("wheel", onPageWheel);

			// Act

			fireEvent.wheel(screen.getByText("Piece a"), {
				deltaY: 10,
				ctrlKey,
			});

			// Assert

			expect(onPageWheel).toHaveBeenCalledTimes(reaches);
		},
	);

	it("Should focus the next piece when a focused one is removed with the keyboard", async () => {
		// Arrange

		const user = userEvent.setup();
		renderStrip("a", "b");
		await user.click(screen.getByText("2 pieces"));
		screen.getAllByRole("button", { name: "Remove piece" })[0].focus();

		// Act

		await user.keyboard("{Enter}");

		// Assert

		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Piece b" }),
			).toHaveFocus(),
		);
	});
});
