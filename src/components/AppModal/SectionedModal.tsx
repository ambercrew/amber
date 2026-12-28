import { ReactNode, useRef, useState } from "react";
import {
	Box,
	Burger,
	FloatingIndicator,
	Group,
	ScrollArea,
	Tabs,
	TabsProps,
} from "@mantine/core";
import { useDisclosure, useId } from "@mantine/hooks";
import AppModal, { AppModalProps } from "./AppModal";
import AppDrawer from "../AppDrawer/AppDrawer";
import { COMPACT_SPACING } from "../FloatingMenuBar/floatingMenuBarItems";
import { useIsSmallScreen } from "../../hooks/useIsSmallScreen";
import { useMotionDuration } from "../../hooks/useMotionDuration";
import { useViewReveal } from "../../hooks/useViewReveal";

export interface ModalSection {
	value: string;
	label: string;
	icon: ReactNode;
	render: () => ReactNode;
}

interface SectionedModalProps {
	opened: boolean;
	onClose: () => void;
	title: string;
	navAriaLabel: string;
	sections: ModalSection[];
	/** The section to show each time it opens; without one, the last shown. */
	openAt?: string;
	size?: AppModalProps["size"];
}

/** Fixed height of the modal body on desktop so it stays constant across
 * sections instead of resizing to fit each one's content. */
const MODAL_CONTENT_HEIGHT = 500;

/**
 * An {@link AppModal} split into sections with a side list of vertical tabs (in a drawer on small screens),
 * for modals too long for one scroll, e.g. Settings.
 */
function SectionedModal({
	opened,
	onClose,
	title,
	navAriaLabel,
	sections,
	openAt,
	size = "lg",
}: SectionedModalProps) {
	const isSmallScreen = useIsSmallScreen();
	const [active, setActive] = useState(openAt ?? sections[0].value);
	const [wasOpened, setWasOpened] = useState(opened);
	if (opened !== wasOpened) {
		setWasOpened(opened);
		if (opened && openAt) setActive(openAt);
	}
	const [navOpened, { open: openNav, close: closeNav }] =
		useDisclosure(false);
	const [listRef, setListRef] = useState<HTMLDivElement | null>(null);
	const [activeTab, setActiveTab] = useState<HTMLButtonElement | null>(null);
	const viewportRef = useRef<HTMLDivElement>(null);
	const tabsRef = useRef<HTMLDivElement>(null);
	const motionDuration = useMotionDuration();
	const tabsId = useId();

	const activeSection =
		sections.find(section => section.value === active) ?? sections[0];

	const contentStyle = useViewReveal(activeSection.value);

	function renderTabList(onSelect?: () => void) {
		return (
			<Tabs.List
				ref={setListRef}
				aria-label={`${title} sections`}
				style={{ position: "relative" }}>
				{/* Slides between tabs in place of the active tab's own background. */}
				<FloatingIndicator
					target={activeTab}
					parent={listRef}
					transitionDuration={motionDuration}
					style={{
						backgroundColor: "var(--mantine-primary-color-light)",
						borderRadius: "var(--mantine-radius-default)",
					}}
				/>
				{sections.map(section => {
					const isActive = section.value === activeSection.value;
					return (
						<Tabs.Tab
							key={section.value}
							ref={isActive ? setActiveTab : undefined}
							value={section.value}
							data-autofocus={isActive || undefined}
							leftSection={section.icon}
							onClick={onSelect}
							style={{
								zIndex: 1,
								...(isActive && {
									"--tab-bg": "transparent",
									"--tab-color":
										"var(--mantine-primary-color-light-color)",
								}),
							}}>
							{section.label}
						</Tabs.Tab>
					);
				})}
			</Tabs.List>
		);
	}

	// Only the active panel renders its section; the others stay empty, there for the tabs' `aria-controls`.
	const panels = sections.map(section => (
		<Tabs.Panel key={section.value} value={section.value}>
			<Box style={contentStyle}>{section.render()}</Box>
		</Tabs.Panel>
	));

	const tabsProps = {
		id: tabsId,
		value: activeSection.value,
		onChange: (value: string | null) => {
			if (!value) return;
			setActive(value);
			// Each section starts at its top; on a small screen the modal's body is what scrolls.
			const scroller = isSmallScreen
				? tabsRef.current?.closest(".mantine-Modal-body")
				: viewportRef.current;
			if (scroller) scroller.scrollTop = 0;
		},
		orientation: "vertical",
		variant: "pills",
		keepMounted: false,
		styles: { tabLabel: { textAlign: "start" } },
	} satisfies TabsProps;

	return (
		<AppModal
			opened={opened}
			onClose={onClose}
			fullScreenOnSmallScreen
			title={
				<Group gap="xs">
					{isSmallScreen && (
						<Burger
							opened={navOpened}
							onClick={openNav}
							size="sm"
							aria-label={navAriaLabel}
						/>
					)}
					{title}
				</Group>
			}
			size={size}>
			{isSmallScreen ? (
				<>
					{/* The drawer is portalled out of the panels' root, whose CSS variables lay its tabs out, so it gets
					    its own root; the shared id keeps tabs and panels linked. */}
					<AppDrawer
						opened={navOpened}
						onClose={closeNav}
						title={title}
						size="60%">
						<Tabs
							{...tabsProps}
							// Arrow keys only move focus here, as selecting a tab closes the drawer.
							activateTabWithKeyboard={false}>
							{/* A vertical root is a flex row, which would shrink the list to its labels. */}
							<Box flex={1}>{renderTabList(closeNav)}</Box>
						</Tabs>
					</AppDrawer>
					<Tabs {...tabsProps} ref={tabsRef}>
						{panels}
					</Tabs>
				</>
			) : (
				<Tabs
					{...tabsProps}
					ref={tabsRef}
					h={MODAL_CONTENT_HEIGHT}
					// Keeps the first tab's focus ring clear of the modal's header, which would cover it.
					pt={COMPACT_SPACING}
					style={{ gap: "var(--mantine-spacing-lg)" }}>
					<Box w={180}>{renderTabList()}</Box>
					{/* Always offset, so the content keeps its gap and doesn't shift when the bar appears on hover. */}
					<ScrollArea
						type="hover"
						scrollbars="y"
						offsetScrollbars="y"
						viewportRef={viewportRef}
						style={{ flex: 1, minWidth: 0 }}>
						{panels}
					</ScrollArea>
				</Tabs>
			)}
		</AppModal>
	);
}

export default SectionedModal;
