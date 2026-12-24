import ViewedBlocksProvider from "../../../../../../features/ElementViewer/LearningAssetView/plugins/viewedBlocks/ViewedBlocksProvider";
import {
	ReaderCore,
	ReaderCoreContext,
} from "../../../../../../features/ElementViewer/LearningAssetView/core/readerCoreContext";
import { measureViewedBlocks } from "../../../../../../features/Ai/utils/measureViewedBlocks";
import { renderWithProviders } from "../../../../../test-utils/renderWithProviders";

const VIEWED = {
	first: { split: 1, block: 4 },
	last: { split: 2, block: 0 },
};

function renderProvider(restored: boolean) {
	const core = {
		learningAssetId: "asset-1",
		restoredRef: { current: restored },
		anchors: { visibleBlocks: () => VIEWED },
	} as unknown as ReaderCore;
	return renderWithProviders(
		<ReaderCoreContext value={core}>
			<ViewedBlocksProvider />
		</ReaderCoreContext>,
	);
}

describe("ViewedBlocksProvider", () => {
	it("Should report what's on screen only for the open learning asset when asked", () => {
		// Arrange

		const { store } = renderProvider(true);

		// Act

		const actual = ["asset-1", "asset-2"].map(id =>
			store.dispatch(measureViewedBlocks({ type: "learningAsset", id })),
		);

		// Assert

		expect(actual).toEqual([VIEWED, undefined]);
	});

	it("Should report nothing when the view hasn't landed yet or was closed", () => {
		// Arrange

		const asset = { type: "learningAsset", id: "asset-1" } as const;
		const opening = renderProvider(false);
		const closed = renderProvider(true);
		closed.store.dispatch(measureViewedBlocks(asset));
		closed.unmount();

		// Act

		const actual = [opening, closed].map(({ store }) =>
			store.dispatch(measureViewedBlocks(asset)),
		);

		// Assert

		expect(actual).toEqual([undefined, undefined]);
	});
});
