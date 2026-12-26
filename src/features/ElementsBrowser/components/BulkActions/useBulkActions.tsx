import { Fragment, useEffect, useState } from "react";
import { notifications } from "@mantine/notifications";
import {
	changeElementPriorities,
	setElementPriorities,
} from "../../../../api/elements/api/elementsApi";
import { PriorityChangeDto } from "../../../../api/elements/dto/changeElementPrioritiesDto";
import { PriorityPlacementDto } from "../../../../api/elements/dto/setElementPrioritiesRequestDto";
import {
	setElementsStatus,
	spreadDueDates,
	undoDueSpread,
} from "../../../../api/study/api/studyApi";
import { SpreadDueDatesRequestDto } from "../../../../api/study/dto/dueSpreadDto";
import { StudyProfileDto } from "../../../../api/study/dto/studyProfileDto";
import { BibliographicalSourceResponseDto } from "../../../../api/bibliographicalSources/dto/bibliographicalSourceDto";
import { SearchElementResultDto } from "../../../../api/search/dto/searchElementResultDto";
import useApi from "../../../../hooks/useApi";
import useAppDispatch from "../../../../hooks/useAppDispatch";
import { loadElementTree } from "../../../../stores/elements/elementsActions";
import { ElementStatus } from "../../../../types/study/elementStatus";
import { BulkCallApi } from "./bulkCallApi";
import ResetRepetitionsConfirmModal from "./modals/ResetRepetitionsConfirmModal";
import SetDueDateModal from "./modals/SetDueDateModal";
import SpreadDueDatesModal from "./modals/SpreadDueDatesModal";
import MoveElementsModal from "./modals/MoveElementsModal";
import SetPriorityModal from "./modals/SetPriorityModal";
import SetStudyProfileModal from "./modals/SetStudyProfileModal";
import AddTagModal from "./modals/AddTagModal";
import RemoveTagModal from "./modals/RemoveTagModal";
import SetSourceModal from "./modals/SetSourceModal";
import DeleteElementsConfirmModal from "./modals/DeleteElementsConfirmModal";
import errorToString from "../../../../utils/errorToString";
import { PRIORITY_CHANGED } from "../../../../types/events/priorityChangedEvent";
import { showDueUndoNotification } from "./dueUndoNotification";
import { showPriorityUndoNotification } from "./priorityUndoNotification";

export type BulkActionModal =
	| "reset"
	| "due"
	| "spreadDue"
	| "profile"
	| "priority"
	| "addTag"
	| "removeTag"
	| "source"
	| "move"
	| "delete";

function statusMessage(
	status: ElementStatus,
	label: string,
	applied: number,
	total: number,
): string {
	const message = `Status set to ${label.toLowerCase()}`;
	const skipped = total - applied;
	if (skipped === 0) return message;
	const reason =
		status === "finished"
			? "only learning assets and extracts can be finished"
			: "folders have no status, and deleted elements are skipped";
	return `${message} for ${applied} of ${total}; ${skipped} skipped (${reason})`;
}

function showError(error: unknown) {
	notifications.show({ message: errorToString(error), color: "red" });
}

interface BulkActionsOptions {
	elements: SearchElementResultDto[];
	profiles: StudyProfileDto[];
	sources: BibliographicalSourceResponseDto[];
	/** Called once `elements` are deleted; other actions leave them selected, for the next one. */
	onDeleted: () => void;
	/** Called when the results need searching again; a priority change announces itself. */
	onActionComplete: () => void;
}

