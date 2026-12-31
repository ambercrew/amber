import { CollapseAllIcon, ExpandAllIcon } from "../../config/icons";
import { PanelHeaderAction } from "./PanelHeader";

/** The header buttons that open or close every row of a panel's list. */
export function expandAllActions({
	disabled,
	onExpandAll,
	onCollapseAll,
}: {
	/** When no row can be opened. */
	disabled: boolean;
	onExpandAll?: () => void;
	onCollapseAll?: () => void;
}): PanelHeaderAction[] {
	return [
		{
			icon: <ExpandAllIcon />,
			label: "Expand all",
			disabled,
			onClick: onExpandAll,
		},
		{
			icon: <CollapseAllIcon />,
			label: "Collapse all",
			disabled,
			onClick: onCollapseAll,
		},
	];
}
