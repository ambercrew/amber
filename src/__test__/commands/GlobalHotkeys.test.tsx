import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import GlobalHotkeys from "../../commands/GlobalHotkeys";
import { paths } from "../../paths";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../test-utils/renderWithProviders";

describe("GlobalHotkeys", () => {
	it("Should open the Browser, then Home, when Alt+B and Alt+H are pressed in a text field", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(
			<>
				<GlobalHotkeys />
				<input />
			</>,
		);
		const location = screen.getByTestId(LOCATION_DISPLAY_TEST_ID);
		const input = screen.getByRole("textbox");
		await user.click(input);

		// Act

		await user.keyboard("{Alt>}b{/Alt}");
		const afterAltB = location.textContent;
		await user.keyboard("{Alt>}h{/Alt}");
		const afterAltH = location.textContent;

		// Assert

		expect(afterAltB).toBe(paths.browser());
		expect(afterAltH).toBe(paths.root());
		expect(input).toHaveValue("");
	});
});
