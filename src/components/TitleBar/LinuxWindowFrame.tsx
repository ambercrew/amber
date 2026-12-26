import { CSSProperties } from "react";
import { Box } from "@mantine/core";
import {
	dragLinuxWindow,
	WindowEdge,
} from "../../api/systemChrome/api/systemChromeApi";

const EDGE = "0.25rem";
const CORNER = "0.625rem";
const ON_TOP = { zIndex: "var(--mantine-z-index-max)" };

const EDGES: Record<WindowEdge, CSSProperties> = {
	North: { top: 0, left: 0, right: 0, height: EDGE, cursor: "ns-resize" },
	South: { bottom: 0, left: 0, right: 0, height: EDGE, cursor: "ns-resize" },
	West: { top: 0, bottom: 0, left: 0, width: EDGE, cursor: "ew-resize" },
	East: { top: 0, bottom: 0, right: 0, width: EDGE, cursor: "ew-resize" },
	// After the sides, so they're on top where they meet.
	NorthWest: { top: 0, left: 0, ...corner("nwse-resize") },
	NorthEast: { top: 0, right: 0, ...corner("nesw-resize") },
	SouthWest: { bottom: 0, left: 0, ...corner("nesw-resize") },
	SouthEast: { bottom: 0, right: 0, ...corner("nwse-resize") },
};

function corner(cursor: string): CSSProperties {
	return { width: CORNER, height: CORNER, cursor };
}

/**
 * What Linux leaves out for a window without its own title bar: a border to tell it from what's behind,
 * as its shadow is gone too, and strips along the edges to resize it by.
 */
export default function LinuxWindowFrame() {
	return (
		<>
			<Box
				pos="fixed"
				inset={0}
				bd="1px solid var(--mantine-color-default-border)"
				style={{ ...ON_TOP, pointerEvents: "none" }}
			/>
			{Object.entries(EDGES).map(([edge, style]) => (
				<div
					key={edge}
					role="presentation"
					data-window-edge={edge}
					style={{ position: "fixed", ...ON_TOP, ...style }}
					onMouseDown={event => {
						if (event.button !== 0) return;
						// Keeps the focus where it was.
						event.preventDefault();
						void dragLinuxWindow(edge as WindowEdge);
					}}
				/>
			))}
		</>
	);
}
