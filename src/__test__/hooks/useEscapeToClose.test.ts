import { act, renderHook } from "@testing-library/react";
import { useEscapeToClose } from "../../hooks/useEscapeToClose";

describe("useEscapeToClose", () => {
	it("Should close only the first listener when another one sees itself topmost too", () => {
		// Arrange

		const onFirstClose = vi.fn();
		const onSecondClose = vi.fn();
		renderHook(() => {
			useEscapeToClose(onFirstClose, true, () => true);
			useEscapeToClose(onSecondClose, true, () => true);
		});

		// Act

		act(() => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					cancelable: true,
				}),
			);
		});

		// Assert

		expect(onFirstClose).toHaveBeenCalledTimes(1);
		expect(onSecondClose).not.toHaveBeenCalled();
	});
});
