import { Menu } from "@mantine/core";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ElementScopeDto } from "../../../../api/savedQueries/dto/elementScopeDto";
import { getDueElements } from "../../../../api/study/api/studyApi";
import StudyResultsMenuItem from "../../../../features/ElementsBrowser/components/StudyResultsMenuItem";
import studyReducer from "../../../../stores/study/studyReducer";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../api/study/api/studyApi"));

const SCOPE: ElementScopeDto = { type: "savedQuery", savedQueryId: "query-1" };

function render(status: "idle" | "studying", hasResults = true) {
	const study = studyReducer(undefined, { type: "" });
	return renderWithProviders(
		<Menu opened>
			<Menu.Dropdown>
				<StudyResultsMenuItem scope={SCOPE} hasResults={hasResults} />
			</Menu.Dropdown>
		</Menu>,
		{
			preloadedState: {
				study: status === "studying" ? { ...study, status } : study,
			},
		},
	);
}

function getItem() {
	return screen.getByRole("menuitem", { name: "Study these results" });
}

describe("StudyResultsMenuItem", () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.mocked(getDueElements).mockResolvedValue([]);
	});

	it("Should scope studying to the query and start a session when clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store } = render("idle");

		// Act

		await user.click(getItem());

		// Assert

		await waitFor(() => expect(getDueElements).toHaveBeenCalled());
		expect(store.getState().study.studyScope).toEqual(SCOPE);
	});

	it.each<["idle" | "studying", boolean]>([
		["studying", true],
		["idle", false],
	])(
		"Should leave the scope alone when the session is %s and having results is %s",
		async (status, hasResults) => {
			// Arrange

			const user = userEvent.setup();
			const { store } = render(status, hasResults);

			// Act

			await user.click(getItem());

			// Assert

			expect(getItem()).toBeDisabled();
			expect(store.getState().study.studyScope).toBeNull();
		},
	);
});
