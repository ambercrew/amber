import { screen } from "@testing-library/react";
import { getElementName } from "../../api/elements/api/elementsApi";
import { NodeDto } from "../../api/elements/dto/nodeDto";
import useElementName from "../../hooks/useElementName";
import { setTree } from "../../stores/elements/elementsReducer";
import { setupStore } from "../../stores/store";
import { ElementId } from "../../types/elements/elementId";
import { renderWithProviders } from "../test-utils/renderWithProviders";

vi.mock(import("../../api/elements/api/elementsApi"));

const ID: ElementId = { type: "folder", id: "folder-1" };

function Name() {
	return <p>{useElementName(ID).name ?? "Nothing"}</p>;
}

describe("useElementName", () => {
	it("Should have the name on its first render when the element is in the tree", () => {
		// Arrange

		const store = setupStore();
		store.dispatch(
			setTree([
				{
					meta: { elementId: ID, name: "Biology" },
					children: {
						folders: [],
						learningAssets: [],
						extracts: [],
						cards: [],
					},
				} as unknown as NodeDto,
			]),
		);

		// Act

		renderWithProviders(<Name />, { store });

		// Assert

		expect(screen.getByText("Biology")).toBeInTheDocument();
		expect(getElementName).not.toHaveBeenCalled();
	});

	it("Should fetch the name when the element is missing from the tree", async () => {
		// Arrange

		vi.mocked(getElementName).mockResolvedValue("Trashed");

		// Act

		renderWithProviders(<Name />);

		// Assert

		expect(await screen.findByText("Trashed")).toBeInTheDocument();
	});
});
