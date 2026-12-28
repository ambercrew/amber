import { AppShell } from "@mantine/core";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import Sidebar from "../../../../features/Sidebar/components/Sidebar";
import { requestFocus } from "../../../../hooks/useFocusRequest";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(
	import("../../../../features/Sidebar/components/NavigatorPanel"),
	() => ({ default: () => <div>NavigatorPanel</div> }),
);
vi.mock(
	import("../../../../features/Sidebar/components/StudyQueuePanel"),
	() => ({ default: () => <div>StudyQueuePanel</div> }),
);
vi.mock(import("../../../../features/Sidebar/components/TrashPanel"), () => ({
	default: () => <div>TrashPanel</div>,
}));

describe("Sidebar", () => {
	function render() {
		return renderWithProviders(
			<AppShell>
				<Sidebar
					onCollapse={() => undefined}
					onExpand={() => undefined}
					onToggle={() => undefined}
				/>
			</AppShell>,
		);
	}

	it("Should show NavigatorPanel when navigator tab is active", () => {
		// Arrange

		render();

		// Act

		fireEvent.click(screen.getByRole("tab", { name: /navigator/i }));

		// Assert

		expect(screen.getByText("NavigatorPanel")).toBeVisible();
		expect(screen.queryByText("StudyQueuePanel")).not.toBeVisible();
	});

	it("Should show StudyQueuePanel when study queue tab is active", async () => {
		// Arrange

		render();

		// Act

		fireEvent.click(screen.getByRole("tab", { name: /study queue/i }));

		// Assert

		// The panel fades in on the next frame.
		await waitFor(() =>
			expect(screen.getByText("StudyQueuePanel")).toBeVisible(),
		);
		expect(screen.queryByText("NavigatorPanel")).not.toBeVisible();
	});

	it("Should show TrashPanel when trash tab is active", async () => {
		// Arrange

		render();

		// Act

		fireEvent.click(screen.getByRole("tab", { name: /trash/i }));

		// Assert

		// The panel fades in on the next frame.
		await waitFor(() =>
			expect(screen.getByText("TrashPanel")).toBeVisible(),
		);
		expect(screen.queryByText("NavigatorPanel")).not.toBeVisible();
	});

	it("Should show NavigatorPanel when the tree's filter is requested from another tab", async () => {
		// Arrange

		const { store } = render();
		fireEvent.click(screen.getByRole("tab", { name: /trash/i }));

		// Act

		act(() => {
			store.dispatch(requestFocus("treeFilter"));
		});

		// Assert

		await waitFor(() =>
			expect(screen.getByText("NavigatorPanel")).toBeVisible(),
		);
		expect(screen.queryByText("TrashPanel")).not.toBeVisible();
	});

	it("Should show NavigatorPanel by default", () => {
		// Arrange

		// Act

		render();

		// Assert

		expect(screen.getByText("NavigatorPanel")).toBeVisible();
		expect(screen.queryByText("StudyQueuePanel")).not.toBeVisible();
	});
});
