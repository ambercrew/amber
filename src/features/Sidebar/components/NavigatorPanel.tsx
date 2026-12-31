import { useState } from "react";
import { Alert, Box, FloatingIndicator, NavLink, Stack } from "@mantine/core";
import {
	BrowserIcon,
	CollapseAllIcon,
	HomeIcon,
	NewElementIcon,
} from "../../../config/icons";
import {
	GO_HOME_SHORTCUT,
	GO_TO_BROWSER_SHORTCUT,
} from "../../../config/shortcuts";
import { Link, useLocation } from "react-router";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { clearTreeError } from "../../../stores/elements/elementsReducer";
import CreateElementDropDown from "./CreateElementMenuDropDown";
import { selectElementTreeError } from "../../../stores/elements/elementsSelectors";
import ElementTree from "./ElementTree/ElementTree";
import { paths } from "../../../paths";
import PanelHeader from "../../../components/PanelHeader/PanelHeader";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { ElementTreeState } from "../hooks/useElementTreeState";
import { useMotionDuration } from "../../../hooks/useMotionDuration";
import { useIsCoarsePointer } from "../../../hooks/useIsCoarsePointer";
import { COMPACT_SPACING } from "../../../components/FloatingMenuBar/floatingMenuBarItems";

const NAV_ICON_SIZE = 18;

interface NavigatorPanelProps {
	treeState: ElementTreeState;
}

function NavigatorPanel({ treeState }: NavigatorPanelProps) {
	const dispatch = useAppDispatch();
	const location = useLocation();
	const error = useAppSelector(selectElementTreeError);
	const [navRef, setNavRef] = useState<HTMLDivElement | null>(null);
	const [activeLink, setActiveLink] = useState<HTMLAnchorElement | null>(
		null,
	);
	const motionDuration = useMotionDuration();
	const coarsePointer = useIsCoarsePointer();

	const navLinks = [
		{
			label: "Home",
			tooltip: "Open your root folder",
			icon: <HomeIcon size={NAV_ICON_SIZE} />,
			path: paths.root(),
			shortcut: GO_HOME_SHORTCUT,
		},
		{
			label: "Browser",
			tooltip:
				"Search and filter every element in your collection. Save the queries you use often, and act on the results in bulk.",
			icon: <BrowserIcon size={NAV_ICON_SIZE} />,
			path: paths.browser(),
			shortcut: GO_TO_BROWSER_SHORTCUT,
		},
	];

	return (
		<Stack gap="md">
			{error && (
				<Alert
					color="red"
					title={error}
					withCloseButton
					onClose={() => dispatch(clearTreeError())}
					m="xs"
				/>
			)}
			{/* Isolated so the indicator's and rows' z-index stay under the panel's scrollbar. */}
			<Box
				ref={setNavRef}
				mx="sm"
				style={{ position: "relative", isolation: "isolate" }}>
				{/* Slides between rows in place of the active row's own background; hidden when neither is active. */}
				{/* Remounts on reappearing so it lands on the row instead of sliding from the top. */}
				<FloatingIndicator
					key={activeLink ? "shown" : "hidden"}
					target={activeLink}
					parent={navRef}
					transitionDuration={motionDuration}
					style={{
						backgroundColor: "var(--selected-row-bg)",
						borderRadius: "var(--mantine-radius-default)",
					}}
				/>
				{navLinks.map(link => {
					const active = location.pathname === link.path;
					return (
						<AppTooltip
							key={link.path}
							label={link.tooltip}
							shortcut={link.shortcut}>
							<NavLink
								component={Link}
								to={link.path}
								ref={active ? setActiveLink : undefined}
								label={link.label}
								leftSection={link.icon}
								active={active}
								aria-current={active ? "page" : undefined}
								px="xs"
								// As large as the elements' names below.
								styles={{
									label: {
										fontSize: "var(--mantine-font-size-md)",
									},
								}}
								// Taller on touch, to be easier to tap.
								py={coarsePointer ? undefined : COMPACT_SPACING}
								style={{
									position: "relative",
									zIndex: 1,
									borderRadius:
										"var(--mantine-radius-default)",
									...(active && {
										"--nl-bg": "transparent",
										"--nl-hover": "transparent",
									}),
								}}
							/>
						</AppTooltip>
					);
				})}
			</Box>

			<Stack gap={4} px="sm">
				<PanelHeader
					title="Elements"
					actions={[
						{
							icon: <CollapseAllIcon />,
							label: "Collapse all",
							disabled: !treeState.anyExpanded,
							onClick: treeState.collapseAll,
						},
						{
							icon: <NewElementIcon />,
							label: "New element",
							menu: <CreateElementDropDown elementId={null} />,
						},
					]}
				/>
				<ElementTree state={treeState} />
			</Stack>
		</Stack>
	);
}

export default NavigatorPanel;
