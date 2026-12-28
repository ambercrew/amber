import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AppHeader from "../../../../features/App/components/AppHeader";
import CommandPalette from "../../../../commands/CommandPalette";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";
import { AnyElementDto } from "../../../../api/elements/dto/anyElementDto";
import { HOVER_OPEN_DELAY_MS } from "../../../../components/AppTooltip/AppTooltip";
import { paths } from "../../../../paths";
import { headerSecondaryTextChanged } from "../../../../stores/app/appReducer";
import { setupStore } from "../../../../stores/store";
import { getDueElements } from "../../../../api/study/api/studyApi";

vi.mock(import("../../../../api/study/api/studyApi.ts"));

vi.mocked(getDueElements).mockResolvedValue([]);

const folderElement: AnyElementDto = {
	type: "folder",
	data: {
		meta: {
			elementId: { type: "folder", id: "folder-science" },
			name: "Science",
			position: "0",
			parent: null,
			tags: [],
			createdAt: "2024-01-01T00:00:00Z",
			modifiedAt: "2024-01-01T00:00:00Z",
			nameSource: "manual",
			bibliographicalSourceId: null,
			derivedFrom: null,
		},
	},
};

const BASE_STATE = {
	elements: {
		tree: [],
		isLoading: false,
		error: null,
		currentElement: null,
		zoomOwnedByCurrentView: false,
	},
};

describe("AppHeader", () => {
	it("Should show no element name when no element is selected", () => {
		// Arrange & Act

		renderWithProviders(<AppHeader />, {
			preloadedState: BASE_STATE,
		});

		// Assert

		expect(screen.getAllByRole("button")).toHaveLength(2);
		expect(
			screen.getByRole("button", { name: "Study session" }),
		).toBeInTheDocument();
	});

	it("Should show Home when the route is the root folder", () => {
		// Arrange & Act

		renderWithProviders(<AppHeader />, {
			preloadedState: BASE_STATE,
			memoryRouterProps: { initialEntries: ["/"] },
		});

		// Assert

		expect(screen.getByText("Home")).toBeInTheDocument();
	});

	it("Should show Browser when the route is the elements browser", () => {
		// Arrange & Act

		renderWithProviders(<AppHeader />, {
			preloadedState: BASE_STATE,
			memoryRouterProps: { initialEntries: ["/browser"] },
		});

		// Assert

		expect(screen.getByText("Browser")).toBeInTheDocument();
	});

	it("Should show Browser rather than the loaded element when the route is the browser", () => {
		// Arrange & Act

		renderWithProviders(<AppHeader />, {
			preloadedState: {
				elements: {
					...BASE_STATE.elements,
					currentElement: folderElement,
				},
			},
			memoryRouterProps: { initialEntries: ["/browser"] },
		});

		// Assert

		expect(screen.getByText("Browser")).toBeInTheDocument();
		expect(screen.queryByText("Science")).not.toBeInTheDocument();
	});

	it("Should show element name when an element is selected", () => {
		// Arrange & Act

		renderWithProviders(<AppHeader />, {
			preloadedState: {
				elements: {
					...BASE_STATE.elements,
					currentElement: folderElement,
				},
			},
			memoryRouterProps: {
				initialEntries: ["/folder/folder-science"],
			},
		});

		// Assert

		expect(screen.getByText("Science")).toBeInTheDocument();
	});

	it("Should open the command palette when Commands is clicked in quick settings", async () => {
		// Arrange

		const user = userEvent.setup();

		// Act

		renderWithProviders(
			<>
				<AppHeader />
				<CommandPalette />
			</>,
			{ preloadedState: BASE_STATE },
		);
		await user.click(
			screen.getByRole("button", { name: "Quick settings" }),
		);
		await user.click(screen.getByRole("button", { name: "Commands" }));

		// Assert

		expect(
			await screen.findByPlaceholderText("Search commands..."),
		).toBeInTheDocument();
	});

	it("Should show quick settings when no learning asset is open", () => {
		// Arrange & Act

		renderWithProviders(<AppHeader />, { preloadedState: BASE_STATE });

		// Assert

		expect(
			screen.getByRole("button", { name: "Quick settings" }),
		).toBeInTheDocument();
	});

	it("Should show the page's secondary text after its title when it has one", () => {
		// Arrange

		const store = setupStore(BASE_STATE);
		store.dispatch(headerSecondaryTextChanged({ text: "725 results" }));

		// Act

		renderWithProviders(<AppHeader />, {
			store,
			memoryRouterProps: { initialEntries: [paths.browser()] },
		});

		// Assert

		expect(screen.getByText("Browser")).toBeInTheDocument();
		expect(screen.getByText("725 results")).toBeInTheDocument();
	});

	it.each([
		{ scrollWidth: 300, shown: true, when: "it's cut off" },
		{ scrollWidth: 100, shown: false, when: "it fits" },
	])(
		"Should have the whole name in a tooltip: $shown when $when",
		async ({ scrollWidth, shown }) => {
			// Arrange

			const user = userEvent.setup();
			renderWithProviders(<AppHeader />, {
				preloadedState: BASE_STATE,
				memoryRouterProps: { initialEntries: [paths.browser()] },
			});
			const name = screen.getByText("Browser");
			vi.spyOn(name, "scrollWidth", "get").mockReturnValue(scrollWidth);
			vi.spyOn(name, "clientWidth", "get").mockReturnValue(100);

			// Act

			await user.hover(name);
			await new Promise(resolve =>
				setTimeout(resolve, HOVER_OPEN_DELAY_MS + 100),
			);

			// Assert

			expect(screen.queryAllByRole("tooltip")).toHaveLength(
				shown ? 1 : 0,
			);
		},
	);
});
