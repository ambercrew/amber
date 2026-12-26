import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { previewElementPriorities } from "../../../../../../api/elements/api/elementsApi";
import { PriorityPlanResponseDto } from "../../../../../../api/elements/dto/changeElementPrioritiesDto";
import { SearchElementResultDto } from "../../../../../../api/search/dto/searchElementResultDto";
import SetPriorityModal from "../../../../../../features/ElementsBrowser/components/BulkActions/modals/SetPriorityModal";
import { renderWithProviders } from "../../../../../test-utils/renderWithProviders";
import { SEARCH_RESULT_DEFAULTS } from "../../../../../test-utils/searchResultDefaults";

vi.mock(import("../../../../../../api/elements/api/elementsApi"));

function elementAt(position: number): SearchElementResultDto {
	return {
		type: "card",
		id: `card-${position}`,
		name: `Card ${position}`,
		priority: { position, total: 101, percentile: position - 1 },
		due: null,
		tags: [],
		...SEARCH_RESULT_DEFAULTS,
	};
}

const ELEMENTS = [elementAt(41), elementAt(61), elementAt(81)];

const PLAN: PriorityPlanResponseDto = {
	type: "fits",
	first: ELEMENTS.map(({ type, id, priority }, index) => ({
		elementId: { type, id },
		before: priority.percentile,
		after: 10 + index * 10,
	})),
	hidden: 0,
	last: [],
	before: { from: 40, to: 80 },
	after: { from: 10, to: 30 },
	changesAnything: true,
};

function render() {
	const onApply = vi.fn();
	renderWithProviders(
		<SetPriorityModal
			opened
			elements={ELEMENTS}
			isSaving={false}
			onApply={onApply}
			onClose={vi.fn()}
		/>,
	);
	return { onApply };
}

function setRange(from: string, to: string) {
	fireEvent.change(screen.getByRole("textbox", { name: "From" }), {
		target: { value: from },
	});
	fireEvent.change(screen.getByRole("textbox", { name: "To" }), {
		target: { value: to },
	});
}

function applyButton() {
	return screen.getByRole("button", { name: "Apply" });
}

/** Once the preview shows what the fields say. */
async function apply(user: ReturnType<typeof userEvent.setup>) {
	await waitFor(() => expect(applyButton()).toBeEnabled());
	await user.click(applyButton());
}

describe("SetPriorityModal", () => {
	beforeEach(() => {
		vi.mocked(previewElementPriorities).mockReset().mockResolvedValue(PLAN);
	});

	it("Should disable Apply when nothing would change", async () => {
		// Arrange

		vi.mocked(previewElementPriorities).mockResolvedValue({
			...PLAN,
			changesAnything: false,
		});

		// Act

		render();
		await screen.findByRole("table", { name: "Preview" });

		// Assert

		expect(applyButton()).toBeDisabled();
	});

	it("Should show the backend's plan and apply the same change when a range is set", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onApply } = render();
		const change = {
			type: "range",
			from: 10,
			to: 30,
			order: "currentPriority",
		};

		// Act

		setRange("10", "30");
		await apply(user);

		// Assert

		expect(previewElementPriorities).toHaveBeenLastCalledWith({
			elementIds: ELEMENTS.map(({ type, id }) => ({ type, id })),
			change,
			listedAtEachEnd: 3,
		});
		expect(onApply).toHaveBeenCalledWith(change);
		expect(screen.getByRole("status")).toHaveTextContent(
			"40.00–80.00% → 10.00–30.00%",
		);
		expect(
			screen.getByRole("dialog", { name: "Set priority · 3 elements" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("row", { name: "Card 41 40.00% 10.00%" }),
		).toBeInTheDocument();
	});

	it("Should keep Apply disabled when the preview is of an earlier change", async () => {
		// Arrange

		render();
		await waitFor(() => expect(applyButton()).toBeEnabled());
		vi.mocked(previewElementPriorities).mockReturnValue(
			new Promise(() => {}),
		);

		// Act

		setRange("10", "30");

		// Assert

		expect(applyButton()).toBeDisabled();
		expect(
			screen.getByRole("table", { name: "Preview" }),
		).toBeInTheDocument();
	});

	it("Should show the error when the preview fails", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.mocked(previewElementPriorities).mockRejectedValue("No database");

		// Act

		render();

		// Assert

		expect(await screen.findByText("No database")).toBeInTheDocument();
		expect(applyButton()).toBeDisabled();
	});

	it("Should use the suggested range when the picked one is too narrow", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(previewElementPriorities).mockResolvedValue({
			type: "tooNarrow",
			suggestion: { from: 10, to: 12 },
		});
		render();
		const use = await screen.findByRole("button", {
			name: "Use 10.00–12.00%",
		});
		const disabledWhileTooNarrow = applyButton().hasAttribute("disabled");
		vi.mocked(previewElementPriorities).mockResolvedValue(PLAN);

		// Act

		await user.click(use);

		// Assert

		expect(disabledWhileTooNarrow).toBe(true);
		await waitFor(() => expect(applyButton()).toBeEnabled());
		expect(screen.getByRole("textbox", { name: "To" })).toHaveValue("12%");
	});

	it("Should raise by half when Raise is applied as it opens", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onApply } = render();

		// Act

		await user.click(screen.getByText("Raise or lower"));
		await apply(user);

		// Assert

		expect(onApply).toHaveBeenCalledWith({ type: "raise", percent: 50 });
	});

	it("Should apply the typed percentage when the field is cleared first", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onApply } = render();
		await user.click(screen.getByText("Raise or lower"));
		const field = screen.getByRole("textbox", { name: "By" });

		// Act

		await user.clear(field);
		await user.type(field, "25");
		await apply(user);

		// Assert

		expect(field).toHaveValue("25%");
		expect(onApply).toHaveBeenCalledWith({ type: "raise", percent: 25 });
	});

	it("Should show no plan until a cleared bound is typed again", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await screen.findByRole("table", { name: "Preview" });
		const to = screen.getByRole("textbox", { name: "To" });

		// Act

		await user.clear(to);
		const whileEmpty = screen.queryByRole("table");
		const disabledWhileEmpty = applyButton().hasAttribute("disabled");
		await user.type(to, "95");

		// Assert

		expect(whileEmpty).not.toBeInTheDocument();
		expect(disabledWhileEmpty).toBe(true);
		expect(to).toHaveValue("95%");
		await waitFor(() => expect(applyButton()).toBeEnabled());
	});

	it("Should ignore a minus sign when typing the percentage", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await user.click(screen.getByText("Raise or lower"));
		const field = screen.getByRole("textbox", { name: "By" });
		await user.clear(field);

		// Act

		await user.type(field, "-");

		// Assert

		expect(field).toHaveValue("");
		await waitFor(() =>
			expect(previewElementPriorities).toHaveBeenLastCalledWith(
				expect.objectContaining({
					change: { type: "raise", percent: 0 },
				}),
			),
		);
	});

	it("Should keep the decimal point when only the decimals are typed again", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onApply } = render();
		setRange("12.5", "60");
		const from = screen.getByRole("textbox", { name: "From" });
		await user.click(from);
		(from as HTMLInputElement).setSelectionRange(4, 4);

		// Act

		await user.keyboard("{Backspace}7");
		await apply(user);

		// Assert

		expect(from).toHaveValue("12.7%");
		expect(onApply).toHaveBeenCalledWith(
			expect.objectContaining({ from: 12.7, to: 60 }),
		);
	});
});
