import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FloatingMenuBar from "../../../components/FloatingMenuBar/FloatingMenuBar";
import { OpenIcon } from "../../../config/icons";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

function renderBar(disabledReason?: string) {
	const onClick = vi.fn();
	renderWithProviders(
		<FloatingMenuBar
			layout="rows"
			items={[
				{
					name: "open",
					title: "Open",
					label: "Open",
					row: 2,
					Icon: OpenIcon,
					disabledReason,
					onClick,
				},
			]}
		/>,
	);
	return onClick;
}

describe("FloatingMenuBar", () => {
	it("Should keep a button in place but not run it when it has a disabled reason", async () => {
		// Arrange

		const onClick = renderBar("Nothing to open");
		const button = screen.getByRole("button", { name: "Open" });

		// Act

		await userEvent.click(button);

		// Assert

		expect(button).toHaveAttribute("aria-disabled", "true");
		expect(onClick).not.toHaveBeenCalled();
	});

	it("Should run a button when it has no disabled reason", async () => {
		// Arrange

		const onClick = renderBar();

		// Act

		await userEvent.click(screen.getByRole("button", { name: "Open" }));

		// Assert

		expect(onClick).toHaveBeenCalled();
	});
});
