import { NameSource } from "../../../types/elements/nameSource";
import { invoke } from "@tauri-apps/api/core";
import { ReadingPosition } from "../../../types/elements/readingPosition";
import { CreateCardDto } from "../../../types/elements/createCardDto";
import { CreateExtractDto } from "../../../types/elements/createExtractDto";
import { CreateFolderDto } from "../../../types/elements/createFolderDto";
import { CreateLearningAssetDto } from "../../../types/elements/createLearningAssetDto";
import { ElementId } from "../../../types/elements/elementId";
import { MoveElementResponseDto } from "../dto/moveElementResponseDto";
import {
	MoveElementsBulkRequestDto,
	MoveElementsBulkResponseDto,
} from "../dto/moveElementsBulkDto";
import { CardContent } from "../../../types/elements/cardContent";
import { SetCardTypeDto } from "../../../types/elements/setCardTypeDto";
import { UpdateCardDto } from "../../../types/elements/updateCardDto";
import { UpdateExtractDto } from "../../../types/elements/updateExtractDto";
import { UpdateLearningAssetDto } from "../../../types/elements/updateLearningAssetDto";
import { UpdatePdfHighlightsDto } from "../../../types/elements/updatePdfHighlightsDto";
import { UpdateReadPointDto } from "../../../types/elements/updateReadPointDto";
import {
	ClearLearningAssetMarkDto,
	LearningAssetMark,
	SetLearningAssetMarkDto,
} from "../../../types/elements/learningAssetMark";
import { PdfHighlightsDto } from "../../../types/elements/pdfHighlightsDto";
import { LearningAssetSplitIdDto } from "../../../types/elements/learningAssetSplitIdDto";
import { LearningAssetSplitMetaDto } from "../../../types/elements/learningAssetSplitMetaDto";
import { LearningAssetHeadingDto } from "../../../types/elements/learningAssetHeadingDto";
import { LearningAssetSplitTextDto } from "../../../types/elements/learningAssetSplitTextDto";
import { AnyElementDto, MetaResponseDto } from "../dto/anyElementDto";
import { ElementDetailsResponseDto } from "../dto/elementDetailsDto";
import { NodeDto } from "../dto/nodeDto";
import {
	LearningAssetPartsPreviewRequestDto,
	LearningAssetPartsPreviewResponseDto,
} from "../dto/learningAssetPartsPreviewDto";
import { SplitLearningAssetRequestDto } from "../dto/splitLearningAssetRequestDto";
import { FindLearningAssetAnchorRequestDto } from "../dto/findLearningAssetAnchorRequestDto";
import { NewElementPriorityDto } from "../dto/newElementPriorityDto";
import {
	ChangeElementPrioritiesRequestDto,
	PreviewElementPrioritiesRequestDto,
	PriorityPlanResponseDto,
} from "../dto/changeElementPrioritiesDto";
import {
	PriorityPlacementDto,
	SetElementPrioritiesRequestDto,
} from "../dto/setElementPrioritiesRequestDto";
import {
	ResolvePriorityRequestDto,
	ResolvedPriorityResponseDto,
} from "../dto/resolvePriorityDto";
import { PriorityNeighborsResponseDto } from "../dto/priorityNeighborsDto";

export function getElementTree(): Promise<NodeDto[]> {
	return invoke("get_element_tree");
}

export function renameElement(
	elementId: ElementId,
	newName: string,
): Promise<void> {
	return invoke("rename_element", { elementId, newName });
}

export function createFolder(dto: CreateFolderDto): Promise<void> {
	return invoke("create_folder", { dto });
}

export function createLearningAsset(
	dto: CreateLearningAssetDto,
): Promise<void> {
	return invoke("create_learning_asset", { dto });
}

export function createExtract(dto: CreateExtractDto): Promise<void> {
	return invoke("create_extract", { dto });
}

export function createCard(dto: CreateCardDto): Promise<void> {
	return invoke("create_card", { dto });
}

export function updateLearningAsset(
	dto: UpdateLearningAssetDto,
): Promise<void> {
	return invoke("update_learning_asset", { dto });
}

export function getLearningAssetSplitManifest(
	learningAssetId: string,
): Promise<LearningAssetSplitMetaDto[]> {
	return invoke("get_learning_asset_split_manifest", { learningAssetId });
}

export function getLearningAssetSplitContent(
	splitId: LearningAssetSplitIdDto,
): Promise<string> {
	return invoke("get_learning_asset_split_content", { dto: splitId });
}

export function getLearningAssetSplitTexts(
	learningAssetId: string,
): Promise<LearningAssetSplitTextDto[]> {
	return invoke("get_learning_asset_split_texts", { learningAssetId });
}

export function getLearningAssetHeadings(
	learningAssetId: string,
): Promise<LearningAssetHeadingDto[]> {
	return invoke("get_learning_asset_headings", { learningAssetId });
}

export function previewLearningAssetParts(
	dto: LearningAssetPartsPreviewRequestDto,
): Promise<LearningAssetPartsPreviewResponseDto> {
	return invoke("preview_learning_asset_parts", { dto });
}

export function splitLearningAsset(
	dto: SplitLearningAssetRequestDto,
): Promise<void> {
	return invoke("split_learning_asset", { dto });
}

export function findLearningAssetHighlights(
	learningAssetId: string,
	elementId: string,
): Promise<ReadingPosition[]> {
	return invoke("find_learning_asset_highlights", {
		learningAssetId,
		elementId,
	});
}

