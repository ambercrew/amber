import { MantineProvider, Menu, Select } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { theme } from "../theme";

describe("theme", () => {
	it("Should float a menu as fixed when it's open", () => {
		// Arrange & Act

		render(
			<MantineProvider theme={theme}>
				<Menu opened>
					<Menu.Target>
						<button type="button">Actions</button>
					</Menu.Target>
					<Menu.Dropdown>
						<Menu.Item>Rename</Menu.Item>
					</Menu.Dropdown>
				</Menu>
			</MantineProvider>,
		);

		// Assert

		expect(screen.getByRole("menu")).toHaveAttribute("data-fixed");
	});

	it("Should float a select's list as fixed when it's open", () => {
		// Arrange & Act

		render(
			<MantineProvider theme={theme}>
				<Select data={["One"]} dropdownOpened />
			</MantineProvider>,
		);

		// Assert

		expect(
			screen.getByRole("option", { name: "One" }).closest("[data-fixed]"),
		).not.toBeNull();
	});
});
