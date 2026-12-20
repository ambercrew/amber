import { useEffect } from "react";
import { act } from "@testing-library/react";
import { AnyElementDto } from "../../../../api/elements/dto/anyElementDto";
import ElementContentViewer from "../../../../features/ElementViewer/components/ElementContentViewer";
import useAppSelector from "../../../../hooks/useAppSelector";
import {
	cardTypeChanged,
	setCurrentElement,
} from "../../../../stores/elements/elementsReducer";
import { selectCurrentElement } from "../../../../stores/elements/elementsSelectors";
import { CardContent } from "../../../../types/elements/cardContent";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

const { mounted } = vi.hoisted(() => ({ mounted: vi.fn() }));
vi.mock(
	"../../../../features/ElementViewer/components/CardElementViewer",
	() => ({
		default: function FakeCardElementViewer() {
			useEffect(() => void mounted(), []);
			return null;
		},
	}),
);

const BASIC: CardContent = { type: "basic", front: "", back: "" };
const CLOZE: CardContent = { type: "cloze", text: "", extra: null };

function card(content: CardContent): AnyElementDto {
	return {
		type: "card",
		data: {
			meta: {
				elementId: { type: "card", id: "card-1" },
				name: "Card",
				nameSource: "manual",
				parent: null,
				position: "0",
				tags: [],
				createdAt: "2024-01-01T00:00:00Z",
				modifiedAt: "2024-01-01T00:00:00Z",
				bibliographicalSourceId: null,
				derivedFrom: null,
			},
			content,
		},
	};
}

function OpenElement() {
	const element = useAppSelector(selectCurrentElement);
	if (!element || element.type === "folder") return null;
	return <ElementContentViewer currentElement={element} />;
}

function renderCard() {
	return renderWithProviders(<OpenElement />, {
		preloadedState: {
			elements: {
				tree: [],
				isLoading: false,
				error: null,
				currentElement: card(BASIC),
				zoomOwnedByCurrentView: false,
			},
		},
	}).store;
}

describe("ElementContentViewer", () => {
	beforeEach(() => void mounted.mockClear());

	it("Should keep the card's editors when a sync's reload changes its type, as what was typed isn't saved yet", () => {
		// Arrange

		const store = renderCard();

		// Act

		act(() => void store.dispatch(setCurrentElement(card(CLOZE))));

		// Assert

		expect(mounted).toHaveBeenCalledTimes(1);
	});

	it("Should show the card anew when its type is changed here", () => {
		// Arrange

		const store = renderCard();

		// Act

		act(
			() =>
				void store.dispatch(
					cardTypeChanged({ cardId: "card-1", content: CLOZE }),
				),
		);

		// Assert

		expect(mounted).toHaveBeenCalledTimes(2);
	});
});
