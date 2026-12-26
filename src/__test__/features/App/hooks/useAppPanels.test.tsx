import { MantineProvider } from "@mantine/core";
import { act, renderHook } from "@testing-library/react";
import { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { useAppPanels } from "../../../../features/App/hooks/useAppPanels";
import { useIsSmallScreen } from "../../../../hooks/useIsSmallScreen";

vi.mock(import("../../../../hooks/useIsSmallScreen"), async importOriginal => ({
	...(await importOriginal()),
	useIsSmallScreen: vi.fn(),
}));

function wrapper({ children }: { children: ReactNode }) {
	return (
		<MantineProvider>
			<MemoryRouter>{children}</MemoryRouter>
		</MantineProvider>
	);
}

describe("useAppPanels", () => {
	it.each([
		{ screen: "small", isSmallScreen: true, sidebarStaysOpen: false },
		{ screen: "large", isSmallScreen: false, sidebarStaysOpen: true },
	])(
		"Should have the sidebar open: $sidebarStaysOpen when the aside is shown on a $screen screen",
		({ isSmallScreen, sidebarStaysOpen }) => {
			// Arrange

			vi.mocked(useIsSmallScreen).mockReturnValue(isSmallScreen);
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
});
