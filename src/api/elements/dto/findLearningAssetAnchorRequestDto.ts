export interface FindLearningAssetAnchorRequestDto {
	learningAssetId: string;
	/** An in-document link's target, its `#` fragment without the `#`. */
	anchor: string;
}
