import {
	ActionIcon,
	Divider,
	Group,
	NumberInput,
	Stack,
	Text,
} from "@mantine/core";
import useAppSelector from "../../../hooks/useAppSelector";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { selectCurrentElement } from "../../../stores/elements/elementsSelectors";
import {
	updateElementTags,
	updateIntervalMultiplier,
} from "../../../api/elements/api/elementsApi";
import { selectCurrentElementDetails } from "../../../stores/elementDetails/elementDetailsSelectors";
import { selectElementRefreshCount } from "../../../stores/sync/syncSelectors";
import { formatDateTime } from "../../../utils/formatDate";
import { formatRelativeDueDate } from "../../../utils/formatRelativeDueDate";
import { formatPriorityPercentile } from "../../../utils/formatPriorityPercentile";
import { ElementId } from "../../../types/elements/elementId";
import { dueIsoFor, hasDue } from "../../../utils/elementDue";
import { openPriorityModal } from "../../../stores/app/appReducer";
import { commandIcon } from "../../../commands/commandIcon";
import ElementProfileRow from "../../Study/components/ElementProfileRow";
import DueDateInput from "../../Study/components/DueDateInput";
import ElementStatusControl from "../../Study/components/ElementStatusControl";
import ElementTypeField from "./ElementTypeField";
import InfoField from "./InfoField";
import ElementNameField from "./ElementNameField";
import InfoGroup from "./InfoGroup";
import ReviewDetails from "./ReviewDetails";
import OriginSection from "./OriginSection";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { useSyncFlushedDebouncedCallback } from "../hooks/useSyncFlushedDebouncedCallback";
import TagInput from "../../../components/TagInput/TagInput";

function ElementInfoPanel() {
	const currentElement = useAppSelector(selectCurrentElement);
	const storedMeta = currentElement?.data.meta ?? null;
	const dispatch = useAppDispatch();
	const details = useAppSelector(selectCurrentElementDetails);
	const refreshCount = useAppSelector(selectElementRefreshCount);

	// Both fields remount when a sync changed the element, so their pending writes land first.
	const debouncedUpdateTags = useSyncFlushedDebouncedCallback(
		(id: ElementId, tags: string[]) => updateElementTags(id, tags),
		500,
	);

	const debouncedUpdateIntervalMultiplier = useSyncFlushedDebouncedCallback(
		(id: ElementId, value: number) => updateIntervalMultiplier(id, value),
		500,
	);

	if (!storedMeta) {
		return (
			<Text size="sm" c="dimmed">
				Select an element to see its details.
			</Text>
		);
	}

	const elementType = storedMeta.elementId.type;
	const dueIso = dueIsoFor(details);
	const finishedAt = details?.learningAssetReview?.finishedAt ?? null;

	return (
		<Stack gap="lg">
			<InfoGroup
				title="Details"
				storageKey="details"
				focusTarget="cardType">
				<ElementNameField
					key={`name-${storedMeta.elementId.id}`}
					elementId={storedMeta.elementId}
					name={storedMeta.name}
					nameSource={storedMeta.nameSource}
				/>
				{currentElement && (
					<ElementTypeField element={currentElement} />
				)}
				<InfoField label="Tags">
					<TagInput
						key={`tags-${storedMeta.elementId.id}-${refreshCount}`}
						placeholder="Enter tag"
						size="sm"
						defaultValue={storedMeta.tags.map(t => t.name)}
						onChange={tags =>
							debouncedUpdateTags(storedMeta.elementId, tags)
						}
					/>
				</InfoField>
				<InfoField label="Created">
					<Text size="sm">
						{formatDateTime(storedMeta.createdAt)}
					</Text>
				</InfoField>
			</InfoGroup>

			<Divider />

			<InfoGroup title="Study" storageKey="study">
				{details?.status && (
					<InfoField
						label="Status"
						tooltip="Suspended and finished elements stay out of the review queue.">
						<ElementStatusControl
							key={storedMeta.elementId.id}
							elementId={storedMeta.elementId}
							status={details.status}
						/>
					</InfoField>
				)}
				{finishedAt && (
					<InfoField label="Finished at">
						<Text size="sm">{formatDateTime(finishedAt)}</Text>
					</InfoField>
				)}
				<InfoField label="Study profile">
					<ElementProfileRow
						elementId={storedMeta.elementId}
						details={details}
					/>
				</InfoField>
				{hasDue(elementType) && (
					<InfoField label="Due">
						<DueDateInput
							elementId={storedMeta.elementId}
							due={dueIso}
							description={
								dueIso
									? formatRelativeDueDate(dueIso)
									: undefined
							}
						/>
					</InfoField>
				)}
				<InfoField label="Priority">
					<Group gap={4} wrap="nowrap" align="center">
						<Text size="sm" flex={1}>
							{details
								? `${formatPriorityPercentile(details.priority.percentile)} (${details.priority.position}/${details.priority.total})`
								: "—"}
						</Text>
						<AppTooltip label="Set priority">
							<ActionIcon
								variant="subtle"
								color="gray"
								c="dimmed"
								onClick={() => dispatch(openPriorityModal())}>
								{commandIcon("open-priority")}
							</ActionIcon>
						</AppTooltip>
					</Group>
				</InfoField>
				{currentElement &&
					(currentElement.type === "learningAsset" ||
						currentElement.type === "extract") && (
						<InfoField label="Interval multiplier">
							<NumberInput
								key={`interval-multiplier-${storedMeta.elementId.id}-${refreshCount}`}
								size="sm"
								min={0}
								step={0.1}
								decimalScale={2}
								defaultValue={
									currentElement.data.intervalMultiplier
								}
								onChange={value => {
									if (typeof value === "number") {
										debouncedUpdateIntervalMultiplier(
											storedMeta.elementId,
											value,
										);
									}
								}}
							/>
						</InfoField>
					)}
			</InfoGroup>

			{currentElement &&
				(currentElement.type === "card" ||
					currentElement.type === "learningAsset" ||
					currentElement.type === "extract") && (
					<>
						<Divider />
						<ReviewDetails
							key={`review-${storedMeta.elementId.id}-${refreshCount}`}
							element={currentElement}
							details={details}
						/>
					</>
				)}

			<Divider />

			<OriginSection
				key={`origin-${storedMeta.elementId.id}-${refreshCount}`}
				elementId={storedMeta.elementId}
				bibliographicalSourceId={storedMeta.bibliographicalSourceId}
				derivedFrom={storedMeta.derivedFrom}
				details={details}
			/>
		</Stack>
	);
}

export default ElementInfoPanel;
