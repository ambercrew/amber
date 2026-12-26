import { Outlet } from "react-router";
import { AppShell, ScrollArea } from "@mantine/core";
import { useChromeInsets } from "../../../hooks/useChromeInsets";
import { useChromeSpace } from "../../../hooks/useChromeSpace";
import { searchHighlightHostProps } from "../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightHost";

interface AppMainProps {
	onMainScrollElement: (element: HTMLElement | null) => void;
	onVisibleAreaElement: (element: HTMLElement | null) => void;
}

/** The routed page, in the scroll area the header and footer float over. */
export default function AppMain({
	onMainScrollElement,
	onVisibleAreaElement,
}: AppMainProps) {
	const insets = useChromeInsets();

	// Chrome floats above the scroll viewport, so its space is padding there.
	const { header: headerSpace, footer: footerSpace } = useChromeSpace();

	return (
		<AppShell.Main
			p={0}
			style={{
				position: "fixed",
				minHeight: 0,
				top: 0,
				bottom: 0,
				insetInlineStart: "var(--app-shell-navbar-offset, 0rem)",
				insetInlineEnd: "var(--app-shell-aside-offset, 0rem)",
				transitionProperty: "inset-inline-start, inset-inline-end",
			}}>
			<ScrollArea
				h="100%"
				scrollbars="y"
				viewportRef={onMainScrollElement}
				viewportProps={{
					...searchHighlightHostProps,
					style: {
						// Opaque, so Chromium scrolls it on the compositor; otherwise it repaints every frame (slow with many equations).
						backgroundColor: "var(--mantine-color-body)",
						paddingInline: "var(--app-shell-padding)",
						paddingTop: `calc(${headerSpace} + var(--app-shell-padding))`,
						paddingBottom: `calc(${footerSpace} + var(--app-shell-padding))`,
						scrollPaddingTop: headerSpace,
						scrollPaddingBottom: footerSpace,
					},
				}}
				styles={{
					scrollbar: {
						top: insets.top,
						bottom: insets.bottom,
						// Keeps Mantine's own hover fade alongside the inset animation.
						transition: `${insets.transition}, background-color 150ms ease, opacity 150ms ease`,
					},
					content: { display: "block" },
				}}>
				<Outlet />
			</ScrollArea>
			{/* What the header and footer leave visible, for floating menus to stay inside. */}
			<div
				ref={onVisibleAreaElement}
				aria-hidden
				style={{
					position: "absolute",
					insetInline: 0,
					top: insets.top,
					bottom: insets.bottom,
					transition: insets.transition,
					visibility: "hidden",
					pointerEvents: "none",
				}}
			/>
		</AppShell.Main>
	);
}
