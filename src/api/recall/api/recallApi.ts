import { invoke } from "@tauri-apps/api/core";
import {
	RecallCheckpointDto,
	SaveRecallCheckpointRequestDto,
} from "../dto/recallCheckpointDto";
import { RecallSectionDto } from "../dto/recallSectionDto";

export function getRecallSections(
	learningAssetId: string,
): Promise<RecallSectionDto[]> {
	return invoke("get_recall_sections", { learningAssetId });
}

export function getRecallCheckpoints(
	learningAssetId: string,
): Promise<RecallCheckpointDto[]> {
	return invoke("get_recall_checkpoints", { learningAssetId });
}

export function saveRecallCheckpoint(
	dto: SaveRecallCheckpointRequestDto,
): Promise<void> {
	return invoke("save_recall_checkpoint", { dto });
}
