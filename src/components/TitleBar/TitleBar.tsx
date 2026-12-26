import { CSSProperties, MouseEvent, ReactNode } from "react";
import { Box, Divider, Group, Overlay } from "@mantine/core";
import { dragLinuxWindow } from "../../api/systemChrome/api/systemChromeApi";
import {
	MODAL_TRANSITION_DURATION_MS,
	MOTION_EASING,
} from "../../config/motion";
import useAppSelector from "../../hooks/useAppSelector";
import { useMotionDuration } from "../../hooks/useMotionDuration";
import { selectSettings } from "../../stores/settings/settingsSelectors";
import { TITLE_BAR_HEIGHT, TITLE_BAR_Z_INDEX } from "../../config/layout";
import { isLinux, isMacOS, isMobile } from "../../utils/tauriUtils";
import { COMPACT_SPACING } from "../FloatingMenuBar/floatingMenuBarItems";
import LinuxWindowFrame from "./LinuxWindowFrame";
import WindowControls from "./WindowControls";
import { useWindowState } from "./useWindowState";

// What macOS's own window buttons take at 100% zoom, placed by `macos_window_buttons.rs`.
const MACOS_BUTTONS_WIDTH = "4.75rem";

const BORDER =
	"1px solid var(--app-shell-border-color, var(--mantine-color-default-border))";

/** An end of the bar: as wide as the panel under it, and never narrower than its controls. */
const END_STYLE: CSSProperties = {
	position: "relative",
	// Keeps `PanelTop` above its background and below its controls.
	isolation: "isolate",
	flexShrink: 0,
	// Not part of `width`, so that moves exactly as the panel does until the end holds only its content.
	minWidth: "max-content",
	backgroundColor: "var(--mantine-color-body)",
	borderBottom: BORDER,
	...moveWithPanels("width"),
};

const NAVBAR_WIDTH = "var(--app-shell-navbar-offset, 0rem)";
const ASIDE_WIDTH = "var(--app-shell-aside-offset, 0rem)";
// Leaves a closed panel's border just outside the window.
const PANEL_TOP_INSET = "-1px";

interface TitleBarProps {
	/** Shown at the left, over the navbar while it's open. */
	left?: ReactNode;
	/** Shown beside the window buttons, over the aside while it's open. */
	right?: ReactNode;
	/** The page's header. */
	children?: ReactNode;
}

/**
 * The desktop window's title bar, whose ends continue the open panels up to the window's top. It moves
 * the window by whatever isn't a control.
 */
export default function TitleBar(props: TitleBarProps) {
	if (isMobile()) return null;
	return <DesktopTitleBar {...props} />;
}

