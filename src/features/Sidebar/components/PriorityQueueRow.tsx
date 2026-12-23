import { NavLink, Text } from "@mantine/core";
import { memo } from "react";
import { Link } from "react-router";
import { DueElementDto } from "../../../api/study/dto/dueElementDto";
import HoverTooltip from "../../../components/AppTooltip/HoverTooltip";
import ElementNodeIcon from "../../../components/ElementNodeIcon/ElementNodeIcon";
import { paths } from "../../../paths";
import { REVIEW_NAVIGATION_STATE } from "../../../types/study/reviewNavigationState";

const ICON_SIZE = 18;

interface PriorityQueueRowProps {
	element: DueElementDto;
	active: boolean;
}

function PriorityQueueRow({ element, active }: PriorityQueueRowProps) {
	const { elementId, title } = element;

	return (
		<NavLink
			component={Link}
			to={paths.element(elementId.type, elementId.id)}
			state={REVIEW_NAVIGATION_STATE}
			label={
				<HoverTooltip label={title} multiline maw={320}>
					<Text size="sm" truncate="end">
						{title}
					</Text>
				</HoverTooltip>
			}
			active={active}
			aria-current={active ? "true" : undefined}
			leftSection={
				<ElementNodeIcon type={elementId.type} size={ICON_SIZE} />
			}
		/>
	);
}

// The list re-renders on every scroll step, which shouldn't reach rows that stay.
export default memo(PriorityQueueRow);
