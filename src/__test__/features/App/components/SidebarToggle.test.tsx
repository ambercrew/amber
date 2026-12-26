import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SidebarToggle from "../../../../features/App/components/SidebarToggle";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

describe("SidebarToggle", () => {
	it.each(["left", "right"] as const)(
		"Should call onToggle when the %s sidebar's button is clicked",
		async side => {
			// Arrange

			const onToggle = vi.fn();
			const user = userEvent.setup();
			renderWithProviders(
				<SidebarToggle
					side={side}
					coversPage={false}
					onToggle={onToggle}
				/>,
			);

			// Act

			await user.click(
				screen.getByRole("button", { name: `Toggle ${side} sidebar` }),
			);

			// Assert

			expect(onToggle).toHaveBeenCalledOnce();
		},
	);

	it("Should say that it closes the sidebar when the sidebar covers the page", () => {
		// Arrange & Act

		renderWithProviders(
			<SidebarToggle side="left" coversPage onToggle={vi.fn()} />,
		);

		// Assert

		expect(
			screen.getByRole("button", { name: "Close left sidebar" }),
		).toBeInTheDocument();
	});
});
