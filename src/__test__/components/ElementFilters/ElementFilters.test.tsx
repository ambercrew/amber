import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import ElementFilters from "../../../components/ElementFilters/ElementFilters";
import { ElementFilter } from "../../../api/savedQueries/dto/elementFilter";
import { createDefaultFilter } from "../../../components/ElementFilters/utils/createDefaultFilter";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

function render(filters: ElementFilter[] = []) {
	const onChange = vi.fn();

	renderWithProviders(
		<ElementFilters
			filters={filters}
			onChange={onChange}
			sources={[]}
			profiles={[]}
		/>,
	);

	return { onChange };
}

function Harness() {
	const [filters, setFilters] = useState<ElementFilter[]>([]);
	return (
		<>
			<ElementFilters
				filters={filters}
				onChange={setFilters}
				sources={[]}
				profiles={[]}
			/>
			<input aria-label="Elsewhere" />
		</>
	);
}

/** Adds a Content filter for "rust", leaving its editor open. */
async function addContentFilter(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Filter" }));
	await user.click(await screen.findByRole("option", { name: "Content" }));
	await waitFor(() =>
		expect(screen.getByPlaceholderText("Text")).toHaveFocus(),
	);
	await user.keyboard("rust");
}

describe("ElementFilters", () => {
	it("Should add a default filter for the field when one is picked from the menu", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onChange } = render();
		await user.click(screen.getByRole("button", { name: "Filter" }));

		// Act

		await user.click(await screen.findByRole("option", { name: "Name" }));

		// Assert

		expect(onChange).toHaveBeenCalledWith([
			expect.objectContaining({ field: "name" }),
		]);
	});

	it("Should drop only that filter when a chip's remove button is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const name = createDefaultFilter("name");
		const tags = createDefaultFilter("tags");
		const { onChange } = render([name, tags]);

		// Act

		await user.click(
			screen.getByRole("button", { name: "Remove Name filter" }),
		);

		// Assert

		expect(onChange).toHaveBeenCalledWith([tags]);
	});

	it("Should focus the new filter's field when it is picked with the keyboard", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<Harness />);
		await user.click(screen.getByRole("button", { name: "Filter" }));
		await waitFor(() =>
			expect(
				screen.getByRole("textbox", { name: "Search filters" }),
			).toHaveFocus(),
		);

		// Act

		await user.keyboard("content{Enter}");

		// Assert

		await waitFor(() =>
			expect(screen.getByPlaceholderText("Text")).toHaveFocus(),
		);
		await new Promise(resolve => setTimeout(resolve, 50));
		expect(screen.getByPlaceholderText("Text")).toHaveFocus();
	});

	it.each(["{Enter}", "{Escape}"])(
		"Should focus the Filter button when a new filter is finished with %s",
		async key => {
			// Arrange

			const user = userEvent.setup();
			renderWithProviders(<Harness />);
			await addContentFilter(user);

			// Act

			await user.keyboard(key);

			// Assert

			await waitFor(() =>
				expect(
					screen.getByRole("button", { name: "Filter" }),
				).toHaveFocus(),
			);
		},
	);

	it("Should focus the chip when a filter added earlier is edited", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<Harness />);
		await addContentFilter(user);
		await user.keyboard("{Enter}");
		const chip = screen.getByRole("button", {
			name: "Edit Content filter",
		});
		await user.click(chip);
		await waitFor(() =>
			expect(screen.getByPlaceholderText("Text")).toHaveFocus(),
		);

		// Act

		await user.keyboard("{Enter}");

		// Assert

		await waitFor(() => expect(chip).toHaveFocus());
	});

	it("Should leave the focus where the user clicked when that closes a new filter", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<Harness />);
		await addContentFilter(user);
		const elsewhere = screen.getByRole("textbox", { name: "Elsewhere" });

		// Act

		await user.click(elsewhere);
		await new Promise(resolve => setTimeout(resolve, 50));

		// Assert

		expect(screen.queryByPlaceholderText("Text")).not.toBeInTheDocument();
		expect(elsewhere).toHaveFocus();
	});
});
