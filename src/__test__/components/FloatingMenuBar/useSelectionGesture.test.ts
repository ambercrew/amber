import { fireEvent, renderHook } from "@testing-library/react";
import { useSelectionGesture } from "../../../components/FloatingMenuBar/useSelectionGesture";

function press(times: number) {
	for (let i = 0; i < times; i++) fireEvent.pointerDown(document.body);
}

describe("useSelectionGesture", () => {
	it.each([
		{ presses: 1, waits: false },
		{ presses: 2, waits: true },
		{ presses: 3, waits: false },
	])(
		"Should wait ($waits) when the selection was made with $presses quick presses",
		({ presses, waits }) => {
			// Arrange

			const { result } = renderHook(() => useSelectionGesture());

			// Act

			press(presses);

			// Assert

			expect(result.current.getOpenDelay() > 0).toBe(waits);
		},
	);

	it("Should not wait when a drag follows a key press", () => {
		// Arrange

		const { result } = renderHook(() => useSelectionGesture());
		fireEvent.keyDown(document.body, { key: "Shift" });
		expect(result.current.getOpenDelay()).toBeGreaterThan(0);

		// Act

		press(1);

		// Assert

		expect(result.current.getOpenDelay()).toBe(0);
	});

	it("Should tell where a triple click was made until another gesture", () => {
		// Arrange

		const { result } = renderHook(() => useSelectionGesture());

		// Act

		press(3);

		// Assert

		expect(result.current.getTripleClick()).not.toBeNull();
		press(1);
		fireEvent.keyDown(document.body, { key: "Shift" });
		expect(result.current.getTripleClick()).toBeNull();
	});
});
