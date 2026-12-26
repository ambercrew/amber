import { KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { Box, Group, Pill, Popover, Text } from "@mantine/core";
import { useDidUpdate } from "@mantine/hooks";
import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";
import { BibliographicalSourceResponseDto } from "../../api/bibliographicalSources/dto/bibliographicalSourceDto";
import { StudyProfileDto } from "../../api/study/dto/studyProfileDto";
import { getFilterFieldMeta } from "./utils/filterFieldMeta";
import { describeFilter } from "./utils/filterDisplay";
import FilterEditor from "./FilterEditor";
import { isBlankFilter } from "./utils/isBlankFilter";
import useElementName from "../../hooks/useElementName";

/** Long values are cut off, so one filter doesn't fill the line; its editor shows them whole. */
const CHIP_MAX_WIDTH = "min(22rem, 60vw)";

export default function FilterChip({
	filter,
	sources,
	profiles,
	defaultOpened,
	onChange,
	onAdded,
	onRemove,
}: {
	filter: ElementFilter;
	sources: BibliographicalSourceResponseDto[];
	profiles: StudyProfileDto[];
	defaultOpened?: boolean;
	onChange: (filter: ElementFilter) => void;
	/** Called when a chip that was `defaultOpened` is closed with its value set. */
	onAdded: () => void;
	onRemove: () => void;
}) {
	const [opened, setOpened] = useState(defaultOpened ?? false);
	const editorRef = useRef<HTMLDivElement>(null);
	const chipRef = useRef<HTMLDivElement>(null);
	const meta = getFilterFieldMeta(filter.field);
	const ancestor = useElementName(
		filter.field === "descendantOf" ? filter.ancestor : null,
	);
	const { fieldLabel, operatorLabel, valueLabel } = describeFilter(
		filter,
		sources,
		profiles,
		ancestor,
	);

	// A new chip can be past the end of the line, where its editor would have nothing to open from.
	useLayoutEffect(() => {
		if (defaultOpened)
			chipRef.current?.scrollIntoView({
				block: "nearest",
				inline: "nearest",
			});
	}, [defaultOpened]);

	function changeOpened(next: boolean) {
		const focused = document.activeElement;
		// A tag typed but not entered yet is only added on blur, which would come after closing.
		if (
			!next &&
			focused instanceof HTMLElement &&
			editorRef.current?.contains(focused)
		) {
			focused.blur();
		}
		setOpened(next);
	}

	// A filter closed without a value goes, as it would look active and do nothing. Checked once
	// closed, with what the blur above added.
	useDidUpdate(() => {
		if (opened) return;
		if (isBlankFilter(filter)) onRemove();
		else if (defaultOpened) onAdded();
	}, [opened]);

	function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		// Ignore keys bubbling up from the remove button inside the chip.
		if (event.target !== event.currentTarget) return;
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			changeOpened(!opened);
		}
	}

	/** Enter in a text or number field means done; a field with its own list uses it to pick. */
	function handleEditorKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		if (
			event.key !== "Enter" ||
			event.defaultPrevented ||
			event.nativeEvent.isComposing ||
			!(event.target instanceof HTMLInputElement) ||
			event.target.hasAttribute("aria-haspopup") ||
			(filter.field !== "name" &&
				filter.field !== "content" &&
				filter.field !== "lapses" &&
				filter.operator !== "withinDays" &&
				filter.operator !== "moreThanDaysAgo")
		)
			return;
		event.preventDefault();
		changeOpened(false);
	}

	return (
		<Popover
			position="bottom-start"
			shadow="md"
			opened={opened}
			onChange={changeOpened}
			// Focuses the editor's `data-autofocus` field on open and keeps Tab inside.
			trapFocus
			returnFocus
			withinPortal>
			<Popover.Target>
				<Pill
					ref={chipRef}
					role="button"
					tabIndex={0}
					aria-label={`Edit ${meta.label} filter`}
					onClick={() => changeOpened(!opened)}
					onKeyDown={handleKeyDown}
					size="lg"
					withRemoveButton
					onRemove={onRemove}
					removeButtonProps={{
						// Mantine takes the remove button out of the tab order by default.
						tabIndex: 0,
						"aria-hidden": false,
						"aria-label": `Remove ${meta.label} filter`,
					}}
					maw={CHIP_MAX_WIDTH}
					styles={{
						label: {
							display: "flex",
							alignItems: "center",
						},
					}}
					style={{
						cursor: "pointer",
						background: "var(--mantine-color-blue-light)",
						color: "var(--mantine-color-blue-light-color)",
					}}>
					<Group
						gap={6}
						wrap="nowrap"
						align="center"
						style={{ minWidth: 0 }}>
						<Box
							style={{
								flexShrink: 0,
								display: "flex",
								alignItems: "center",
							}}>
							{meta.icon(14)}
						</Box>
						<Text size="sm" fw={600} style={{ flexShrink: 0 }}>
							{fieldLabel ?? meta.label}
						</Text>
						{operatorLabel && (
							<Text size="sm" style={{ flexShrink: 0 }}>
								{operatorLabel}
							</Text>
						)}
						{valueLabel && (
							<Text
								size="sm"
								fw={600}
								truncate
								style={{ minWidth: 0 }}>
								{valueLabel}
							</Text>
						)}
					</Group>
				</Pill>
			</Popover.Target>
			<Popover.Dropdown ref={editorRef} onKeyDown={handleEditorKeyDown}>
				<FilterEditor
					filter={filter}
					sources={sources}
					profiles={profiles}
					onChange={onChange}
				/>
			</Popover.Dropdown>
		</Popover>
	);
}
