export type Theme = "FollowSystem" | "Light" | "Dark";
export type LineWidth = "Narrow" | "Medium" | "Wide";
export type Font = { type: "systemDefault" } | { type: "named"; value: string };
export type AiProvider =
	| "ollama"
	| "openAI"
	| "openRouter"
	| "gemini"
	| "anthropic"
	| "chatGpt"
	| "claudeCode"
	| "antigravity";

export interface AiProviderSettings {
	modelName: string | null;
	apiKey?: string | null;
}

/** The account a subscription is signed in to. */
export interface AiAccountDto {
	email: string | null;
}

export interface AiProviderSettingsDto {
	/** Whether this build can use it, as some can't start other programs. */
	isAvailable: boolean;
	modelName: string | null;
	apiKeyIsSet: boolean;
	/** `null` for a provider without accounts, or while signed out. */
	account: AiAccountDto | null;
}

export default interface SettingsDto {
	baseDatabaseDirectory: string;

	theme: Theme;
	font: Font;
	fontHeadings: Font;
	fontMonospace: Font;
	zoomPercentage: number;
	lineWidth: LineWidth;
	autoSync: boolean;
	spellCheck: boolean;
	trashRetentionDays: number;

	enableAi: boolean;
	aiProvider: AiProvider;
	aiProviders: Record<AiProvider, AiProviderSettingsDto>;
}
