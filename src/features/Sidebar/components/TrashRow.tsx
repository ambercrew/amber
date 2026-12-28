import { ActionIcon, Anchor, Group, NavLink } from "@mantine/core";
import { useId } from "@mantine/hooks";
import { DeleteIcon, RestoreIcon } from "../../../config/icons";
import { memo, MouseEvent } from "react";
import { Link, useNavigate } from "react-router";
import { TrashedElementDto } from "../../../api/trash/dto/trashedElementDto";
import HoverTooltip from "../../../components/AppTooltip/HoverTooltip";
import ElementNodeIcon from "../../../components/ElementNodeIcon/ElementNodeIcon";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { paths } from "../../../paths";
import { restoreElementAction } from "../../../stores/trash/trashActions";
import { formatTrashCountdown } from "../../../utils/formatTrashCountdown";

const ICON_SIZE = 18;

// A click anywhere on the row opens the element, so its buttons keep their clicks to themselves.
function withoutOpening(action: () => void) {
	return (event: MouseEvent) => {
		event.stopPropagation();
		action();
	};
}

interface TrashRowProps {
	item: TrashedElementDto;
	active: boolean;
	retentionDays: number;
	onDelete: (item: TrashedElementDto) => void;
}

function TrashRow({ item, active, retentionDays, onDelete }: TrashRowProps) {
	const dispatch = useAppDispatch();
	const navigate = useNavigate();
	const { elementId } = item;
	const countdownId = useId();
	const path = paths.element(elementId.type, elementId.id);

	// A plain row holding the link and the buttons side by side, as a link can't contain buttons.
	return (
		<NavLink
			component="div"
			label={
				<HoverTooltip label={item.name} multiline maw={320}>
					<Anchor
						component={Link}
						to={path}
						aria-current={active ? "page" : undefined}
						aria-describedby={
							retentionDays > 0 ? countdownId : undefined
						}
						size="sm"
						c="inherit"
						underline="never"
						truncate="end"
						display="block">
						{item.name}
					</Anchor>
				</HoverTooltip>
			}
			description={
				retentionDays > 0 ? (
					<span id={countdownId}>
						{formatTrashCountdown(item.trashedAt, retentionDays)}
					</span>
				) : undefined
			}
			active={active}
			// An open row keeps its color on hover, as in the tree: Mantine's is the Restore button's own.
			style={{ "--nl-hover": "var(--nl-bg)" }}
			noWrap
			leftSection={
				<ElementNodeIcon type={elementId.type} size={ICON_SIZE} />
			}
			rightSection={
				<Group gap={2} wrap="nowrap">
					<HoverTooltip label="Restore">
						<ActionIcon
							variant="subtle"
							aria-label={`Restore ${item.name}`}
							onClick={withoutOpening(() => {
								void dispatch(restoreElementAction(elementId));
							})}>
							<RestoreIcon size={16} />
						</ActionIcon>
					</HoverTooltip>
					<HoverTooltip label="Delete permanently">
						<ActionIcon
							variant="subtle"
							color="red"
							aria-label={`Delete permanently ${item.name}`}
							onClick={withoutOpening(() => onDelete(item))}>
							<DeleteIcon size={16} />
						</ActionIcon>
					</HoverTooltip>
				</Group>
			}
			// The link handles its own clicks and marks them handled.
			onClick={event => {
				if (!event.defaultPrevented) void navigate(path);
			}}
		/>
	);
}

// The list re-renders on every scroll step, which shouldn't reach rows that stay.
export default memo(TrashRow);
