import { act, fireEvent, screen } from "@testing-library/react";
import HoverTooltip from "../../../components/AppTooltip/HoverTooltip";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

function renderTarget() {
	renderWithProviders(
		<HoverTooltip label="Whole name">
			<span>Name</span>
		</HoverTooltip>,
	);
	return screen.getByText("Name");
}

function wait(ms: number) {
	act(() => {
		vi.advanceTimersByTime(ms);
	});
}

describe("HoverTooltip", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("Should open only after a delay when the pointer rests on its target", () => {
		// Arrange

		const target = renderTarget();

		// Act

		fireEvent.pointerEnter(target, { pointerType: "mouse" });
		wait(400);
		const early = screen.queryByRole("tooltip");
		wait(200);

		// Assert

		expect(early).not.toBeInTheDocument();
		expect(screen.getByRole("tooltip")).toHaveTextContent("Whole name");
	});

	it("Should not open when the pointer leaves before the delay", () => {
		// Arrange

		const target = renderTarget();

		// Act

		fireEvent.pointerEnter(target, { pointerType: "mouse" });
		wait(400);
		fireEvent.pointerLeave(target, { pointerType: "mouse" });
		wait(1000);

		// Assert

		expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
	});

	it("Should close when the pointer leaves", () => {
		// Arrange

		const target = renderTarget();
		fireEvent.pointerEnter(target, { pointerType: "mouse" });
		wait(600);

		// Act

		fireEvent.pointerLeave(target, { pointerType: "mouse" });
		wait(600);

		// Assert

		expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
	});

	it("Should not open when its target is touched", () => {
		// Arrange

		const target = renderTarget();

		// Act

		fireEvent.pointerEnter(target, { pointerType: "touch" });
		wait(1000);

		// Assert

		expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
	});

	it("Should make a label given as a function only when it opens", () => {
		// Arrange

		const getLabel = vi.fn(() => "Whole name");
		renderWithProviders(
			<HoverTooltip label={getLabel}>
				<span>Name</span>
			</HoverTooltip>,
		);

		// Act

		fireEvent.pointerEnter(screen.getByText("Name"), {
			pointerType: "mouse",
		});
		wait(400);
		const callsBeforeOpening = getLabel.mock.calls.length;
		wait(200);

		// Assert

		expect(callsBeforeOpening).toBe(0);
		expect(screen.getByRole("tooltip")).toHaveTextContent("Whole name");
	});
});
