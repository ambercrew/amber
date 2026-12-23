import { ReactNode } from "react";
import { Box, Group, Paper, Table, Text, VisuallyHidden } from "@mantine/core";
import AppTooltip from "../../../../../components/AppTooltip/AppTooltip";
import ElementNodeIcon from "../../../../../components/ElementNodeIcon/ElementNodeIcon";
import {
	PlannedPriorityDto,
	PriorityPlanResponseDto,
} from "../../../../../api/elements/dto/changeElementPrioritiesDto";
import { SearchElementResultDto } from "../../../../../api/search/dto/searchElementResultDto";
import {
	formatPriorityPercentile,
	formatPriorityPercentileRange,
} from "../../../../../utils/formatPriorityPercentile";
import { elementKey } from "../../../../../utils/elementKey";

/** How many elements are listed from each end of the plan. */
export const LISTED_AT_EACH_END = 3;
const ROW_HEIGHT_REM = 1.75;
const PRIORITY_COLUMN_WIDTH = "5.5rem";

type FittingPlan = Extract<PriorityPlanResponseDto, { type: "fits" }>;

interface PlanRowProps {
	element: SearchElementResultDto;
	planned: PlannedPriorityDto;
}

function PlanRow({ element, planned }: PlanRowProps) {
	return (
		<Table.Tr h={`${ROW_HEIGHT_REM}rem`}>
			<Table.Td>
				<Group gap="xs" wrap="nowrap">
					<Box flex="none" display="flex">
						<ElementNodeIcon type={element.type} size={14} />
					</Box>
					<AppTooltip
						label={element.name}
						touch
						multiline
						maw="min(30rem, 90vw)">
						<Text size="sm" truncate>
							{element.name}
						</Text>
					</AppTooltip>
				</Group>
			</Table.Td>
			<Table.Td ta="right" c="dimmed">
				{formatPriorityPercentile(planned.before)}
			</Table.Td>
			<Table.Td ta="right">
				{formatPriorityPercentile(planned.after)}
			</Table.Td>
		</Table.Tr>
	);
}

interface PriorityPlanPreviewProps {
	/** `null` when there's no plan to show, but `children` why. */
	plan: FittingPlan | null;
	/** The elements the plan is for. */
	elements: SearchElementResultDto[];
	children?: ReactNode;
}

/** Where a bulk priority change would put the elements: the first and last few, now and after. */
export default function PriorityPlanPreview({
	plan,
	elements,
	children,
}: PriorityPlanPreviewProps) {
	const count = elements.length;
	const hidden = Math.max(count - 2 * LISTED_AT_EACH_END, 0);
	// The header, the listed elements and "36 more".
	const lines = 1 + (hidden > 0 ? 2 * LISTED_AT_EACH_END + 1 : count);

	return (
		<Paper
			withBorder
			p="sm"
			bg="light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-6))">
			<Text size="sm" fw={600} mb={4}>
				Preview
			</Text>
			{/* As high without a plan, so the buttons below stay put. */}
			<Box mih={`${lines * ROW_HEIGHT_REM}rem`}>
				{plan && plan.first.length > 0 ? (
					<PlanTable plan={plan} elements={elements} />
				) : (
					children
				)}
			</Box>
		</Paper>
	);
}

interface PlanTableProps {
	plan: FittingPlan;
	elements: SearchElementResultDto[];
}

function PlanTable({ plan, elements }: PlanTableProps) {
	const { first, hidden, last, before, after } = plan;
	const byKey = new Map(
		elements.map(element => [elementKey(element), element]),
	);
	const rows = (part: PlannedPriorityDto[]) =>
		part.map(planned => {
			const key = elementKey(planned.elementId);
			const element = byKey.get(key);
			return (
				element && (
					<PlanRow key={key} element={element} planned={planned} />
				)
			);
		});

	return (
		<>
			<VisuallyHidden role="status">
				{formatPriorityPercentileRange(before.from, before.to)} →{" "}
				{formatPriorityPercentileRange(after.from, after.to)}
			</VisuallyHidden>
			<Table
				aria-label="Preview"
				layout="fixed"
				withRowBorders={false}
				verticalSpacing={0}
				horizontalSpacing={0}
				tabularNums>
				<Table.Thead>
					<Table.Tr h={`${ROW_HEIGHT_REM}rem`} c="dimmed" fz="xs">
						<Table.Th fw={500}>Name</Table.Th>
						<Table.Th fw={500} ta="right" w={PRIORITY_COLUMN_WIDTH}>
							Now
						</Table.Th>
						<Table.Th fw={500} ta="right" w={PRIORITY_COLUMN_WIDTH}>
							New
						</Table.Th>
					</Table.Tr>
				</Table.Thead>
				<Table.Tbody>
					{rows(first)}
					{hidden > 0 && (
						<Table.Tr h={`${ROW_HEIGHT_REM}rem`}>
							<Table.Td
								colSpan={3}
								ta="center"
								c="dimmed"
								fz="xs">
								{hidden} more
							</Table.Td>
						</Table.Tr>
					)}
					{rows(last)}
				</Table.Tbody>
			</Table>
		</>
	);
}
