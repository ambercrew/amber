import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFilterMenu from "../../../components/ElementFilters/AddFilterMenu";
import { filterFieldGroups } from "../../../components/ElementFilters/utils/filterFieldMeta";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

function render() {
	const onSelect = vi.fn();

	renderWithProviders(<AddFilterMenu onSelect={onSelect} />);

	return { onSelect };
}

describe("AddFilterMenu", () => {
	it("Should list every filter field in group order when the menu is opened", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await user.click(screen.getByRole("button", { name: "Filter" }));

		// Assert

		const items = await screen.findAllByRole("option");
		expect(items.map(item => item.textContent)).toEqual(
			filterFieldGroups.flatMap(group =>
				group.fields.map(meta => meta.label),
			),
		);
	});

	it("Should show a heading for each group when the menu is opened", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await user.click(screen.getByRole("button", { name: "Filter" }));

		// Assert

		for (const group of filterFieldGroups) {
			expect(await screen.findByText(group.label)).toBeInTheDocument();
		}
	});

	it("Should call onSelect with the field when an option is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSelect } = render();
		await user.click(screen.getByRole("button", { name: "Filter" }));

		// Act

		await user.click(await screen.findByRole("option", { name: "Tags" }));

		// Assert

		expect(onSelect).toHaveBeenCalledWith("tags");
	});

	it("Should add the first match when Enter is pressed after typing", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSelect } = render();
		await user.click(screen.getByRole("button", { name: "Filter" }));
		const search = screen.getByRole("textbox", { name: "Search filters" });
		await waitFor(() => expect(search).toHaveFocus());

		// Act

		await user.keyboard("LAP{Enter}");

		// Assert

		expect(onSelect).toHaveBeenCalledExactlyOnceWith("lapses");
	});

	it("Should list only the matches under their headings when searched", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await user.click(screen.getByRole("button", { name: "Filter" }));

		// Act

		await user.type(
			screen.getByRole("textbox", { name: "Search filters" }),
			"last",
		);

		// Assert

		expect(
			screen.getAllByRole("option").map(option => option.textContent),
		).toEqual(["Last modified", "Last reviewed"]);
		expect(screen.queryByText("Origin")).not.toBeInTheDocument();
	});

	it("Should say so when nothing matches the search", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await user.click(screen.getByRole("button", { name: "Filter" }));

		// Act

		await user.type(
			screen.getByRole("textbox", { name: "Search filters" }),
			"xyz",
		);

		// Assert

		expect(screen.getByText("No filters found")).toBeInTheDocument();
	});

	it("Should focus the button again with an empty search when closed with Escape", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		const button = screen.getByRole("button", { name: "Filter" });
		await user.click(button);
		const search = screen.getByRole("textbox", { name: "Search filters" });
		await waitFor(() => expect(search).toHaveFocus());

		// Act

		await user.keyboard("tag{Escape}");

		// Assert

		await waitFor(() => expect(button).toHaveFocus());
		expect(search).toHaveValue("");
	});
});
