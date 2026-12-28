/** An AI app on this computer that Amber runs. */
export type LocalApp = "claudeCode" | "antigravity";

/** Whether it's ready to answer. */
export default interface LocalAppStatusDto {
	isInstalled: boolean;
	isSignedIn: boolean;
	/** The plan it says it uses, e.g. `pro`. `null` when it uses something else, like an API key, or doesn't say. */
	plan: string | null;
}
