import { CSSProperties, ReactNode, useRef } from "react";
import AppTooltip from "../AppTooltip/AppTooltip";
import HoverTooltip from "../AppTooltip/HoverTooltip";

const TARGET_STYLE: CSSProperties = {
	width: "fit-content",
	maxWidth: "100%",
	minWidth: 0,
};
const TOOLTIP_MAX_WIDTH = "min(30rem, 90vw)";

interface TapTooltipProps {
	label: string;
	children: ReactNode;
}

/** Mounted from the start, as a tap is the first thing a cell hears of. */
function TapTooltip({ label, children }: TapTooltipProps) {
	const targetRef = useRef<HTMLDivElement>(null);
	return (
		<>
			<div ref={targetRef} style={TARGET_STYLE}>
				{children}
			</div>
			<AppTooltip
				label={label}
				target={targetRef}
				touch
				multiline
				maw={TOOLTIP_MAX_WIDTH}
			/>
		</>
	);
}

interface CellTooltipProps {
	/** Only called once the tooltip may show, as formatting it for every cell slows scrolling. */
	getLabel: () => string;
	/** Read once by the table, as a media query per cell slows scrolling. */
	coarsePointer: boolean;
	/** Also opens on tap; not for a link, which a tap follows. */
	touch?: boolean;
	children: ReactNode;
}

/** Shows what a cell has no room for. */
export default function CellTooltip({
	getLabel,
	coarsePointer,
	touch = false,
	children,
}: CellTooltipProps) {
	if (touch && coarsePointer) {
		return <TapTooltip label={getLabel()}>{children}</TapTooltip>;
	}
	return (
		<HoverTooltip label={getLabel} multiline maw={TOOLTIP_MAX_WIDTH}>
			<div style={TARGET_STYLE}>{children}</div>
		</HoverTooltip>
	);
}
