import { KeyboardEvent, Ref, useLayoutEffect, useRef, useState } from "react";
import { Textarea, TextareaProps } from "@mantine/core";
import { useMergedRef } from "@mantine/hooks";

interface SubmitTextareaProps extends Omit<
	TextareaProps,
	"autosize" | "onSubmit" | "value"
> {
	value: string;
	/** Called on Enter; Shift+Enter starts a new line. */
	onSubmit: () => void;
	ref?: Ref<HTMLTextAreaElement>;
}

/** The AI chat's text field, growing with its text; `onKeyDown` can keep a key by preventing its default. */
function SubmitTextarea({
	value,
	onSubmit,
	onKeyDown,
	ref,
	...props
}: SubmitTextareaProps) {
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const mergedRef = useMergedRef(textareaRef, ref);

	// Autosize rounds the measured height, leaving a sub-pixel overflow that shows a scrollbar; only allow scrolling past maxRows.
	const [overflowing, setOverflowing] = useState(false);
	useLayoutEffect(() => {
		const node = textareaRef.current;
		if (node) setOverflowing(node.scrollHeight - node.clientHeight > 1);
	}, [value]);

	function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
		onKeyDown?.(e);
		// While composing, Enter picks what an IME suggests.
		if (
			e.defaultPrevented ||
			e.key !== "Enter" ||
			e.shiftKey ||
			e.nativeEvent.isComposing
		)
			return;
		e.preventDefault();
		onSubmit();
	}

	return (
		<Textarea
			{...props}
			ref={mergedRef}
			autosize
			value={value}
			styles={{ input: { overflowY: overflowing ? "auto" : "hidden" } }}
			onKeyDown={handleKeyDown}
		/>
	);
}

export default SubmitTextarea;
