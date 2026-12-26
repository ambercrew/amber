import { fireEvent, screen, waitFor } from "@testing-library/react";
import ImportPrioritySection from "../../../../features/Import/components/ImportPrioritySection";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";
import {
	getPriorityNeighbors,
	resolvePriority,
} from "../../../../api/elements/api/elementsApi";
import { fakeResolvePriority } from "../../../test-utils/fakeResolvePriority";

vi.mock(import("../../../../api/elements/api/elementsApi.ts"));

describe("ImportPrioritySection", () => {
	beforeEach(() => {
		vi.mocked(resolvePriority).mockImplementation(fakeResolvePriority(10));
	});

	it("Should summarize the percentile and position when collapsed", async () => {
		// Arrange

		// Act

		renderWithProviders(
			<ImportPrioritySection
				total={10}
				position={5}
				count={1}
				onPositionChange={vi.fn()}
			/>,
		);

		// Assert

		expect(
			await screen.findByRole("button", {
				name: /44\.44% · position 5 of 10/,
			}),
		).toBeInTheDocument();
	});

	it("Should keep the slider hidden while collapsed", () => {
		// Arrange

		// Act

		renderWithProviders(
			<ImportPrioritySection
				total={10}
				position={5}
				count={1}
				onPositionChange={vi.fn()}
			/>,
		);

		// Assert

		expect(screen.queryByLabelText("Position")).not.toBeVisible();
	});

	it("Should show a loader instead of the slider while the total is still loading", () => {
		// Arrange

		// Act

		renderWithProviders(
			<ImportPrioritySection
				total={null}
				position={null}
				count={1}
				onPositionChange={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: /Change/ }));

		// Assert

		expect(screen.queryByLabelText("Position")).not.toBeInTheDocument();
	});

	it("Should show the slider at the given position once expanded", async () => {
		// Arrange

		renderWithProviders(
			<ImportPrioritySection
				total={10}
				position={5}
				count={1}
				onPositionChange={vi.fn()}
			/>,
		);

		// Act

		fireEvent.click(screen.getByRole("button", { name: /Change/ }));

		// Assert

		expect(await screen.findByDisplayValue("44.44%")).toBeInTheDocument();
		expect(screen.getByLabelText("Position")).toHaveValue("5");
		expect(screen.getByText("Position 5 of 10")).toBeInTheDocument();
	});

	it("Should report the new position when the position input changes", async () => {
		// Arrange

		const onPositionChange = vi.fn();
		renderWithProviders(
			<ImportPrioritySection
				total={10}
				position={5}
				count={1}
				onPositionChange={onPositionChange}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: /Change/ }));
		const positionInput = await screen.findByLabelText("Position");

		// Act

		fireEvent.change(positionInput, { target: { value: "1" } });

		// Assert

		await waitFor(() => expect(onPositionChange).toHaveBeenCalledWith(1));
	});

	it("Should report the equivalent position when the percentile input changes", async () => {
		// Arrange

		const onPositionChange = vi.fn();
		renderWithProviders(
			<ImportPrioritySection
				total={10}
				position={5}
				count={1}
				onPositionChange={onPositionChange}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: /Change/ }));
		const percentileInput = await screen.findByLabelText("Percentile");

		// Act

		fireEvent.change(percentileInput, { target: { value: "0%" } });

		// Assert

		await waitFor(() => expect(onPositionChange).toHaveBeenCalledWith(1));
	});

	it("Should show the neighbors for a not-yet-created element when expanded", async () => {
		// Arrange

		vi.mocked(getPriorityNeighbors).mockResolvedValue({
			before: {
				elementId: { type: "extract", id: "earlier" },
				name: "Earlier extract",
			},
			after: {
				elementId: { type: "card", id: "later" },
				name: "Later card",
			},
		});
		renderWithProviders(
			<ImportPrioritySection
				total={10}
				position={5}
				count={1}
				onPositionChange={vi.fn()}
			/>,
		);

		// Act

		fireEvent.click(screen.getByRole("button", { name: /Change/ }));

		// Assert

		expect(await screen.findByText("Earlier extract")).toBeInTheDocument();
		expect(screen.getByText("Later card")).toBeInTheDocument();
		expect(screen.getByText("This import")).toBeInTheDocument();
		expect(getPriorityNeighbors).toHaveBeenCalledWith(null, 5);
	});

	it("Should summarize the range of positions when several items are imported", () => {
		// Arrange

		// Act

		renderWithProviders(
			<ImportPrioritySection
				total={10}
				position={5}
				count={3}
				onPositionChange={vi.fn()}
			/>,
		);

		// Assert

		expect(
			screen.getByRole("button", { name: /positions 5–7 of 12/ }),
		).toBeInTheDocument();
	});
});
