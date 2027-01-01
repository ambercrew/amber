import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import useFileDrop from "../../../../features/Ai/hooks/useFileDrop";

const PICTURE = new File(["x"], "a.png", { type: "image/png" });
const OTHER = new File(["x"], "a.zip", { type: "application/zip" });

function Area({ onDropFiles }: { onDropFiles: (files: File[]) => void }) {
	const { isDraggingFiles, dropProps } = useFileDrop(onDropFiles);
	return (
		<div {...dropProps} data-testid="area" data-dragging={isDraggingFiles}>
			<textarea aria-label="Message" />
		</div>
	);
}

/** Drags over the field and drops there; returns whether each event was taken from the browser. */
function dragAndDrop(types: string[], files: File[]) {
	const field = screen.getByLabelText("Message");
	const init = { dataTransfer: { types, files, dropEffect: "" } };
	const dragOver = createEvent.dragOver(field, init);
	const drop = createEvent.drop(field, init);
	fireEvent(field, dragOver);
	fireEvent(field, drop);
	return [dragOver.defaultPrevented, drop.defaultPrevented];
}

describe("useFileDrop", () => {
	it("Should leave the drag to the browser when text is dragged", () => {
		// Arrange

		const onDropFiles = vi.fn();
		render(<Area onDropFiles={onDropFiles} />);

		// Act

		const taken = dragAndDrop(["text/plain", "text/html"], []);

		// Assert

		expect(taken).toEqual([false, false]);
		expect(onDropFiles).not.toHaveBeenCalled();
	});

	it("Should take every file when files are dropped", () => {
		// Arrange

		const onDropFiles = vi.fn();
		render(<Area onDropFiles={onDropFiles} />);

		// Act

		const taken = dragAndDrop(["Files"], [PICTURE, OTHER]);

		// Assert

		expect(taken).toEqual([true, true]);
		expect(onDropFiles).toHaveBeenCalledExactlyOnceWith([PICTURE, OTHER]);
		expect(screen.getByTestId("area")).toHaveAttribute(
			"data-dragging",
			"false",
		);
	});

	it("Should be dragging until the files leave the area when they're held over it", () => {
		// Arrange

		render(<Area onDropFiles={vi.fn()} />);
		const area = screen.getByTestId("area");
		const field = screen.getByLabelText("Message");
		const isDragging = () => area.getAttribute("data-dragging");

		// Act

		fireEvent.dragOver(area, { dataTransfer: { types: ["Files"] } });
		const over = isDragging();
		fireEvent(
			area,
			new MouseEvent("dragleave", {
				bubbles: true,
				relatedTarget: field,
			}),
		);
		const overField = isDragging();
		fireEvent(
			area,
			new MouseEvent("dragleave", {
				bubbles: true,
				relatedTarget: document.body,
			}),
		);

		// Assert

		expect([over, overField, isDragging()]).toEqual([
			"true",
			"true",
			"false",
		]);
	});
});