/** Runs the actions of `BulkActionMenuItems` on `elements`; `modals` must be rendered outside the menu. */
export function useBulkActions({
	elements,
	profiles,
	sources,
	onDeleted,
	onActionComplete,
}: BulkActionsOptions) {
	const elementIds = elements.map(({ type, id }) => ({ type, id }));
	const [openModal, setOpenModal] = useState<BulkActionModal | null>(null);
	const [openSeq, setOpenSeq] = useState(0);
	const { callApi, isSendingRequest, errorMessage, clearErrorMessage } =
		useApi();
	const dispatch = useAppDispatch();

	const firstDueDate = elements.find(result => result.due)?.due ?? null;

	const bulkCallApi: BulkCallApi = cb =>
		callApi(cb, () => dispatch(loadElementTree()));

	useEffect(() => {
		if (!errorMessage) return;
		notifications.show({ message: errorMessage, color: "red" });
		clearErrorMessage();
	}, [errorMessage, clearErrorMessage]);

	function openBulkModal(type: BulkActionModal) {
		setOpenModal(type);
		setOpenSeq(seq => seq + 1);
	}

	function closeModal() {
		setOpenModal(null);
	}

	function handleSuccess(message: string) {
		notifications.show({ message });
		closeModal();
		onActionComplete();
	}

	function handleSetStatus(status: ElementStatus, label: string) {
		void bulkCallApi(async () => {
			const applied = await setElementsStatus(elementIds, status);
			handleSuccess(
				statusMessage(status, label, applied, elementIds.length),
			);
		});
	}

	function handleSpreadDue(request: SpreadDueDatesRequestDto) {
		void callApi(async () => {
			const spreadDues = await spreadDueDates(request);
			// The Browser searches again on its own, as the due dates changed.
			showDueUndoNotification(spreadDues.length, () => {
				undoDueSpread(spreadDues).catch(showError);
			});
		});
	}

	async function undoPriorities(previous: PriorityPlacementDto[]) {
		await setElementPriorities({ placements: previous });
		window.dispatchEvent(new Event(PRIORITY_CHANGED));
	}

	function handleSetPriority(change: PriorityChangeDto) {
		void callApi(async () => {
			const previous = await changeElementPriorities({
				elementIds,
				change,
			});
			window.dispatchEvent(new Event(PRIORITY_CHANGED));
			showPriorityUndoNotification(previous.length, () => {
				// Shown directly, as the Browser may be closed by the time Undo is pressed.
				undoPriorities(previous).catch(showError);
			});
			closeModal();
		});
	}

	const modals = (
		<Fragment key={openSeq}>
			<ResetRepetitionsConfirmModal
				opened={openModal === "reset"}
				elementIds={elementIds}
				callApi={bulkCallApi}
				onClose={closeModal}
				onSuccess={() => handleSuccess("Repetitions reset")}
			/>
			<SetDueDateModal
				opened={openModal === "due"}
				elementIds={elementIds}
				defaultDue={firstDueDate}
				callApi={bulkCallApi}
				onClose={closeModal}
				onSuccess={() => handleSuccess("Due date updated")}
			/>
			<SpreadDueDatesModal
				opened={openModal === "spreadDue"}
				elementIds={elementIds}
				onSpread={handleSpreadDue}
				onClose={closeModal}
			/>
			<SetStudyProfileModal
				opened={openModal === "profile"}
				elementIds={elementIds}
				profiles={profiles}
				callApi={bulkCallApi}
				onClose={closeModal}
				onSuccess={() => handleSuccess("Study profile updated")}
			/>
			<SetPriorityModal
				opened={openModal === "priority"}
				elements={elements}
				isSaving={isSendingRequest}
				onApply={handleSetPriority}
				onClose={closeModal}
			/>
			<AddTagModal
				opened={openModal === "addTag"}
				elementIds={elementIds}
				callApi={bulkCallApi}
				onClose={closeModal}
				onSuccess={() => handleSuccess("Tags added")}
			/>
			<RemoveTagModal
				opened={openModal === "removeTag"}
				elementIds={elementIds}
				selectedResults={elements}
				callApi={bulkCallApi}
				onClose={closeModal}
				onSuccess={() => handleSuccess("Tags removed")}
			/>
			<SetSourceModal
				opened={openModal === "source"}
				elementIds={elementIds}
				sources={sources}
				callApi={bulkCallApi}
				onClose={closeModal}
				onSuccess={() => handleSuccess("Source updated")}
			/>
			<MoveElementsModal
				opened={openModal === "move"}
				elementIds={elementIds}
				callApi={bulkCallApi}
				onClose={closeModal}
				onSuccess={handleSuccess}
			/>
			<DeleteElementsConfirmModal
				opened={openModal === "delete"}
				elementIds={elementIds}
				callApi={bulkCallApi}
				onClose={closeModal}
				onSuccess={() => {
					onDeleted();
					handleSuccess("Elements deleted");
				}}
			/>
		</Fragment>
	);

	return {
		modals,
		menuItemProps: {
			onOpenModal: openBulkModal,
			onSetStatus: handleSetStatus,
		},
	};
}
