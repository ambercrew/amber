export interface UpdatePdfHighlightsDto {
	learningAssetId: string;
	highlightsJson: string;
	previousHighlightsJson?: string;
}
