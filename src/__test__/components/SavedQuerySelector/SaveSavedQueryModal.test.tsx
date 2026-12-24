import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SaveSavedQueryModal from "../../../components/SavedQuerySelector/SaveSavedQueryModal";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

function render() {
	const onClose = vi.fn();
	const onConfirm = vi.fn();

	renderWithProviders(
		<SaveSavedQueryModal opened onClose={onClose} onConfirm={onConfirm} />,
	);

	return { onClose, onConfirm };
}

describe("SaveSavedQueryModal", () => {
	it("Should render a text input for the name", () => {
		// Arrange, Act

		render();

		// Assert

		expect(screen.getByRole("textbox")).toBeInTheDocument();
	});

	it("Should focus the name input when the modal opens", async () => {
		// Arrange, Act

		render();

		// Assert

		await waitFor(() => expect(screen.getByRole("textbox")).toHaveFocus());
	});

	it("Should disable the Save button when the name is empty", () => {
		// Arrange, Act

		render();

		// Assert

		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
	});

	it("Should call onConfirm with the typed name when Save is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onConfirm } = render();

		// Act

		await user.type(screen.getByRole("textbox"), "New query");
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		expect(onConfirm).toHaveBeenCalledWith("New query");
	});

	it("Should call onClose when Cancel is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onClose } = render();

		// Act

		await user.click(screen.getByRole("button", { name: "Cancel" }));

		// Assert

		expect(onClose).toHaveBeenCalled();
	});

	it("Should stay open with the error when confirming fails", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onClose, onConfirm } = render();
		onConfirm.mockRejectedValue(new Error("Disk full"));

		// Act

		await user.type(screen.getByRole("textbox"), "New query");
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		expect(await screen.findByText(/Disk full/)).toBeInTheDocument();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("Should stay open until the request ends when closed meanwhile", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onClose, onConfirm } = render();
		let fail: (error: Error) => void = () => {};
		onConfirm.mockReturnValue(
			new Promise<void>((_, reject) => {
				fail = reject;
			}),
		);
		await user.type(screen.getByRole("textbox"), "New query");
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Act

		await user.keyboard("{Escape}");
		await user.click(screen.getByRole("button", { name: "Close" }));
		const closedMeanwhile = onClose.mock.calls.length > 0;
		await act(async () => fail(new Error("Disk full")));

		// Assert

		expect(closedMeanwhile).toBe(false);
		expect(screen.getByText(/Disk full/)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
	});
});
