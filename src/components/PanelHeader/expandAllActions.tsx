import { CollapseAllIcon, ExpandAllIcon } from "../../config/icons";
import { PanelHeaderAction } from "./PanelHeader";

/** The header buttons that open or close every row of a panel's list. */
export function expandAllActions({
	onExpandAll,
	onCollapseAll,
}: {
	onExpandAll?: () => void;
	onCollapseAll?: () => void;
} = {}): PanelHeaderAction[] {
	return [
		{
			icon: <ExpandAllIcon />,
			label: "Expand all",
			onClick: onExpandAll,
		},
		{
			icon: <CollapseAllIcon />,
			label: "Collapse all",
			onClick: onCollapseAll,
		},
	];
}
