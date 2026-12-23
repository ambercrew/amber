import { invoke } from "@tauri-apps/api/core";
import { SavedQueryCreateRequestDto } from "../dto/savedQueryCreateRequestDto";
import { SavedQueryFilterDto } from "../dto/savedQueryFilterDto";
import { SavedQueryRenameRequestDto } from "../dto/savedQueryRenameRequestDto";
import { SavedQueryResponseDto } from "../dto/savedQueryResponseDto";
import { SavedQueryUpdateFiltersRequestDto } from "../dto/savedQueryUpdateFiltersRequestDto";

export function listSavedQueries(): Promise<SavedQueryResponseDto[]> {
	return invoke("list_saved_queries");
}

export function getSavedQueryFilters(
	id: string,
): Promise<SavedQueryFilterDto[]> {
	return invoke("get_saved_query_filters", { id });
}

export function createSavedQuery(
	dto: SavedQueryCreateRequestDto,
): Promise<SavedQueryResponseDto> {
	return invoke("create_saved_query", { dto });
}

export function renameSavedQuery(
	id: string,
	dto: SavedQueryRenameRequestDto,
): Promise<SavedQueryResponseDto> {
	return invoke("rename_saved_query", { id, dto });
}

export function updateSavedQueryFilters(
	id: string,
	dto: SavedQueryUpdateFiltersRequestDto,
): Promise<void> {
	return invoke("update_saved_query_filters", { id, dto });
}

export function duplicateSavedQuery(
	id: string,
): Promise<SavedQueryResponseDto> {
	return invoke("duplicate_saved_query", { id });
}

export function deleteSavedQuery(id: string): Promise<void> {
	return invoke("delete_saved_query", { id });
}
