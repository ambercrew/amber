import { ReactNode, useEffect, useState } from "react";
import {
	AppShell,
	Tabs,
	Group,
	ActionIcon,
	ScrollArea,
	Box,
	FloatingIndicator,
} from "@mantine/core";
import { CloseIcon } from "../../config/icons";
import { SMALL_SCREEN_BREAKPOINT } from "../../hooks/useIsSmallScreen";
import { useSidebarTab } from "./useSidebarTab";
import AppTooltip from "../AppTooltip/AppTooltip";
import { COMPACT_SPACING } from "../FloatingMenuBar/floatingMenuBarItems";
import { MOTION_EASING } from "../../config/motion";
import { useMotionDuration } from "../../hooks/useMotionDuration";
import { isMobile } from "../../utils/tauriUtils";

export interface SidebarTab {
	value: string;
	title: string;
	icon: ReactNode;
	panel: ReactNode;
	/**
	 * Whether the sidebar scrolls the panel's content (default true); false when the panel
	 * handles its own height and scrolling.
	 */
	scrollable?: boolean;
	/**
	 * Whether the sidebar pads the panel's content (default true); false when the panel
	 * handles its own padding.
	 */
	padded?: boolean;
}

/** Narrower where the sidebar has no room for all of them. */
const TAB_WIDTH = "3rem";
const TAB_HEIGHT = "1.75rem";

interface CollapsibleSidebarProps {
	tabs: SidebarTab[];
	defaultValue: string;
	onCollapse: () => void;
	/** Side the collapse button is anchored to. Defaults to "right". */
	collapsePosition?: "left" | "right";
	/** Used to remember which tab were open last time the app was open. */
	localStorageKey: string;
}

function CollapsibleSidebar({
	tabs,
	defaultValue,
	onCollapse,
	collapsePosition = "right",
	localStorageKey,
}: CollapsibleSidebarProps) {
	const [value, setValue] = useSidebarTab(localStorageKey, defaultValue);
	const activeValue = tabs.some(tab => tab.value === value)
		? value
		: (tabs[0]?.value ?? "");
	const [listRef, setListRef] = useState<HTMLDivElement | null>(null);
	const [tabRefs, setTabRefs] = useState<
		Record<string, HTMLButtonElement | null>
	>({});
	const setTabRef = (tabValue: string) => (node: HTMLButtonElement | null) =>
		setTabRefs(refs =>
			refs[tabValue] === node ? refs : { ...refs, [tabValue]: node },
		);
	const motionDuration = useMotionDuration();
	// Lags a frame behind the active tab, so a newly shown panel starts transparent and fades in.
	// Driven from here, not the panel, because hidden panels sit in `<Activity>`, which drops their effects.
	const [revealedValue, setRevealedValue] = useState(activeValue);
	useEffect(() => {
		const frame = requestAnimationFrame(() =>
			setRevealedValue(activeValue),
		);
		return () => cancelAnimationFrame(frame);
	}, [activeValue]);

	return (
		<AppShell.Section
			grow
			style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
			<Tabs
				value={activeValue}
				onChange={v => v && setValue(v)}
				variant="pills"
				radius="sm"
				style={{
					"--tab-hover-color": "var(--tab-track-hover-bg)",
					flex: 1,
					display: "flex",
					flexDirection: "column",
					minHeight: 0,
				}}>
				<Group
					justify="center"
					p="sm"
					wrap="nowrap"
					style={{ position: "relative" }}>
					<Tabs.List
						ref={setListRef}
						miw={0}
						p={COMPACT_SPACING}
						bg="var(--tab-track-bg)"
						style={{
							position: "relative",
							flexWrap: "nowrap",
							borderRadius: "var(--mantine-radius-default)",
						}}>
						{/* Slides between tabs in place of the active pill's own background. */}
						<FloatingIndicator
							target={tabRefs[activeValue]}
							parent={listRef}
							transitionDuration={motionDuration}
							style={{
								backgroundColor: "var(--tabs-color)",
								borderRadius: "var(--tabs-radius)",
							}}
						/>
						{tabs.map(tab => (
							<AppTooltip
								key={tab.value}
								label={tab.title}
								position="bottom">
								<Tabs.Tab
									ref={setTabRef(tab.value)}
									value={tab.value}
									aria-label={tab.title}
									w={TAB_WIDTH}
									h={TAB_HEIGHT}
									p={0}
									// Not its text, whose line would set the icon off center.
									leftSection={tab.icon}
									style={{
										zIndex: 1,
										justifyContent: "center",
										...(tab.value === activeValue && {
											"--tab-bg": "transparent",
										}),
									}}
								/>
							</AppTooltip>
						))}
					</Tabs.List>
					{/* On desktop the title bar's toggle stays in reach over an open sidebar. */}
					{isMobile() && (
						<ActionIcon
							variant="subtle"
							color="gray"
							c="dimmed"
							size="lg"
							mx="sm"
							style={{
								position: "absolute",
								[collapsePosition]: 0,
							}}
							aria-label="Close sidebar"
							onClick={onCollapse}
							hiddenFrom={SMALL_SCREEN_BREAKPOINT}>
							<CloseIcon size={18} />
						</ActionIcon>
					)}
				</Group>

				{tabs.map(tab => {
					const content = (
						<Box
							py={tab.padded === false ? undefined : "sm"}
							px={tab.padded === false ? undefined : "sm"}
							h="100%">
							{tab.panel}
						</Box>
					);

					return (
						<Tabs.Panel
							key={tab.value}
							value={tab.value}
							style={{
								flex: 1,
								minHeight: 0,
								display: "flex",
								flexDirection: "column",
							}}>
							<Box
								style={{
									flex: 1,
									minHeight: 0,
									display: "flex",
									flexDirection: "column",
									opacity:
										revealedValue === tab.value ? 1 : 0,
									transition: `opacity ${motionDuration}ms ${MOTION_EASING}`,
								}}>
								{tab.scrollable === false ? (
									content
								) : (
									<ScrollArea
										style={{ flex: 1 }}
										styles={{
											viewport: {
												overscrollBehavior: "contain",
											},
										}}>
										{content}
									</ScrollArea>
								)}
							</Box>
						</Tabs.Panel>
					);
				})}
			</Tabs>
		</AppShell.Section>
	);
}

export default CollapsibleSidebar;
