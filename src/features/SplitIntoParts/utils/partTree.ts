import { TreeNodeData } from "@mantine/core";
import {
	LearningAssetJoinedPartResponseDto,
	LearningAssetPartResponseDto,
} from "../../../api/elements/dto/learningAssetPartsPreviewDto";
import { partKeyOf } from "./partKeyOf";

interface PartTree {
	/** The parts, valued by their keys, with what was joined into each under it. */
	data: TreeNodeData[];
	/** The joined parts by their node's value. */
	joinedByValue: ReadonlyMap<string, LearningAssetJoinedPartResponseDto>;
}

export function partTreeOf(parts: LearningAssetPartResponseDto[]): PartTree {
	const joinedByValue = new Map<string, LearningAssetJoinedPartResponseDto>();
	// A joined part can start where the part holding it does, so its value includes that part's.
	const joinedNode = (
		part: LearningAssetJoinedPartResponseDto,
		parentValue: string,
	): TreeNodeData => {
		const value = `${parentValue}/${partKeyOf(part)}`;
		joinedByValue.set(value, part);
		return {
			value,
			label: part.title,
			children: part.joined.map(child => joinedNode(child, value)),
		};
	};
	const data = parts.map(part => {
		const value = partKeyOf(part);
		return {
			value,
			label: part.title,
			children: part.joined.map(child => joinedNode(child, value)),
		};
	});
	return { data, joinedByValue };
}
