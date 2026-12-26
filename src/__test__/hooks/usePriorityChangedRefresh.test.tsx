import { act } from "@testing-library/react";
import { getElementDetails } from "../../api/elements/api/elementsApi";
import { AnyElementDto } from "../../api/elements/dto/anyElementDto";
import { usePriorityChangedRefresh } from "../../hooks/usePriorityChangedRefresh";
import { PRIORITY_CHANGED } from "../../types/events/priorityChangedEvent";
import { renderWithProviders } from "../test-utils/renderWithProviders";

vi.mock(import("../../api/elements/api/elementsApi"));

const EXTRACT_ELEMENT: AnyElementDto = {
	type: "extract",
	data: {
		meta: {
			elementId: { type: "extract", id: "extract-1" },
			name: "Extract 1",
			parent: null,
			position: "0",
			tags: [],
			createdAt: "2024-01-01T00:00:00Z",
			modifiedAt: "2024-01-01T00:00:00Z",
			nameSource: "manual",
			bibliographicalSourceId: null,
			derivedFrom: null,
		},
		content: "",
		intervalMultiplier: 1.2,
	},
};

function HookWrapper() {
	usePriorityChangedRefresh();
	return null;
}

describe("usePriorityChangedRefresh", () => {
	it("Should reload the open element's details when priorities change", async () => {
		// Arrange

		renderWithProviders(<HookWrapper />, {
			preloadedState: {
				elements: {
					tree: [],
					isLoading: false,
					error: null,
					currentElement: EXTRACT_ELEMENT,
					zoomOwnedByCurrentView: false,
				},
			},
		});

		// Act

		await act(async () => {
			window.dispatchEvent(new Event(PRIORITY_CHANGED));
		});

		// Assert

		expect(getElementDetails).toHaveBeenCalledWith(
			EXTRACT_ELEMENT.data.meta.elementId,
		);
	});
});
