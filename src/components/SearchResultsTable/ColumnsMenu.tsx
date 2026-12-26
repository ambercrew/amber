import {
	DEFAULT_COLUMNS,
	SearchResultColumn,
	searchResultColumns,
} from "./searchResultColumns";
import { ActionIcon, Menu } from "@mantine/core";
import AppTooltip from "../AppTooltip/AppTooltip";
import { ColumnsMenuIcon, ResetIcon } from "../../config/icons";

interface ColumnsMenuProps {
	columns: SearchResultColumn[];
	onChange: (columns: SearchResultColumn[]) => void;
}

/** Picks which columns the results show; Name always is, so it isn't listed. */
export default function ColumnsMenu({ columns, onChange }: ColumnsMenuProps) {
	return (
		<Menu position="bottom-end" shadow="md" withinPortal>
			<Menu.Target>
				<AppTooltip label="Columns" touch>
					<ActionIcon
						variant="default"
						size="input-xs"
						aria-label="Columns">
						<ColumnsMenuIcon size={16} />
					</ActionIcon>
				</AppTooltip>
			</Menu.Target>
			<Menu.Dropdown>
				<Menu.CheckboxGroup
					value={columns}
					onChange={value => onChange(value as SearchResultColumn[])}>
					{searchResultColumns.map(({ id, label }) => (
						<Menu.CheckboxItem key={id} value={id}>
							{label}
						</Menu.CheckboxItem>
					))}
				</Menu.CheckboxGroup>
				<Menu.Divider />
				<Menu.Item
					leftSection={<ResetIcon size={16} />}
					onClick={() => onChange(DEFAULT_COLUMNS)}>
					Reset to default
				</Menu.Item>
			</Menu.Dropdown>
		</Menu>
	);
}
