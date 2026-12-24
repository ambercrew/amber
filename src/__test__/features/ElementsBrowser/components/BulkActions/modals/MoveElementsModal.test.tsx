import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MoveElementsModal from "../../../../../../features/ElementsBrowser/components/BulkActions/modals/MoveElementsModal";
import { BulkCallApi } from "../../../../../../features/ElementsBrowser/components/BulkActions/bulkCallApi";
import {
	getElementName,
	moveElementsBulk,
} from "../../../../../../api/elements/api/elementsApi";
import { searchElements } from "../../../../../../api/search/api/searchApi";
import { ElementId } from "../../../../../../types/elements/elementId";
import { SEARCH_RESULT_DEFAULTS } from "../../../../../test-utils/searchResultDefaults";
import { renderWithProviders } from "../../../../../test-utils/renderWithProviders";

vi.mock(import("../../../../../../api/elements/api/elementsApi"));
vi.mock(import("../../../../../../api/search/api/searchApi"));

const ELEMENT_IDS: ElementId[] = [
	{ type: "card", id: "card-1" },
	{ type: "folder", id: "folder-2" },
];
const FOLDER: ElementId = { type: "folder", id: "folder-1" };

const callApi: BulkCallApi = cb => cb().then(() => undefined);

function render() {
	const onSuccess = vi.fn();
	renderWithProviders(
		<MoveElementsModal
			opened
			elementIds={ELEMENT_IDS}
			callApi={callApi}
			onClose={vi.fn()}
			onSuccess={onSuccess}
		/>,
	);
	return { onSuccess };
}

function moveButton() {
	return screen.getByRole("button", { name: "Move" });
}

describe("MoveElementsModal", () => {
	beforeEach(() => {
		vi.mocked(getElementName).mockResolvedValue("Physics");
		vi.mocked(searchElements).mockResolvedValue([
			{
				...FOLDER,
				name: "Physics",
				priority: { position: 1, total: 1, percentile: 0 },
				due: null,
				tags: [],
				...SEARCH_RESULT_DEFAULTS,
			},
		]);
	});

	it("Should not move anything when no folder is picked", () => {
		// Arrange & Act

		render();

		// Assert

		expect(moveButton()).toBeDisabled();
	});

	it("Should move to the picked folder and say what was skipped when confirmed", async () => {
		// Arrange

		vi.mocked(moveElementsBulk).mockResolvedValue({ moved: 1, refused: 1 });
		const user = userEvent.setup();
		const { onSuccess } = render();
		await user.click(screen.getByRole("textbox", { name: "Folder" }));
		await user.click(await screen.findByText("Physics"));

		// Act

		await user.click(moveButton());

		// Assert

		expect(moveElementsBulk).toHaveBeenCalledWith({
			elementIds: ELEMENT_IDS,
			targetId: FOLDER,
		});
		await waitFor(() =>
			expect(onSuccess).toHaveBeenCalledWith(
				"1 element moved; 1 skipped (a folder can't go inside itself)",
			),
		);
	});

	it("Should move to the top level when that is ticked", async () => {
		// Arrange

		vi.mocked(moveElementsBulk).mockResolvedValue({ moved: 2, refused: 0 });
		const user = userEvent.setup();
		render();

		// Act

		await user.click(
			screen.getByRole("checkbox", {
				name: "Move to the top level instead",
			}),
		);
		await user.click(moveButton());

		// Assert

		expect(moveElementsBulk).toHaveBeenLastCalledWith({
			elementIds: ELEMENT_IDS,
			targetId: null,
		});
	});
});
