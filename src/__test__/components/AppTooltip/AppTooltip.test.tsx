import { createElement } from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import { Button, TooltipProps } from "@mantine/core";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { useIsCoarsePointer } from "../../../hooks/useIsCoarsePointer";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

vi.mock(import("../../../hooks/useIsCoarsePointer"));

// Records the props AppTooltip gives Mantine's Tooltip, while still rendering it.
const tooltip = vi.hoisted(() => ({ lastProps: null as TooltipProps | null }));
vi.mock(import("@mantine/core"), async importOriginal => {
	const actual = await importOriginal();
	const Tooltip = Object.assign((props: TooltipProps) => {
		tooltip.lastProps = props;
		return createElement(actual.Tooltip, props);
	}, actual.Tooltip);
	return { ...actual, Tooltip } as typeof actual;
});

// The tooltip is rendered `opened` because floating-ui's hover handling needs
// a layout engine jsdom doesn't have, so hovering never opens it here.
function renderTooltip(props: { label?: string; shortcut?: string }) {
	return renderWithProviders(
		<AppTooltip opened {...props}>
			<Button>Palette</Button>
		</AppTooltip>,
	);
}

function getTooltip() {
	return screen.getByRole("tooltip");
}

describe("AppTooltip", () => {
	it("Should append the formatted shortcut to the label when the pointer is fine", () => {
		// Arrange

		vi.mocked(useIsCoarsePointer).mockReturnValue(false);

		// Act

		renderTooltip({ label: "Open command palette", shortcut: "mod+K" });

		// Assert

		expect(getTooltip()).toHaveTextContent(
			"Open command palette (Ctrl + K)",
		);
	});

	it("Should render the shortcut alone when there is no label", () => {
		// Arrange

		vi.mocked(useIsCoarsePointer).mockReturnValue(false);

		// Act

		renderTooltip({ shortcut: "mod+K" });

		// Assert

		expect(getTooltip()).toHaveTextContent("(Ctrl + K)");
	});

	it("Should render the target without a tooltip when only a shortcut is given and the pointer is coarse", () => {
		// Arrange

		vi.mocked(useIsCoarsePointer).mockReturnValue(true);

		// Act

		renderTooltip({ shortcut: "mod+K" });

		// Assert

		expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Palette" }),
		).toBeInTheDocument();
	});

	it("Should leave the shortcut out of the label when the pointer is coarse", () => {
		// Arrange

		vi.mocked(useIsCoarsePointer).mockReturnValue(true);

		// Act

		renderTooltip({ label: "Open command palette", shortcut: "mod+K" });

		// Assert

		expect(getTooltip()).toHaveTextContent("Open command palette");
		expect(getTooltip()).not.toHaveTextContent("Ctrl");
	});

	it("Should wait before opening on hover when the pointer is fine", () => {
		// Arrange

		vi.mocked(useIsCoarsePointer).mockReturnValue(false);

		// Act

		renderTooltip({ label: "Open command palette" });

		// Assert

		expect(tooltip.lastProps?.openDelay).toBe(500);
	});

	it("Should open at once when the pointer is coarse", () => {
		// Arrange

		vi.mocked(useIsCoarsePointer).mockReturnValue(true);

		// Act

		renderTooltip({ label: "Open command palette" });

		// Assert

		expect(tooltip.lastProps?.openDelay).toBe(0);
	});

	it.each([
		{ pointer: "coarse", coarse: true, touch: false, opens: false },
		{ pointer: "coarse", coarse: true, touch: true, opens: true },
		{ pointer: "fine", coarse: false, touch: false, opens: true },
	])(
		"Should have opening on its target set to $opens when the pointer is $pointer and touch is $touch",
		({ coarse, touch, opens }) => {
			// Arrange

			vi.mocked(useIsCoarsePointer).mockReturnValue(coarse);
			vi.useFakeTimers();
			const target = document.createElement("button");
			renderWithProviders(
				<AppTooltip label="Restore" target={target} touch={touch} />,
			);

			// Act

			fireEvent.mouseEnter(target);
			act(() => {
				vi.advanceTimersByTime(1000);
			});
			vi.useRealTimers();

			// Assert

			expect(screen.queryAllByRole("tooltip")).toHaveLength(
				opens ? 1 : 0,
			);
		},
	);
});
