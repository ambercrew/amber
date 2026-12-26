import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TrashedElementDto } from "../../../../api/trash/dto/trashedElementDto";
import TrashRow from "../../../../features/Sidebar/components/TrashRow";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../../test-utils/renderWithProviders";

const TRASHED_FOLDER: TrashedElementDto = {
	elementId: { type: "folder", id: "folder-science" },
	name: "Science",
	trashedAt: new Date().toISOString(),
	descendantCount: 0,
};

function renderRow(active = false) {
	renderWithProviders(
		<TrashRow
			item={TRASHED_FOLDER}
			active={active}
			retentionDays={30}
			onDelete={vi.fn()}
		/>,
	);
}

describe("TrashRow", () => {
	it("Should describe the element's link with its countdown when the trash has a retention period", () => {
		// Arrange & Act

		renderRow();

		// Assert

		const link = screen.getByRole("link", { name: "Science" });
		expect(link).toHaveAttribute("href", "/folder/folder-science");
		expect(link).toHaveAccessibleDescription(/\d/);
		expect(link).not.toHaveAttribute("aria-current");
	});

	it("Should mark the element's link as current when its element is open", () => {
		// Arrange & Act

		renderRow(true);

		// Assert

		expect(screen.getByRole("link", { name: "Science" })).toHaveAttribute(
			"aria-current",
			"page",
		);
	});

	it("Should open the element when its link is pressed with Enter", async () => {
		// Arrange

		const user = userEvent.setup();
		renderRow();
		screen.getByRole("link", { name: "Science" }).focus();

		// Act

		await user.keyboard("{Enter}");

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"/folder/folder-science",
		);
	});

	it("Should open the element when the row is clicked outside its link", async () => {
		// Arrange

		const user = userEvent.setup();
		renderRow();

		// Act

		await user.click(
			screen
				.getByRole("link", { name: "Science" })
				.closest(".mantine-NavLink-root")!,
		);

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"/folder/folder-science",
		);
	});

	it("Should name each button after its element when rendered", () => {
		// Arrange & Act

		renderRow();

		// Assert

		expect(
			screen.getByRole("button", { name: "Restore Science" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Delete permanently Science" }),
		).toBeInTheDocument();
	});

	it.each([
		["link", "Science", "Science"],
		["button", "Restore Science", "Restore"],
		["button", "Delete permanently Science", "Delete permanently"],
	])(
		"Should show its tooltip when the %s '%s' is hovered",
		async (role, name, tooltip) => {
			// Arrange

			const user = userEvent.setup();
			renderRow();

			// Act

			await user.hover(screen.getByRole(role, { name }));

			// Assert

			expect(await screen.findByRole("tooltip")).toHaveTextContent(
				tooltip,
			);
		},
	);
});
