import { CSSProperties, ReactNode } from "react";
import { useRowShown } from "../../hooks/useRowShown";

interface DeferredRowProps {
	/** From `useFastScroll`. */
	fastScrolling: boolean;
	/** All that's shown until the scrolling slows down. */
	name: string;
	/** In px: the virtualizer's size for the row, so nothing moves when its content replaces the name. */
	height: number;
	/** Where the name starts in the row's content, past its icon. */
	indent: CSSProperties["paddingInlineStart"];
	children: ReactNode;
}

/** A virtualized list's row that shows only its name while scrolled past too fast to read. */
export default function DeferredRow({
	fastScrolling,
	name,
	height,
	indent,
	children,
}: DeferredRowProps) {
	const shown = useRowShown(fastScrolling);
	if (shown) return children;

	return (
		// Plain, as a whole screenful mounts at every step.
		<div
			style={{
				height,
				lineHeight: `${height}px`,
				paddingInlineStart: indent,
				fontSize: "var(--mantine-font-size-sm)",
				overflow: "hidden",
				textOverflow: "ellipsis",
				whiteSpace: "nowrap",
			}}>
			{name}
		</div>
	);
}
