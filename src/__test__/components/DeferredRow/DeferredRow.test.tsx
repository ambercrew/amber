import { render, screen } from "@testing-library/react";
import DeferredRow from "../../../components/DeferredRow/DeferredRow";

function row(fastScrolling: boolean) {
	return (
		<DeferredRow
			fastScrolling={fastScrolling}
			name="Rust"
			height={36}
			indent={0}>
			<button type="button">Open Rust</button>
		</DeferredRow>
	);
}

describe("DeferredRow", () => {
	it("Should show only the name when mounted during a fast scroll", () => {
		// Arrange & Act

		render(row(true));

		// Assert

		expect(screen.getByText("Rust")).toHaveStyle({ height: "36px" });
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
	});

	it("Should show its content when the scrolling slows down", () => {
		// Arrange

		const { rerender } = render(row(true));

		// Act

		rerender(row(false));

		// Assert

		expect(screen.getByRole("button")).toBeInTheDocument();
		expect(screen.queryByText("Rust")).not.toBeInTheDocument();
	});

	it("Should keep its content and focus when a fast scroll starts later", () => {
		// Arrange

		const { rerender } = render(row(false));
		screen.getByRole("button").focus();

		// Act

		rerender(row(true));

		// Assert

		expect(screen.getByRole("button")).toHaveFocus();
	});
});
