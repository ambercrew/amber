import { AiProvider } from "../api/settings/dto/settingsDto";

/** `app`: another app on this computer, which says itself when it isn't ready. */
type AiProviderAccess = "none" | "apiKey" | "account" | "app";

interface ProviderInfo {
	label: string;
	/** What using it means and costs, to choose by. */
	description: string;
	modelPlaceholder: string;
	/** What it needs besides a model. */
	access: AiProviderAccess;
}

export const AI_PROVIDERS: Record<AiProvider, ProviderInfo> = {
	chatGpt: {
		label: "ChatGPT",
		description:
			"Uses the ChatGPT plan you already have, which usually has to be a paid one. You sign in with your ChatGPT account, so there's no API key and no separate bill.",
		modelPlaceholder: "Pick a model",
		access: "account",
	},
	claudeCode: {
		label: "Claude Code",
		description:
			"Uses the Claude plan you already have, through the Claude Code app installed on this computer. There's no API key and no separate bill.",
		modelPlaceholder: "Pick a model",
		access: "app",
	},
	antigravity: {
		label: "Antigravity",
		description:
			"Uses your Google account, free or on a Google AI plan, through the Antigravity app installed on this computer. It works for the chat only. Google may use your chats to improve its products unless you turn that off in Antigravity.",
		modelPlaceholder: "Pick a model",
		access: "app",
	},
	ollama: {
		label: "Ollama",
		description:
			"Runs models on your own computer through Ollama's API. It's free and needs no key.",
		modelPlaceholder: "e.g. gemma4",
		access: "none",
	},
	openAI: {
		label: "OpenAI",
		description:
			"Uses your OpenAI API key. OpenAI bills what you use, separately from any ChatGPT plan.",
		modelPlaceholder: "e.g. gpt-6.1-terra",
		access: "apiKey",
	},
	anthropic: {
		label: "Anthropic",
		description:
			"Uses your Anthropic API key, which gives access to Claude. Anthropic bills what you use, separately from any Claude plan.",
		modelPlaceholder: "e.g. claude-opus-5-6",
		access: "apiKey",
	},
	openRouter: {
		label: "OpenRouter",
		description:
			"Uses your OpenRouter API key, which gives access to models from many companies, including Claude. OpenRouter bills what you use.",
		modelPlaceholder: "e.g. openai/gpt-6.1-terra",
		access: "apiKey",
	},
	gemini: {
		label: "Gemini",
		description:
			"Uses your Gemini API key from Google AI Studio. It's separate from a Google AI subscription.",
		modelPlaceholder: "e.g. gemini-3.8-flash",
		access: "apiKey",
	},
};

/** The providers as they're picked from: a plan signed in to here, one used through its own app, and an API. */
export const AI_PROVIDER_GROUPS: { label: string; providers: AiProvider[] }[] =
	[
		{
			label: "Subscription",
			providers: ["chatGpt"],
		},
		{
			label: "CLI",
			providers: ["claudeCode", "antigravity"],
		},
		{
			label: "API",
			providers: [
				"ollama",
				"openAI",
				"anthropic",
				"openRouter",
				"gemini",
			],
		},
	];
