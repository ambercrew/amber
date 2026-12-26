import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Notifications } from "@mantine/notifications";
import { showPriorityUndoNotification } from "../../../../../features/ElementsBrowser/components/BulkActions/priorityUndoNotification";
import { PRIORITY_CHANGED } from "../../../../../types/events/priorityChangedEvent";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";

describe("showPriorityUndoNotification", () => {
	it("Should offer to undo the second change when it follows the first", async () => {
		// Arrange

		const user = userEvent.setup();
		const undoFirst = vi.fn();
		const undoSecond = vi.fn();
		renderWithProviders(<Notifications />);
		act(() => showPriorityUndoNotification(2, undoFirst));
		await screen.findByText("Priority set for 2 elements");

		// Act

		act(() => {
			window.dispatchEvent(new Event(PRIORITY_CHANGED));
			showPriorityUndoNotification(3, undoSecond);
		});
		await screen.findByText("Priority set for 3 elements");
		await user.click(screen.getByRole("button", { name: "Undo" }));

		// Assert

		expect(undoSecond).toHaveBeenCalledOnce();
		expect(undoFirst).not.toHaveBeenCalled();
		await waitFor(() =>
			expect(
				screen.queryByText("Priority set for 2 elements"),
			).not.toBeInTheDocument(),
		);
	});
});
