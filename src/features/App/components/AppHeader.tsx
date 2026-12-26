import { Box, Group, Text } from "@mantine/core";
import { CSSProperties, ReactNode, useState } from "react";
import { useLocation } from "react-router";
import ElementNodeIcon from "../../../components/ElementNodeIcon/ElementNodeIcon";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectCurrentElement } from "../../../stores/elements/elementsSelectors";
import { selectHeaderSecondaryText } from "../../../stores/app/appSelectors";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { COMPACT_SPACING } from "../../../components/FloatingMenuBar/floatingMenuBarItems";
import SecondaryText from "../../../components/SecondaryText/SecondaryText";
import StudyModeToggle from "../../Study/components/StudyModeToggle";
import QuickSettings from "./QuickSettings";
import { BrowserIcon, HomeIcon } from "../../../config/icons";
import { paths } from "../../../paths";
import { headerSizes } from "../../../utils/headerSizes";

// Centers the capitals beside the icon, whatever the font, rather than its line, which has more room above them.
const NAME_STYLE: CSSProperties = {
	textBox: "trim-both cap alphabetic",
	// Room for what reaches below the line, which would be cut off.
	paddingBlock: "0.5em",
};

/** The open page's name, and the controls that go with it. */
function AppHeader() {
	const currentElement = useAppSelector(selectCurrentElement);
	const location = useLocation();
	const { icon: iconSize } = headerSizes();
	const storedMeta = currentElement?.data.meta ?? null;
	const [nameIsCut, setNameIsCut] = useState(false);

	// The route wins over the loaded element, which outlives navigating away
	// from it to Home or the Browser.
	let icon: ReactNode = null;
	let name: string | null = null;
	const secondaryText = useAppSelector(selectHeaderSecondaryText);

	if (location.pathname === paths.browser()) {
		icon = <BrowserIcon size={iconSize} />;
		name = "Browser";
	} else if (location.pathname === paths.root()) {
		icon = <HomeIcon size={iconSize} />;
		name = "Home";
	} else if (storedMeta) {
		icon = (
			<ElementNodeIcon type={storedMeta.elementId.type} size={iconSize} />
		);
		name = storedMeta.name;
	}

	return (
		<Group h="100%" gap="sm" wrap="nowrap" justify="space-between">
			{/* Kept while there's no name, so the controls stay on the right. */}
			<Group gap="xs" wrap="nowrap" miw={0} px="xs" fz="sm">
				{name && (
					<>
						<Box
							c="dimmed"
							style={{ flexShrink: 0, display: "flex" }}>
							{icon}
						</Box>
						<Group
							gap={COMPACT_SPACING}
							align="baseline"
							wrap="nowrap"
							miw={0}>
							<AppTooltip
								label={name}
								disabled={!nameIsCut}
								multiline
								maw={320}>
								<Text
									inherit
									truncate="end"
									style={NAME_STYLE}
									onPointerEnter={({ currentTarget }) =>
										setNameIsCut(
											currentTarget.scrollWidth >
												currentTarget.clientWidth,
										)
									}>
									{name}
								</Text>
							</AppTooltip>
							{secondaryText && (
								<SecondaryText {...secondaryText} />
							)}
						</Group>
					</>
				)}
			</Group>

			{/* Never shrinks: ActionIcons have no min width, so a narrow header squeezed them; the title truncates instead. */}
			<Group
				gap={COMPACT_SPACING}
				pr={COMPACT_SPACING}
				wrap="nowrap"
				style={{ flexShrink: 0 }}>
				<StudyModeToggle />
				<QuickSettings />
			</Group>
		</Group>
	);
}

export default AppHeader;
