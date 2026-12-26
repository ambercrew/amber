import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DeleteSavedQueryModal from "../../../components/SavedQuerySelector/DeleteSavedQueryModal";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

const SAVED_QUERY_NAME = "Math cards";

function render() {
	const onClose = vi.fn();
	const onConfirm = vi.fn();

	renderWithProviders(
		<DeleteSavedQueryModal
			opened
			savedQueryName={SAVED_QUERY_NAME}
			onClose={onClose}
			onConfirm={onConfirm}
		/>,
	);

	return { onClose, onConfirm };
}

describe("DeleteSavedQueryModal", () => {
	it("Should show the saved query's name in the confirmation message", () => {
		// Arrange, Act

		render();

		// Assert

		expect(
			screen.getByText(new RegExp(SAVED_QUERY_NAME)),
		).toBeInTheDocument();
	});

	it("Should call onConfirm when Delete is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onConfirm } = render();

		// Act

		await user.click(screen.getByRole("button", { name: "Delete" }));

		// Assert

		expect(onConfirm).toHaveBeenCalled();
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
});