export function findLearningAssetAnchor(
	dto: FindLearningAssetAnchorRequestDto,
): Promise<ReadingPosition | null> {
	return invoke("find_learning_asset_anchor", { dto });
}

export function updateReadPoint(dto: UpdateReadPointDto): Promise<void> {
	return invoke("update_read_point", { dto });
}

export function getLearningAssetMarks(
	learningAssetId: string,
): Promise<LearningAssetMark[]> {
	return invoke("get_learning_asset_marks", { learningAssetId });
}

export function setLearningAssetMark(
	dto: SetLearningAssetMarkDto,
): Promise<void> {
	return invoke("set_learning_asset_mark", { dto });
}

export function clearLearningAssetMark(
	dto: ClearLearningAssetMarkDto,
): Promise<void> {
	return invoke("clear_learning_asset_mark", { dto });
}

export function getPdfBytes(
	learningAssetId: string,
): Promise<{ bytesBase64: string }> {
	return invoke("get_pdf_bytes", { learningAssetId });
}

export function getPdfHighlights(
	learningAssetId: string,
): Promise<PdfHighlightsDto> {
	return invoke("get_pdf_highlights", { learningAssetId });
}

export function updatePdfHighlights(
	dto: UpdatePdfHighlightsDto,
): Promise<void> {
	return invoke("update_pdf_highlights", { dto });
}

export function updateExtract(dto: UpdateExtractDto): Promise<void> {
	return invoke("update_extract", { dto });
}

export function updateCard(dto: UpdateCardDto): Promise<void> {
	return invoke("update_card", { dto });
}

export function setCardType(dto: SetCardTypeDto): Promise<CardContent> {
	return invoke("set_card_type", { dto });
}

export function setElementNameSource(
	elementId: ElementId,
	nameSource: NameSource,
): Promise<void> {
	return invoke("set_element_name_source", { elementId, nameSource });
}

export function elementExists(elementId: ElementId): Promise<boolean> {
	return invoke("element_exists", { elementId });
}

export function getElementName(elementId: ElementId): Promise<string> {
	return invoke("get_element_name", { elementId });
}

export function getElementById(elementId: ElementId): Promise<AnyElementDto> {
	return invoke("get_element_by_id", { elementId });
}

export function getElementMeta(
	elementId: ElementId,
): Promise<MetaResponseDto | null> {
	return invoke("get_element_meta", { elementId });
}

export function getElementDetails(
	elementId: ElementId,
): Promise<ElementDetailsResponseDto> {
	return invoke("get_element_details", { elementId });
}

export type DropPosition = "before" | "after" | "inside";

export interface MoveElementDto {
	draggedId: ElementId;
	targetId: ElementId | null;
	position: DropPosition;
}

export function moveElement(
	dto: MoveElementDto,
): Promise<MoveElementResponseDto> {
	return invoke("move_element", { dto });
}

export function moveElementsBulk(
	dto: MoveElementsBulkRequestDto,
): Promise<MoveElementsBulkResponseDto> {
	return invoke("move_elements_bulk", { dto });
}

export function updateElementTags(
	elementId: ElementId,
	tags: string[],
): Promise<void> {
	return invoke("update_element_tags", { elementId, tags });
}

export function searchTags(query: string, limit: number): Promise<string[]> {
	return invoke("search_tags", { query, limit });
}

export function addTagBulk(
	elementIds: ElementId[],
	tags: string[],
): Promise<void> {
	return invoke("add_tag_bulk", { elementIds, tags });
}

export function removeTagBulk(
	elementIds: ElementId[],
	tags: string[],
): Promise<void> {
	return invoke("remove_tag_bulk", { elementIds, tags });
}

export function updateIntervalMultiplier(
	elementId: ElementId,
	intervalMultiplier: number,
): Promise<void> {
	return invoke("update_interval_multiplier", {
		elementId,
		intervalMultiplier,
	});
}

export function setElementPriorityByPosition(
	elementId: ElementId,
	position: number,
): Promise<void> {
	return invoke("set_element_priority_by_position", { elementId, position });
}

export function resolvePriority(
	dto: ResolvePriorityRequestDto,
): Promise<ResolvedPriorityResponseDto> {
	return invoke("resolve_priority", { dto });
}

export function previewElementPriorities(
	dto: PreviewElementPrioritiesRequestDto,
): Promise<PriorityPlanResponseDto> {
	return invoke("preview_element_priorities", { dto });
}

/** Returns the elements' old positions, for `setElementPriorities` to undo it. */
export function changeElementPriorities(
	dto: ChangeElementPrioritiesRequestDto,
): Promise<PriorityPlacementDto[]> {
	return invoke("change_element_priorities", { dto });
}

export function setElementPriorities(
	dto: SetElementPrioritiesRequestDto,
): Promise<PriorityPlacementDto[]> {
	return invoke("set_element_priorities", { dto });
}

export function getPriorityNeighbors(
	elementId: ElementId | null,
	position: number,
): Promise<PriorityNeighborsResponseDto> {
	return invoke("get_priority_neighbors", { elementId, position });
}

export function getPriorityQueueSize(): Promise<number> {
	return invoke("get_priority_queue_size");
}

export function getPriorityPositionForNewElement(
	parent: ElementId | null,
): Promise<NewElementPriorityDto> {
	return invoke("get_priority_position_for_new_element", { parent });
}

export function setDerivedFrom(
	elementId: ElementId,
	derivedFrom: ElementId | null,
): Promise<void> {
	return invoke("set_derived_from", { elementId, derivedFrom });
}
