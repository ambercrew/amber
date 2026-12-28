import { MantineProvider } from "@mantine/core";
import { useMediaQuery, useViewportSize } from "@mantine/hooks";
import { act, renderHook } from "@testing-library/react";
import { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { useAppPanels } from "../../../../features/App/hooks/useAppPanels";

vi.mock(import("@mantine/hooks"), async importOriginal => ({
	...(await importOriginal()),
	useMediaQuery: vi.fn(),
	useViewportSize: vi.fn(),
}));

/** Answers the hooks' `(max-width: …em)` queries as a window this wide would. */
function setWindowWidth(em: number) {
	vi.mocked(useMediaQuery).mockImplementation(
		query => em <= parseFloat(query.replace("(max-width: ", "")),
	);
	vi.mocked(useViewportSize).mockReturnValue({ width: em * 16, height: 800 });
}

function wrapper({ children }: { children: ReactNode }) {
	return (
		<MantineProvider>
			<MemoryRouter>{children}</MemoryRouter>
		</MantineProvider>
	);
}

describe("useAppPanels", () => {
	it.each([
		{ screen: "small", width: 40, sidebarStaysOpen: false },
		{ screen: "medium", width: 55, sidebarStaysOpen: false },
		{ screen: "large", width: 80, sidebarStaysOpen: true },
	])(
		"Should have the sidebar open: $sidebarStaysOpen when the aside is shown on a $screen screen",
		({ width, sidebarStaysOpen }) => {
			// Arrange

			setWindowWidth(width);
			const { result } = renderHook(() => useAppPanels(), {
				wrapper,
			});
			act(() => result.current.showSidebar(true));

			// Act

			act(() => result.current.showAside(true));

			// Assert

			expect(result.current.asideExpanded).toBe(true);
			expect(result.current.sidebarExpanded).toBe(sidebarStaysOpen);
		},
	);

	it("Should close the aside when the sidebar is shown on a medium screen", () => {
		// Arrange

		setWindowWidth(55);
		const { result } = renderHook(() => useAppPanels(), { wrapper });
		act(() => result.current.showAside(true));

		// Act

		act(() => result.current.showSidebar(true));

		// Assert

		expect(result.current.sidebarExpanded).toBe(true);
		expect(result.current.asideExpanded).toBe(false);
	});

	it("Should keep only the aside when the window shrinks with both open", () => {
		// Arrange

		setWindowWidth(80);
		const { result, rerender } = renderHook(() => useAppPanels(), {
			wrapper,
		});
		act(() => result.current.showAside(true));

		// Act

		setWindowWidth(55);
		rerender();

		// Assert

		expect(result.current.asideExpanded).toBe(true);
		expect(result.current.sidebarExpanded).toBe(false);
	});

	it("Should narrow the panels to their maximum widths when the window shrinks, and restore them when it grows", () => {
		// Arrange

		setWindowWidth(100);
		const { result, rerender } = renderHook(() => useAppPanels(), {
			wrapper,
		});
		act(() => {
			result.current.resize.navbar.setSize(500);
			result.current.resize.aside.setSize(400);
		});

		// Act

		setWindowWidth(50);
		rerender();
		const shrunk = result.current.resize.sizes;
		setWindowWidth(100);
		rerender();
		const grown = result.current.resize.sizes;

		// Assert

		expect(shrunk).toEqual({ navbar: 320, aside: 280 });
		expect(grown).toEqual({ navbar: 500, aside: 400 });
	});
});
