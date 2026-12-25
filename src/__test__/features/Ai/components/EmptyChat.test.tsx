import { fireEvent, screen } from "@testing-library/react";
import { AnyElementDto } from "../../../../api/elements/dto/anyElementDto";
import EmptyChat from "../../../../features/Ai/components/EmptyChat";
import { setCurrentElement } from "../../../../stores/elements/elementsReducer";
import { setupStore } from "../../../../stores/store";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

describe("EmptyChat", () => {
	it("Should ask what a starter says when it's clicked", () => {
		// Arrange

		const store = setupStore();
		store.dispatch(
			setCurrentElement({
				type: "extract",
				data: {},
			} as unknown as AnyElementDto),
		);
		const onAsk = vi.fn();
		renderWithProviders(<EmptyChat onAsk={onAsk} />, { store });

		// Act

		fireEvent.click(
			screen.getByRole("button", { name: "Explain this extract" }),
		);

		// Assert

		expect(onAsk).toHaveBeenCalledWith("Explain this extract");
	});
});
