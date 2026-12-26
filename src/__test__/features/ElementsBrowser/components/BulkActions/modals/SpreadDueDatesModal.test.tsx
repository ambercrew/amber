import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import dayjs from "dayjs";
import SpreadDueDatesModal from "../../../../../../features/ElementsBrowser/components/BulkActions/modals/SpreadDueDatesModal";
import { previewDueSpread } from "../../../../../../api/study/api/studyApi";
import { DueSpreadPlanResponseDto } from "../../../../../../api/study/dto/dueSpreadDto";
import { ElementId } from "../../../../../../types/elements/elementId";
import { renderWithProviders } from "../../../../../test-utils/renderWithProviders";

vi.mock(import("../../../../../../api/study/api/studyApi"));

const ELEMENT_IDS: ElementId[] = [{ type: "card", id: "card-1" }];
const PLAN: DueSpreadPlanResponseDto = {
	count: 300,
	skipped: 0,
	leastPerDay: 21,
	mostPerDay: 22,
};

function render() {
	const onSpread = vi.fn();
	renderWithProviders(
		<SpreadDueDatesModal
			opened
			elementIds={ELEMENT_IDS}
			onSpread={onSpread}
			onClose={vi.fn()}
		/>,
	);
	return { onSpread };
}

function spreadButton() {
	return screen.getByRole("button", { name: "Spread" });
}

describe("SpreadDueDatesModal", () => {
	beforeEach(() => {
		vi.mocked(previewDueSpread).mockReset().mockResolvedValue(PLAN);
	});

	it.each([
		[PLAN, "300 elements, 21–22 a day, highest priority first."],
		[
			{ ...PLAN, count: 28, leastPerDay: 2, mostPerDay: 2 },
			"28 elements, 2 a day, highest priority first.",
		],
		[
			{ ...PLAN, count: 3, leastPerDay: 0, mostPerDay: 1 },
			"3 elements, at most 1 a day, highest priority first.",
		],
	])(
		"Should say how many are due each day when the plan is %o",
		async (plan, expected) => {
			// Arrange

			vi.mocked(previewDueSpread).mockResolvedValue(plan);

			// Act

			render();

			// Assert

			await waitFor(() =>
				expect(screen.getByRole("status")).toHaveTextContent(expected),
			);
		},
	);

	it("Should not spread when none of the elements can be due", async () => {
		// Arrange

		vi.mocked(previewDueSpread).mockResolvedValue({
			count: 0,
			skipped: 1,
			leastPerDay: 0,
			mostPerDay: 0,
		});

		// Act

		render();

		// Assert

		expect(await screen.findByText(/1 skipped/)).toBeInTheDocument();
		expect(spreadButton()).toBeDisabled();
	});

	it("Should spread from today over the typed days when confirmed", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSpread } = render();
		const days = screen.getByRole("textbox", { name: "Over" });

		// Act

		await user.clear(days);
		await user.type(days, "30");
		await waitFor(() => expect(spreadButton()).toBeEnabled());
		await user.click(spreadButton());

		// Assert

		expect(onSpread).toHaveBeenCalledWith({
			elementIds: ELEMENT_IDS,
			firstDay: dayjs().format("YYYY-MM-DD"),
			days: 30,
		});
	});
});
