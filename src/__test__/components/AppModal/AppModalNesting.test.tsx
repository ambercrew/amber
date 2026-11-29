import { fireEvent, screen } from "@testing-library/react";
import AppModal from "../../../components/AppModal/AppModal";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

function Nested({
	innerOpened,
	onOuterClose,
	onInnerClose,
}: {
	innerOpened: boolean;
	onOuterClose: () => void;
	onInnerClose: () => void;
}) {
	return (
		<AppModal opened onClose={onOuterClose} title="Outer">
			<AppModal opened={innerOpened} onClose={onInnerClose} title="Inner">
				Inner body
			</AppModal>
		</AppModal>
	);
}

/** Opens the inner modal after the outer one, as a user would. */
function renderNested() {
	const onOuterClose = vi.fn();
	const onInnerClose = vi.fn();
	const props = { onOuterClose, onInnerClose };
	const { rerender } = renderWithProviders(
		<Nested innerOpened={false} {...props} />,
	);
	rerender(<Nested innerOpened {...props} />);
	return props;
}

describe("AppModal nesting", () => {
	it("Should close only the modal on top when escape is pressed", () => {
		// Arrange

		const { onOuterClose, onInnerClose } = renderNested();

		// Act

		fireEvent.keyDown(screen.getByText("Inner body"), { key: "Escape" });

		// Assert

		expect(onInnerClose).toHaveBeenCalledTimes(1);
		expect(onOuterClose).not.toHaveBeenCalled();
	});

	it("Should close the modal when escape is pressed and it is the only one", () => {
		// Arrange

		const onClose = vi.fn();
		renderWithProviders(
			<AppModal opened onClose={onClose} title="Only">
				Body
			</AppModal>,
		);

		// Act

		fireEvent.keyDown(screen.getByText("Body"), { key: "Escape" });

		// Assert

		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
