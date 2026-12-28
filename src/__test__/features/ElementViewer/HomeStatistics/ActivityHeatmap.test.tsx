import { fireEvent, screen } from "@testing-library/react";
import { ComponentProps } from "react";
import { Heatmap } from "@mantine/charts";
import ActivityHeatmap from "../../../../features/ElementViewer/HomeStatistics/ActivityHeatmap";
import { useIsCoarsePointer } from "../../../../hooks/useIsCoarsePointer";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../hooks/useIsCoarsePointer"));
vi.mock(import("@mantine/hooks"), async importOriginal => ({
	...(await importOriginal()),
	// jsdom has no layout, and without a width there's no heatmap.
	useElementSize: () => ({ ref: () => {}, width: 1000, height: 100 }),
}));
// One square per day asked for, as Mantine's have nothing to find them by.
vi.mock("@mantine/charts", () => ({
	Heatmap: ({ getRectProps }: ComponentProps<typeof Heatmap>) => (
		<svg>
			{["2025-03-14", "2025-03-15", "2025-03-16"].map(date => (
				<rect
					key={date}
					data-testid={date}
					{...getRectProps?.({ date, value: null })}
				/>
			))}
		</svg>
	),
}));

function renderHeatmap(coarsePointer: boolean) {
	vi.mocked(useIsCoarsePointer).mockReturnValue(coarsePointer);
	const onOpenReviewed = vi.fn();
	const onOpenDue = vi.fn();
	renderWithProviders(
		<ActivityHeatmap
			year={2025}
			dailyActivity={[
				{ date: "2025-03-14", reviews: 3, durationMs: 1000 },
			]}
			dailyForecast={[{ date: "2025-03-16", reviews: 2 }]}
			onOpenReviewed={onOpenReviewed}
			onOpenDue={onOpenDue}
		/>,
	);
	return { onOpenReviewed, onOpenDue };
}

describe("ActivityHeatmap", () => {
	it("Should open a day with reviews when it's clicked", () => {
		// Arrange

		const { onOpenReviewed } = renderHeatmap(false);

		// Act

		fireEvent.click(screen.getByTestId("2025-03-14"));

		// Assert

		expect(onOpenReviewed).toHaveBeenCalledExactlyOnceWith("2025-03-14");
	});

	it("Should open what's due when a day with reviews due is clicked", () => {
		// Arrange

		const { onOpenReviewed, onOpenDue } = renderHeatmap(false);

		// Act

		fireEvent.click(screen.getByTestId("2025-03-16"));

		// Assert

		expect(onOpenDue).toHaveBeenCalledExactlyOnceWith("2025-03-16");
		expect(onOpenReviewed).not.toHaveBeenCalled();
	});

	it("Should do nothing when a day without reviews is clicked", () => {
		// Arrange

		const { onOpenReviewed, onOpenDue } = renderHeatmap(false);

		// Act

		fireEvent.click(screen.getByTestId("2025-03-15"));

		// Assert

		expect(onOpenReviewed).not.toHaveBeenCalled();
		expect(onOpenDue).not.toHaveBeenCalled();
	});

	it("Should tell about a tapped day and open it from its button when on touch", () => {
		// Arrange

		const { onOpenReviewed } = renderHeatmap(true);
		fireEvent.click(screen.getByTestId("2025-03-14"));
		const callsAfterTap = onOpenReviewed.mock.calls.length;

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Show" }));

		// Assert

		expect(callsAfterTap).toBe(0);
		expect(
			screen.getByText(/Mar 14, 2025 – 3 reviews/),
		).toBeInTheDocument();
		expect(onOpenReviewed).toHaveBeenCalledExactlyOnceWith("2025-03-14");
	});

	it("Should open what's due from the button when a day with reviews due is tapped", () => {
		// Arrange

		const { onOpenReviewed, onOpenDue } = renderHeatmap(true);
		fireEvent.click(screen.getByTestId("2025-03-16"));

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Show" }));

		// Assert

		expect(onOpenDue).toHaveBeenCalledExactlyOnceWith("2025-03-16");
		expect(onOpenReviewed).not.toHaveBeenCalled();
	});

	it("Should have nothing to open when the tapped day has no reviews", () => {
		// Arrange

		renderHeatmap(true);

		// Act

		fireEvent.click(screen.getByTestId("2025-03-15"));

		// Assert

		expect(screen.getByRole("button", { name: "Show" })).toBeDisabled();
	});
});