function DesktopTitleBar({ left, right, children }: TitleBarProps) {
	const windowState = useWindowState();
	const zoom = useAppSelector(
		state => (selectSettings(state)?.zoomPercentage ?? 100) / 100,
	);
	const showsMacOSButtons = isMacOS() && !windowState.fullscreen;

	return (
		<>
			<Group
				data-tauri-drag-region="deep"
				onMouseDown={isLinux() ? dragWindowOnLinux : undefined}
				pos="fixed"
				top={0}
				left={0}
				right={0}
				h={TITLE_BAR_HEIGHT}
				gap={0}
				align="stretch"
				wrap="nowrap"
				style={{
					zIndex: TITLE_BAR_Z_INDEX,
					userSelect: "none",
				}}>
				<Group
					gap="xs"
					pl={showsMacOSButtons ? 0 : COMPACT_SPACING}
					wrap="nowrap"
					style={{
						...END_STYLE,
						width: NAVBAR_WIDTH,
					}}>
					<PanelTop
						left={PANEL_TOP_INSET}
						width={NAVBAR_WIDTH}
						style={{ borderRight: BORDER }}
					/>
					{showsMacOSButtons && (
						<Box
							data-testid="macos-window-buttons"
							// Zooming the page doesn't scale them.
							w={`calc(${MACOS_BUTTONS_WIDTH} / ${zoom})`}
							style={{ flexShrink: 0 }}
						/>
					)}
					<PageControls>{left}</PageControls>
				</Group>
				<Box
					flex={1}
					miw={0}
					bg="var(--mantine-color-body)"
					// Some more room beside an open panel, and none once it's closed.
					pl={`min(var(--mantine-spacing-xs), ${NAVBAR_WIDTH})`}
					pr={`min(var(--mantine-spacing-xs), ${ASIDE_WIDTH})`}
					style={{
						borderBottom: BORDER,
						...moveWithPanels("padding"),
					}}>
					<PageControls>{children}</PageControls>
				</Box>
				{/* Against the window's edge, so its toggle stays put as the aside opens and closes. */}
				<Group
					gap="xs"
					pr={isMacOS() ? "xs" : 0}
					wrap="nowrap"
					justify="flex-end"
					style={{
						...END_STYLE,
						width: ASIDE_WIDTH,
					}}>
					<PanelTop
						right={PANEL_TOP_INSET}
						width={ASIDE_WIDTH}
						style={{ borderLeft: BORDER }}
					/>
					<PageControls>{right}</PageControls>
					{!isMacOS() && (
						<Group h="100%" gap={0} wrap="nowrap">
							{right && (
								<Divider orientation="vertical" my="sm" />
							)}
							<WindowControls maximized={windowState.maximized} />
						</Group>
					)}
				</Group>
				<TitleBarOverlay />
			</Group>
			{isLinux() && !windowState.maximized && !windowState.fullscreen && (
				<LinuxWindowFrame />
			)}
		</>
	);
}

/** The bar's controls that act on the page, which `theme.css` turns off while a modal is open. */
function PageControls({ children }: { children: ReactNode }) {
	if (!children) return null;
	return (
		<Box
			data-page-controls
			h="100%"
			style={{
				display: "grid",
				// No wider than the bar has room for, so the page's name is cut off instead.
				gridTemplateColumns: "minmax(0, 1fr)",
				alignItems: "center",
			}}>
			{children}
		</Box>
	);
}

/** Darkens the bar as a modal's overlay does the page, shown by `theme.css` while one is open. */
function TitleBarOverlay() {
	const duration = useMotionDuration(MODAL_TRANSITION_DURATION_MS);
	return (
		<Overlay
			data-title-bar-overlay
			style={{
				pointerEvents: "none",
				transition: `opacity ${duration}ms ${MOTION_EASING}`,
			}}
		/>
	);
}

interface PanelTopProps {
	left?: string;
	right?: string;
	width: string;
	style: CSSProperties;
}

/** Continues a panel up to the window's top, behind the controls there, its edge moving as the panel's does. */
function PanelTop({ width, style, ...position }: PanelTopProps) {
	return (
		<Box
			pos="absolute"
			top={0}
			// Over the bar's bottom border.
			bottom={PANEL_TOP_INSET}
			{...position}
			w={`calc(${width} + 1px)`}
			bg="var(--sidebar-bg)"
			style={{ zIndex: -1, ...moveWithPanels("width"), ...style }}
		/>
	);
}

/** Changes `properties` in step with the panels opening and closing, and at once while one is being resized. */
function moveWithPanels(properties: string): CSSProperties {
	return {
		transitionProperty: properties,
		transitionDuration: "var(--app-shell-transition-duration)",
		transitionTimingFunction: "var(--app-shell-transition-timing-function)",
	};
}

/** Moves the window as Tauri's drag region does elsewhere; a double click is still left to that. */
function dragWindowOnLinux(event: MouseEvent<HTMLElement>) {
	const pressed = (event.target as Element).closest(
		"button, label, [data-tauri-drag-region]",
	);
	if (
		event.button === 0 &&
		event.detail === 1 &&
		pressed === event.currentTarget
	)
		void dragLinuxWindow();
}
