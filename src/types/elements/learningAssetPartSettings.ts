export interface LearningAssetPartSettings {
	/** Splits at headings of this level and above; `null` at none. */
	headingLevel: number | null;
	atHorizontalRules: boolean;
	/** A part with fewer words is joined with the next one. */
	minWords: number;
}
