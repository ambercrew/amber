import { useState } from "react";
import { Spotlight, spotlight } from "@mantine/spotlight";
import { SearchIcon } from "../config/icons";
import GlobalHotkeys from "./GlobalHotkeys";
import {
	filterCommandActions,
	useSpotlightActions,
} from "./useSpotlightActions";
import { SPOTLIGHT_SHORTCUT } from "../config/shortcuts";
import { TITLE_BAR_Z_INDEX } from "../config/layout";
import { useAppHotkeys } from "./useAppHotkeys";
import useBackButtonPress from "../hooks/useBackButtonPress";
import { BackButtonPriority } from "../managers/backButtonManager";

function CommandPalette() {
	const { actions, refresh } = useSpotlightActions();
	const [opened, setOpened] = useState(false);

	// The palette covers the screen on mobile, so back has to dismiss it
	// rather than navigate.
	useBackButtonPress(spotlight.close, opened, BackButtonPriority.Medium);

	// Registered here rather than through Spotlight's own `shortcut` prop so it
	// goes through the layout-tolerant matcher too.
	useAppHotkeys([[SPOTLIGHT_SHORTCUT, spotlight.open]], [], true);

	return (
		<>
			<GlobalHotkeys />
			<Spotlight
				actions={actions}
				filter={filterCommandActions}
				onSpotlightOpen={() => {
					setOpened(true);
					refresh();
				}}
				onSpotlightClose={() => setOpened(false)}
				overlayProps={{ blur: 0 }}
				// As theme.ts marks modals, which it is not themed as.
				classNames={{ root: opened ? "modal-opened" : undefined }}
				// Like a modal, it leaves the title bar uncovered; Mantine would put it above everything.
				zIndex={TITLE_BAR_Z_INDEX - 1}
				nothingFound="No matching commands"
				searchProps={{
					leftSection: <SearchIcon size={18} />,
					placeholder: "Search commands...",
				}}
				tagsToIgnore={[]}
				triggerOnContentEditable
			/>
		</>
	);
}

export default CommandPalette;
