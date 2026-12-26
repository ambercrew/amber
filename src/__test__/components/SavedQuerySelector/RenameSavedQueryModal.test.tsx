import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RenameSavedQueryModal from "../../../components/SavedQuerySelector/RenameSavedQueryModal";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

const INITIAL_NAME = "Math cards";

function render() {
	const onClose = vi.fn();
	const onConfirm = vi.fn();

	renderWithProviders(
		<RenameSavedQueryModal
			opened
			initialName={INITIAL_NAME}
			onClose={onClose}
			onConfirm={onConfirm}
		/>,
	);

	return { onClose, onConfirm };
}

describe("RenameSavedQueryModal", () => {
	it("Should pre-fill the input with initialName", () => {
		// Arrange, Act

		render();

		// Assert

		expect(screen.getByRole("textbox")).toHaveValue(INITIAL_NAME);
	});

	it("Should call onConfirm with the edited name when Rename is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onConfirm } = render();

		// Act

		await user.clear(screen.getByRole("textbox"));
		await user.type(screen.getByRole("textbox"), "Renamed query");
		await user.click(screen.getByRole("button", { name: "Rename" }));

		// Assert

		expect(onConfirm).toHaveBeenCalledWith("Renamed query");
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
		await user.click(screen.getByRole("button", { name: "Rename" }));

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
		await user.click(screen.getByRole("button", { name: "Rename" }));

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
