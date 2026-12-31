import {
	AiIcon,
	InformationIcon,
	TableOfContentsIcon,
} from "../../../config/icons";
import { useWindowEvent } from "@mantine/hooks";
import { useSidebarTab } from "../../../components/CollapsibleSidebar/useSidebarTab";
import { useFocusRequested } from "../../../hooks/useFocusRequest";
import { TOGGLE_RIGHT_SIDEBAR_REQUESTED } from "../../../types/events/toggleRightSidebarRequestedEvent";
import CollapsibleSidebar, {
	SidebarTab,
} from "../../../components/CollapsibleSidebar/CollapsibleSidebar";
import AiPanel from "../../Ai/components/AiPanel";
import ElementInfoPanel from "./ElementInfoPanel";
import TableOfContentsPanel from "./TableOfContentsPanel";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectSettings } from "../../../stores/settings/settingsSelectors";

const LOCAL_STORAGE_KEY = "aside";

interface AsideProps {
	onCollapse: () => void;
	onExpand: () => void;
	onToggle: () => void;
}

function Aside({ onCollapse, onExpand, onToggle }: AsideProps) {
	const settings = useAppSelector(selectSettings);
	const aiEnabled = settings?.enableAi ?? false;
	const [, setTab] = useSidebarTab(LOCAL_STORAGE_KEY, "ai");

	useWindowEvent(TOGGLE_RIGHT_SIDEBAR_REQUESTED, onToggle);
	// Reveal the AI chat; its input focuses itself once mounted.
	useFocusRequested("aiChat", () => {
		onExpand();
		setTab("ai");
	});
	useFocusRequested("cardType", () => {
		onExpand();
		setTab("info");
	});

	const tabs: SidebarTab[] = [
		...(aiEnabled
			? [
					{
						value: "ai",
						title: "AI",
						icon: <AiIcon size={16} />,
						panel: <AiPanel />,
						scrollable: false,
					},
				]
			: []),
		{
			value: "tableOfContents",
			title: "Table of contents",
			icon: <TableOfContentsIcon size={16} />,
			panel: <TableOfContentsPanel onCollapse={onCollapse} />,
			padded: false,
			scrollable: false,
		},
		{
			value: "info",
			title: "Element info",
			icon: <InformationIcon size={16} />,
			panel: <ElementInfoPanel />,
		},
	];

	return (
		<CollapsibleSidebar
			defaultValue="ai"
			onCollapse={onCollapse}
			collapsePosition="left"
			localStorageKey={LOCAL_STORAGE_KEY}
			tabs={tabs}
		/>
	);
}

export default Aside;
