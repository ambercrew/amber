import { getElementTree } from "../../../api/elements/api/elementsApi";
import {
	deleteElementPermanently,
	emptyTrash,
	getTrash,
	restoreElement,
	trashElement,
} from "../../../api/trash/api/trashApi";
import { TrashedElementDto } from "../../../api/trash/dto/trashedElementDto";
import { clearSplitHeights } from "../../../features/ElementViewer/LearningAssetView/core/heights/splitHeightsStorage";
import {
	removeTreeNode,
	setTree,
} from "../../../stores/elements/elementsReducer";
import { RootState } from "../../../stores/store";
import {
	deleteElementPermanentlyAction,
	emptyTrashAction,
	restoreElementAction,
	trashElementAction,
} from "../../../stores/trash/trashActions";
import {
	setTrash,
	setTrashError,
	setTrashLoading,
} from "../../../stores/trash/trashReducer";

vi.mock(import("../../../api/trash/api/trashApi"));
vi.mock(import("../../../api/elements/api/elementsApi"));
vi.mock(
	import("../../../features/ElementViewer/LearningAssetView/core/heights/splitHeightsStorage"),
);

const TRASHED_LEARNING_ASSET: TrashedElementDto = {
	elementId: { type: "learningAsset", id: "learningAsset-1" },
	name: "Photosynthesis",
	trashedAt: "2026-07-01T00:00:00Z",
	descendantCount: 0,
};

const STATE = { elements: { tree: [] } } as unknown as RootState;
const getState = () => STATE;

describe("trashActions", () => {
	beforeEach(() => {
		vi.mocked(getElementTree).mockResolvedValue([]);
		vi.mocked(getTrash).mockResolvedValue([TRASHED_LEARNING_ASSET]);
	});

	it("Should remove the element from the tree without reloading it when it is trashed", async () => {
		// Arrange

		const dispatch = vi.fn();
		const elementId = { type: "folder", id: "folder-1" } as const;

		// Act

		await trashElementAction(elementId)(dispatch);

		// Assert

		expect(trashElement).toHaveBeenCalledWith(elementId);
		expect(dispatch).toHaveBeenNthCalledWith(1, setTrashLoading());
		expect(dispatch).toHaveBeenCalledWith(removeTreeNode("folder-1"));
		expect(getElementTree).not.toHaveBeenCalled();
		expect(dispatch).toHaveBeenCalledWith(
			setTrash([TRASHED_LEARNING_ASSET]),
		);
	});

	it("Should report the restore as done when only reloading the trash fails", async () => {
		// Arrange

		const dispatch = vi.fn();
		vi.mocked(getTrash).mockRejectedValue(new Error("Unavailable"));

		// Act

		const actual = await restoreElementAction({
			type: "folder",
			id: "folder-1",
		})(dispatch, getState);

		// Assert

		expect(actual).toBe(true);
		expect(dispatch).toHaveBeenCalledWith(setTrashError("Unavailable"));
	});

	it("Should still remove the element from the tree and report it trashed when fetching the trash fails", async () => {
		// Arrange

		const dispatch = vi.fn();
		const elementId = { type: "folder", id: "folder-1" } as const;
		vi.mocked(getTrash).mockRejectedValue(new Error("Unavailable"));

		// Act

		const actual = await trashElementAction(elementId)(dispatch);

		// Assert

		expect(actual).toBe(true);
		expect(dispatch).toHaveBeenCalledWith(removeTreeNode("folder-1"));
		expect(dispatch).toHaveBeenCalledWith(setTrashError("Unavailable"));
	});

	it("Should reload both the tree and the trash when an element is restored", async () => {
		// Arrange

		const dispatch = vi.fn();
		const elementId = { type: "folder", id: "folder-1" } as const;

		// Act

		await restoreElementAction(elementId)(dispatch, getState);

		// Assert

		expect(restoreElement).toHaveBeenCalledWith(elementId);
		expect(dispatch).toHaveBeenCalledWith(setTree([]));
		expect(dispatch).toHaveBeenCalledWith(
			setTrash([TRASHED_LEARNING_ASSET]),
		);
	});

	it("Should clear the cached split heights when a learning asset is deleted permanently", async () => {
		// Arrange

		const dispatch = vi.fn();

		// Act

		await deleteElementPermanentlyAction(TRASHED_LEARNING_ASSET.elementId)(
			dispatch,
			getState,
		);

		// Assert

		expect(deleteElementPermanently).toHaveBeenCalledWith(
			TRASHED_LEARNING_ASSET.elementId,
		);
		expect(clearSplitHeights).toHaveBeenCalledWith("learningAsset-1");
	});

	it("Should clear the cached split heights of every trashed learning asset when the trash is emptied", async () => {
		// Arrange

		const dispatch = vi.fn();

		// Act

		await emptyTrashAction([
			TRASHED_LEARNING_ASSET,
			{
				elementId: { type: "folder", id: "folder-1" },
				name: "Science",
				trashedAt: "2026-07-01T00:00:00Z",
				descendantCount: 0,
			},
		])(dispatch, getState);

		// Assert

		expect(emptyTrash).toHaveBeenCalled();
		expect(clearSplitHeights).toHaveBeenCalledExactlyOnceWith(
			"learningAsset-1",
		);
	});

	it("Should dispatch the error when the trash operation fails", async () => {
		// Arrange

		const dispatch = vi.fn();
		vi.mocked(trashElement).mockRejectedValue(new Error("nope"));

		// Act

		await trashElementAction({ type: "folder", id: "folder-1" })(dispatch);

		// Assert

		expect(dispatch).toHaveBeenCalledWith(setTrashError("nope"));
	});
});
