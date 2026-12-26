import { act } from "@testing-library/react";
import { AppLayoutContext } from "../../../../components/AppLayout/appLayoutContext";
import ElementViewer from "../../../../features/ElementViewer/components/ElementViewer";
import { setCurrentElement } from "../../../../stores/elements/elementsReducer";
import { AnyElementDto } from "../../../../api/elements/dto/anyElementDto";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(
	"../../../../features/ElementViewer/components/ElementContentViewer",
	() => ({ default: () => null }),
);
vi.mock("../../../../features/ElementViewer/components/FolderView", () => ({
	default: () => null,
}));

const extract = (id: string, name = "Extract"): AnyElementDto => ({
	type: "extract",
	data: {
		meta: {
			elementId: { type: "extract", id },
			name,
			nameSource: "manual",
			parent: null,
			position: "0",
			tags: [],
			createdAt: "2024-01-01T00:00:00Z",
			modifiedAt: "2024-01-01T00:00:00Z",
			bibliographicalSourceId: null,
			derivedFrom: null,
		},
		content: "",
		intervalMultiplier: 1.2,
	},
});

describe("ElementViewer", () => {
	it.each([
		{ opened: extract("b"), scrollTop: 0, when: "another element opens" },
		{
			opened: extract("a", "Renamed"),
			scrollTop: 400,
			when: "the open one is only refreshed",
		},
	])(
		"Should have the page scrolled to $scrollTop when $when",
		({ opened, scrollTop }) => {
			// Arrange

			const scroller = document.createElement("div");
			scroller.scrollTo = ((options: ScrollToOptions) => {
				scroller.scrollTop = options.top ?? 0;
			}) as typeof scroller.scrollTo;
			const { store } = renderWithProviders(
				<AppLayoutContext
					value={{
						mainScrollElement: scroller,
						visibleAreaElement: null,
					}}>
					<ElementViewer />
				</AppLayoutContext>,
			);
			act(() => void store.dispatch(setCurrentElement(extract("a"))));
			scroller.scrollTop = 400;

			// Act

			act(() => void store.dispatch(setCurrentElement(opened)));

			// Assert

			expect(scroller.scrollTop).toBe(scrollTop);
		},
	);
});
