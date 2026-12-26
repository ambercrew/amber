import { StrictMode, useEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import {
	Link,
	MemoryRouter,
	NavigateFunction,
	useNavigate,
} from "react-router";
import { describe, expect, it, vi } from "vitest";
import SourceRevealProvider from "../../../../../../features/ElementViewer/LearningAssetView/plugins/sourceReveal/SourceRevealProvider";
import {
	ReaderCore,
	ReaderCoreContext,
} from "../../../../../../features/ElementViewer/LearningAssetView/core/readerCoreContext";
import { findLearningAssetHighlights } from "../../../../../../api/elements/api/elementsApi";
import { ReadingPosition } from "../../../../../../types/elements/readingPosition";
import {
	blockNavigationState,
	spotNavigationState,
} from "../../../../../../types/elements/spotNavigationState";

vi.mock(import("../../../../../../api/elements/api/elementsApi"));

function tree(navigate: ReaderCore["navigate"]) {
	const core = { learningAssetId: "asset-1", navigate } as ReaderCore;
	return (
		<StrictMode>
			<MemoryRouter
				initialEntries={[
					{ pathname: "/", state: spotNavigationState("card-1") },
				]}>
				<ReaderCoreContext value={core}>
					<SourceRevealProvider />
				</ReaderCoreContext>
			</MemoryRouter>
		</StrictMode>
	);
}

describe("SourceRevealProvider", () => {
	it("Should scroll to the highlight's split when navigate changes while the lookup runs", async () => {
		// Arrange

		let resolve: (positions: ReadingPosition[]) => void = () => {};
		vi.mocked(findLearningAssetHighlights).mockReturnValue(
			new Promise(r => (resolve = r)),
		);
		const firstNavigate = vi.fn();
		const latestNavigate = vi.fn();
		const { rerender } = render(tree(firstNavigate));
		rerender(tree(latestNavigate));

		// Act

		await act(async () =>
			resolve([
				{ split: 3, block: 7 },
				{ split: 5, block: 0 },
			]),
		);

		// Assert

		expect(findLearningAssetHighlights).toHaveBeenCalledWith(
			"asset-1",
			"card-1",
		);
		expect(latestNavigate).toHaveBeenCalledWith(3, expect.any(Function));
		expect(firstNavigate).not.toHaveBeenCalled();
	});

	it("Should not reveal the highlight again when going back to the entry it opened at", async () => {
		// Arrange

		vi.mocked(findLearningAssetHighlights).mockResolvedValue([
			{ split: 3, block: 7 },
		]);
		let history: NavigateFunction = () => {};
		function HistoryProbe() {
			const navigate = useNavigate();
			useEffect(() => {
				history = navigate;
			}, [navigate]);
			return null;
		}
		const navigate = vi.fn();
		const core = {
			learningAssetId: "asset-1",
			navigate,
		} as unknown as ReaderCore;
		render(
			<MemoryRouter
				initialEntries={[
					{ pathname: "/", state: spotNavigationState("card-1") },
				]}>
				<ReaderCoreContext value={core}>
					<SourceRevealProvider />
					<HistoryProbe />
				</ReaderCoreContext>
			</MemoryRouter>,
		);
		await act(async () => {});
		await act(async () => void history("/"));
		vi.clearAllMocks();

		// Act

		await act(async () => void history(-1));

		// Assert

		expect(findLearningAssetHighlights).not.toHaveBeenCalled();
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should scroll to the block's split when opened at a block, again on each new navigation", async () => {
		// Arrange

		const land = vi.fn();
		const core = {
			learningAssetId: "asset-1",
			splits: [
				{ seq: 0, charCount: 10, blockCount: 5 },
				{ seq: 1, charCount: 10, blockCount: 3 },
			],
			navigate: land,
		} as unknown as ReaderCore;
		const state = blockNavigationState(6);
		render(
			<StrictMode>
				<MemoryRouter initialEntries={[{ pathname: "/", state }]}>
					<ReaderCoreContext value={core}>
						<SourceRevealProvider />
					</ReaderCoreContext>
					<Link to="/" state={state}>
						Again
					</Link>
				</MemoryRouter>
			</StrictMode>,
		);
		const opening = land.mock.calls.map(([seq]) => seq as number);

		// Act

		await act(async () => screen.getByText("Again").click());

		// Assert

		expect(opening).toEqual([1]);
		expect(land).toHaveBeenCalledTimes(2);
	});
});
