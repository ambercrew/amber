import { act, renderHook, waitFor } from "@testing-library/react";
import { usePriorityControls } from "../../../components/PrioritySlider/usePriorityControls";
import { resolvePriority } from "../../../api/elements/api/elementsApi";
import { fakeResolvePriority } from "../../test-utils/fakeResolvePriority";

vi.mock(import("../../../api/elements/api/elementsApi.ts"));

describe("usePriorityControls", () => {
	it("Should take over the reloaded position when the user has not picked one", async () => {
		// Arrange

		vi.mocked(resolvePriority).mockImplementation(fakeResolvePriority(5));
		const onCommit = vi.fn();
		const { result, rerender } = renderHook(
			({ position }) =>
				usePriorityControls({
					elementId: null,
					position,
					onCommit,
				}),
			{ initialProps: { position: 3 } },
		);
		await waitFor(() => expect(result.current.percentile).toBe(50));

		// Act

		rerender({ position: 4 });

		// Assert

		await waitFor(() => expect(result.current.percentile).toBe(75));
		expect(result.current.position).toBe(4);
		expect(onCommit).not.toHaveBeenCalled();
	});

	it("Should take over a reloaded position when the user's pick was saved", async () => {
		// Arrange

		vi.mocked(resolvePriority).mockImplementation(fakeResolvePriority(5));
		const onCommit = vi.fn();
		const { result, rerender } = renderHook(
			({ position }) =>
				usePriorityControls({ elementId: null, position, onCommit }),
			{ initialProps: { position: 3 } },
		);
		onCommit.mockImplementation((position: number) =>
			rerender({ position }),
		);
		await act(async () => result.current.handlePositionChange(2));
		expect(result.current.position).toBe(2);
		expect(result.current.percentile).toBe(25);

		// Act

		rerender({ position: 5 });

		// Assert

		await waitFor(() => expect(result.current.percentile).toBe(100));
		expect(result.current.position).toBe(5);
	});

	it("Should go back to the saved position and show the error when saving fails", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => undefined);
		vi.mocked(resolvePriority).mockImplementation(fakeResolvePriority(5));
		const { result } = renderHook(() =>
			usePriorityControls({
				elementId: null,
				position: 3,
				onCommit: () => Promise.reject(new Error("Save failed")),
			}),
		);

		// Act

		await act(async () => result.current.handlePositionChange(2));

		// Assert

		expect(result.current.position).toBe(3);
		expect(result.current.percentile).toBe(50);
		expect(result.current.errorMessage).toContain("Save failed");
	});
});
