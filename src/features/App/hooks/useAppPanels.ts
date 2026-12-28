import { useRef, useState } from "react";
import {
	AppShellResizeSection,
	useAppShellResize,
	useMantineTheme,
} from "@mantine/core";
import { useMediaQuery, useViewportSize } from "@mantine/hooks";
import { useIsSmallScreen } from "../../../hooks/useIsSmallScreen";
import { useCloseSidebarOnSmallScreenNavigation } from "../../../hooks/useCloseSidebarOnSmallScreenNavigation";
import useBackButtonPress from "../../../hooks/useBackButtonPress";
import { BackButtonPriority } from "../../../managers/backButtonManager";

/** The width of either panel until it's dragged. */
export const PANEL_DEFAULT = 320;
const SIDEBAR_MIN = 160;
// Room for the AI chat's input, and more than its end of the title bar holds.
const ASIDE_MIN = 240;
// Dragging a panel narrower than this collapses it.
const PANEL_COLLAPSE_AT = 120;

/** The sidebar and side panel: whether each is open, and their resize handles. */
export function useAppPanels() {
	const isSmallScreen = useIsSmallScreen();
	// Up to here, two open panels would leave the page narrower than a phone, or cover each other.
	const { breakpoints } = useMantineTheme();
	const fitsOnePanel =
		useMediaQuery(`(max-width: ${breakpoints.md})`) ?? false;
	const [sidebarExpanded, setSidebarExpanded] = useState(!isSmallScreen);
	const [asideExpanded, setAsideExpanded] = useState(false);
	// The window shrank with both open: the side panel stays, as it's only ever opened on purpose.
	if (fitsOnePanel && sidebarExpanded && asideExpanded)
		setSidebarExpanded(false);

	const { width: viewportWidth } = useViewportSize();
	// Width each panel had before a drag collapsed it, keyed by panel.
	const dragCollapsed = useRef<
		Partial<Record<AppShellResizeSection, number | undefined>>
	>({});
	const sidebarMax = viewportWidth ? viewportWidth * 0.4 : Infinity;
	const asideMax = viewportWidth ? viewportWidth * 0.35 : Infinity;
	const resize = useAppShellResize({
		navbar: {
			min: SIDEBAR_MIN,
			max: sidebarMax,
			collapseThreshold: PANEL_COLLAPSE_AT,
			label: "Resize sidebar",
		},
		aside: {
			min: ASIDE_MIN,
			max: asideMax,
			collapseThreshold: PANEL_COLLAPSE_AT,
			label: "Resize side panel",
		},
		onCollapseChange: (section, collapsed) => {
			if (collapsed)
				dragCollapsed.current[section] = resize[section].size;
			else delete dragCollapsed.current[section];
			if (section === "navbar") setSidebarExpanded(!collapsed);
			if (section === "aside") setAsideExpanded(!collapsed);
		},
		onResizeEnd: () => {
			// Otherwise a panel collapsed by dragging reopens at its minimum width.
			for (const [section, width] of Object.entries(
				dragCollapsed.current,
			)) {
				const controller = resize[section as AppShellResizeSection];
				if (width === undefined) controller.reset();
				else controller.setSize(width);
			}
			dragCollapsed.current = {};
		},
	});

	useCloseSidebarOnSmallScreenNavigation(() => {
		setSidebarExpanded(false);
		setAsideExpanded(false);
	});

	// The panels cover the screen on small viewports, so back closes whichever
	// is on top — but only once nothing is layered over them.
	useBackButtonPress(
		() => {
			if (asideExpanded) setAsideExpanded(false);
			else setSidebarExpanded(false);
		},
		isSmallScreen && (sidebarExpanded || asideExpanded),
		BackButtonPriority.Low,
	);

	const showSidebar = (shown: boolean) => {
		setSidebarExpanded(shown);
		if (shown && fitsOnePanel) setAsideExpanded(false);
	};
	const showAside = (shown: boolean) => {
		setAsideExpanded(shown);
		if (shown && fitsOnePanel) setSidebarExpanded(false);
	};

	// Mantine applies the maximums only while dragging, so a smaller window needs them here too. The
	// widths themselves are kept, for when there's room again.
	const { navbar, aside } = resize;
	const sidebarWidth = Math.min(navbar.size ?? PANEL_DEFAULT, sidebarMax);
	const asideWidth = Math.min(aside.size ?? PANEL_DEFAULT, asideMax);

	return {
		resize: {
			...resize,
			navbar: { ...navbar, size: sidebarWidth },
			aside: { ...aside, size: asideWidth },
			sizes: { ...resize.sizes, navbar: sidebarWidth, aside: asideWidth },
		},
		panelsCoverPage: isSmallScreen,
		sidebarExpanded,
		showSidebar,
		asideExpanded,
		showAside,
	};
}
