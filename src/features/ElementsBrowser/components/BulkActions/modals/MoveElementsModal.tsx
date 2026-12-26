import { useState } from "react";
import { Checkbox, Stack, Text } from "@mantine/core";
import { moveElementsBulk } from "../../../../../api/elements/api/elementsApi";
import { MoveElementsBulkResponseDto } from "../../../../../api/elements/dto/moveElementsBulkDto";
import ConfirmModal from "../../../../../components/AppModal/ConfirmModal";
import ElementSelect from "../../../../../components/ElementSelect/ElementSelect";
import { ElementId } from "../../../../../types/elements/elementId";
import { ElementNodeType } from "../../../../../types/elements/elementNodeType";
import { countNoun } from "../../../../../utils/countNoun";
import { BulkCallApi } from "../bulkCallApi";

const TARGET_TYPES: ElementNodeType[] = ["folder"];

function movedMessage({ moved, refused }: MoveElementsBulkResponseDto): string {
	const message =
		moved > 0 ? `${countNoun(moved, "element")} moved` : "Nothing to move";
	return refused > 0
		? `${message}; ${refused} skipped (a folder can't go inside itself)`
		: message;
}

interface MoveElementsModalProps {
	opened: boolean;
	elementIds: ElementId[];
	callApi: BulkCallApi;
	onClose: () => void;
	onSuccess: (message: string) => void;
}

export default function MoveElementsModal({
	opened,
	elementIds,
	callApi,
	onClose,
	onSuccess,
}: MoveElementsModalProps) {
	const [folder, setFolder] = useState<ElementId | null>(null);
	const [toTopLevel, setToTopLevel] = useState(false);

	function handleMove() {
		void callApi(async () => {
			const result = await moveElementsBulk({
				elementIds,
				targetId: toTopLevel ? null : folder,
			});
			onSuccess(movedMessage(result));
		});
	}

	return (
		<ConfirmModal
			opened={opened}
			title={`Move ${countNoun(elementIds.length, "element")}`}
			confirmLabel="Move"
			confirmDisabled={!folder && !toTopLevel}
			onConfirm={handleMove}
			onClose={onClose}>
			<Stack gap="sm">
				<ElementSelect
					label="Folder"
					placeholder="Search folders"
					types={TARGET_TYPES}
					value={toTopLevel ? null : folder}
					onChange={setFolder}
					disabled={toTopLevel}
					clearable
				/>
				<Checkbox
					label="Move to the top level instead"
					checked={toTopLevel}
					onChange={event =>
						setToTopLevel(event.currentTarget.checked)
					}
				/>
				<Text size="xs" c="dimmed">
					What&apos;s under an element moves with it.
				</Text>
			</Stack>
		</ConfirmModal>
	);
}
