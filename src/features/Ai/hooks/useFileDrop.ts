import { DragEvent, useState } from "react";

/**
 * Props that let an area take dropped files, and whether some are held over it. Only drags with files are touched, so
 * text can still be dragged into the fields inside.
 */
function useFileDrop(onDropFiles: (files: File[]) => void) {
	const [isDraggingFiles, setIsDraggingFiles] = useState(false);

	const dropProps = {
		onDragOver: (event: DragEvent) => {
			if (!hasFiles(event)) return;
			event.preventDefault();
			event.dataTransfer.dropEffect = "copy";
			setIsDraggingFiles(true);
		},
		onDragLeave: (event: DragEvent) => {
			// Also fired on moving between the elements inside.
			if (
				!event.currentTarget.contains(
					event.relatedTarget as Node | null,
				)
			)
				setIsDraggingFiles(false);
		},
		onDrop: (event: DragEvent) => {
			if (!hasFiles(event)) return;
			event.preventDefault();
			setIsDraggingFiles(false);
			onDropFiles(Array.from(event.dataTransfer.files));
		},
	};
	return { isDraggingFiles, dropProps };
}

function hasFiles(event: DragEvent): boolean {
	return event.dataTransfer.types.includes("Files");
}

export default useFileDrop;
