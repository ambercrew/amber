import { fireEvent, screen, waitFor } from "@testing-library/react";
import {
	cancelChatGptSignIn,
	getLocalAppStatus,
	listChatGptModels,
	listLocalAppModels,
	signInToChatGpt,
	signOutOfChatGpt,
} from "../../../../api/aiIntegration/api/aiApi";
import {
	getSettings,
	updateSettings,
} from "../../../../api/settings/api/settingsApi";
import SettingsDto, {
	AiAccountDto,
	AiProvider,
} from "../../../../api/settings/dto/settingsDto";
import AiTab from "../../../../features/Settings/components/AiTab";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock("../../../../api/aiIntegration/api/aiApi");
vi.mock("../../../../api/settings/api/settingsApi");

const signedIn = { email: "reader@example.com" };

function buildSettings(
	aiProvider: AiProvider,
	account: AiAccountDto | null = null,
) {
	const provider = {
		isAvailable: true,
		modelName: null,
		apiKeyIsSet: false,
		account: null,
	};
	return {
		enableAi: true,
		aiProvider,
		aiProviders: {
			ollama: provider,
			openAI: provider,
			anthropic: provider,
			openRouter: provider,
			gemini: provider,
			antigravity: { ...provider, modelName: "default" },
			claudeCode: { ...provider, modelName: "sonnet" },
			chatGpt: { ...provider, modelName: "gpt-6.2-sol", account },
		},
	} as unknown as SettingsDto;
}

function renderTab(settings: SettingsDto) {
	return renderWithProviders(<AiTab />, {
		preloadedState: { settings: { settings } },
	});
}

describe("AiTab", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(listChatGptModels).mockResolvedValue([
			{ id: "gpt-6.2-sol", name: "GPT-6.2 Sol" },
			{ id: "gpt-6.1-terra", name: "GPT-6.1 Terra" },
		]);
		vi.mocked(listLocalAppModels).mockResolvedValue([
			{ id: "opus", name: "Opus 5.6" },
			{ id: "sonnet", name: "Sonnet 5.6" },
		]);
	});

	it("Should list subscriptions, CLIs and APIs apart when the provider is picked", () => {
		// Arrange

		renderTab(buildSettings("ollama"));

		// Act

		fireEvent.click(screen.getByRole("combobox", { name: "Provider" }));

		// Assert

		const texts = [
			"Subscription",
			"ChatGPT",
			"CLI",
			"Claude Code",
			"Antigravity",
			"API",
			"Ollama",
			"Gemini",
		].map(text => text.replace(/\s/g, ""));
		const listed = screen
			.getByRole("listbox", { hidden: true })
			.textContent.replace(/\s/g, "");
		expect(texts.map(text => listed.indexOf(text))).toEqual(
			texts.map(text => listed.indexOf(text)).sort((a, b) => a - b),
		);
		expect(texts.filter(text => !listed.includes(text))).toEqual([]);
	});

	it("Should save the API key under its provider when one is entered", async () => {
		// Arrange

		vi.mocked(updateSettings).mockResolvedValue();
		vi.mocked(getSettings).mockResolvedValue(buildSettings("anthropic"));
		renderTab(buildSettings("anthropic"));
		const field = screen.getByPlaceholderText(
			"Enter your Anthropic API key",
		);

		// Act

		fireEvent.change(field, { target: { value: "sk-ant-1" } });
		fireEvent.blur(field);

		// Assert

		await waitFor(() =>
			expect(updateSettings).toHaveBeenCalledWith(
				expect.objectContaining({
					aiProviders: {
						anthropic: { modelName: null, apiKey: "sk-ant-1" },
					},
				}),
			),
		);
	});

	it("Should describe a provider when the pointer is over it", async () => {
		// Arrange

		renderTab(buildSettings("ollama"));
		fireEvent.click(screen.getByRole("combobox", { name: "Provider" }));

		// Act

		fireEvent.mouseEnter(screen.getByText("ChatGPT").parentElement!);

		// Assert

		expect(
			await screen.findByText(/Uses the ChatGPT plan you already have/),
		).toBeInTheDocument();
	});

	it("Should show the account and its models when signing in works", async () => {
		// Arrange

		vi.mocked(signInToChatGpt).mockResolvedValue();
		vi.mocked(getSettings).mockResolvedValue(
			buildSettings("chatGpt", signedIn),
		);
		renderTab(buildSettings("chatGpt"));

		// Act

		fireEvent.click(screen.getByText("Continue with ChatGPT"));

		// Assert

		expect(
			await screen.findByText("reader@example.com"),
		).toBeInTheDocument();
		await waitFor(() =>
			expect(screen.getByRole("combobox", { name: "Model" })).toHaveValue(
				"GPT-6.2 Sol",
			),
		);
		expect(screen.queryByText("API key")).not.toBeInTheDocument();
	});

	it("Should show it's signed out and why when ChatGPT can't confirm it", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementationOnce(() => {});
		vi.mocked(signOutOfChatGpt).mockRejectedValue("Not confirmed");
		vi.mocked(getSettings).mockResolvedValue(buildSettings("chatGpt"));
		renderTab(buildSettings("chatGpt", signedIn));
		await screen.findByDisplayValue("GPT-6.2 Sol");

		// Act

		fireEvent.click(screen.getByText("Sign out"));

		// Assert

		expect(
			await screen.findByText("Continue with ChatGPT"),
		).toBeInTheDocument();
		expect(screen.getByText("Not confirmed")).toBeInTheDocument();
	});

	it("Should save the model when another one is picked", async () => {
		// Arrange

		vi.mocked(updateSettings).mockResolvedValue();
		vi.mocked(getSettings).mockResolvedValue(
			buildSettings("chatGpt", signedIn),
		);
		renderTab(buildSettings("chatGpt", signedIn));
		await screen.findByDisplayValue("GPT-6.2 Sol");
		fireEvent.click(screen.getByRole("combobox", { name: "Model" }));

		// Act

		fireEvent.click(screen.getByText("GPT-6.1 Terra"));

		// Assert

		await waitFor(() =>
			expect(updateSettings).toHaveBeenCalledWith(
				expect.objectContaining({
					aiProviders: { chatGpt: { modelName: "gpt-6.1-terra" } },
				}),
			),
		);
	});

	it.each([
		[
			{ isInstalled: false, isSignedIn: false, plan: null },
			"How to install it",
		],
		[
			{ isInstalled: true, isSignedIn: false, plan: null },
			/isn't signed in/,
		],
		[{ isInstalled: true, isSignedIn: true, plan: null }, /may be billed/],
		[
			{ isInstalled: true, isSignedIn: true, plan: "pro" },
			/Using your Claude Pro plan/,
		],
	])(
		"Should say how Claude Code stands when it's %o",
		async (status, text) => {
			// Arrange

			vi.mocked(getLocalAppStatus).mockResolvedValue(status);

			// Act

			renderTab(buildSettings("claudeCode"));

			// Assert

			expect(await screen.findByText(text)).toBeInTheDocument();
			expect(
				await screen.findByDisplayValue(
					status.isInstalled ? "Sonnet 5.6" : "Sonnet",
				),
			).toBeInTheDocument();
		},
	);

	it("Should say Antigravity runs on the Google account when it's signed in", async () => {
		// Arrange

		vi.mocked(getLocalAppStatus).mockResolvedValue({
			isInstalled: true,
			isSignedIn: true,
			plan: null,
		});

		// Act

		renderTab(buildSettings("antigravity"));

		// Assert

		expect(
			await screen.findByText("Using your Google account."),
		).toBeInTheDocument();
		expect(getLocalAppStatus).toHaveBeenCalledWith("antigravity");
	});

	it.each([
		["claudeCode", "using your Claude plan", "claude"],
		["antigravity", "using your Google account", "agy"],
	] as const)(
		"Should say how it works and what to install when %s is picked",
		async (app, account, command) => {
			// Arrange

			vi.mocked(getLocalAppStatus).mockResolvedValue({
				isInstalled: false,
				isSignedIn: false,
				plan: null,
			});

			// Act

			renderTab(buildSettings(app));

			// Assert

			const text = await screen.findByText(/Amber runs/);
			expect(text).toHaveTextContent(account);
			expect(text).toHaveTextContent(
				`command-line app (${command}) installed on this computer`,
			);
		},
	);

	it("Should look at Claude Code again when asked to", async () => {
		// Arrange

		const status = { isInstalled: true, isSignedIn: false, plan: null };
		vi.mocked(getLocalAppStatus).mockResolvedValueOnce(status);
		renderTab(buildSettings("claudeCode"));
		await screen.findByText(/isn't signed in/);
		vi.mocked(getLocalAppStatus).mockResolvedValueOnce({
			...status,
			isSignedIn: true,
			plan: "max",
		});

		// Act

		fireEvent.click(screen.getByText("Check again"));

		// Assert

		expect(
			await screen.findByText(/Using your Claude Max plan/),
		).toBeInTheDocument();
	});

	it.each([
		[true, "Claude Code is ready"],
		[false, "Claude Code isn’t ready"],
	])(
		"Should say how the check went when asked to check and signed in is %s",
		async (isSignedIn, title) => {
			// Arrange

			vi.mocked(getLocalAppStatus).mockResolvedValue({
				isInstalled: true,
				isSignedIn,
				plan: null,
			});
			renderTab(buildSettings("claudeCode"));
			await screen.findByDisplayValue("Sonnet 5.6");
			expect(screen.queryByText(title)).not.toBeInTheDocument();

			// Act

			fireEvent.click(screen.getByText("Check again"));

			// Assert

			expect(await screen.findByText(title)).toBeInTheDocument();
			expect(screen.getByText(/Checked at/)).toBeInTheDocument();
		},
	);

	it("Should be ready with unversioned models when Claude Code can't list them", async () => {
		// Arrange

		vi.mocked(getLocalAppStatus).mockResolvedValue({
			isInstalled: true,
			isSignedIn: true,
			plan: "pro",
		});
		vi.mocked(listLocalAppModels).mockRejectedValue("No answer");

		// Act

		renderTab(buildSettings("claudeCode"));

		// Assert

		expect(await screen.findByText("Ready")).toBeInTheDocument();
		await waitFor(() =>
			expect(screen.getByText("Check again")).toBeEnabled(),
		);
		expect(screen.getByDisplayValue("Sonnet")).toBeInTheDocument();
		expect(screen.queryByText("No answer")).not.toBeInTheDocument();
	});

	it("Should leave out a provider when this build can't use it", () => {
		// Arrange

		const settings = buildSettings("ollama");
		settings.aiProviders.claudeCode.isAvailable = false;
		renderTab(settings);

		// Act

		fireEvent.click(screen.getByRole("combobox", { name: "Provider" }));

		// Assert

		expect(screen.getByText("ChatGPT")).toBeInTheDocument();
		expect(screen.queryByText("Claude Code")).not.toBeInTheDocument();
	});

	it("Should offer to sign in again when ChatGPT ended the sign-in", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementationOnce(() => {});
		vi.mocked(listChatGptModels).mockRejectedValue("Sign-in ended");
		vi.mocked(getSettings).mockResolvedValue(buildSettings("chatGpt"));

		// Act

		renderTab(buildSettings("chatGpt", signedIn));

		// Assert

		expect(
			await screen.findByText("Continue with ChatGPT"),
		).toBeInTheDocument();
		expect(screen.getByText("Sign-in ended")).toBeInTheDocument();
	});

	it("Should load the models and drop the error when trying again works", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementationOnce(() => {});
		vi.mocked(listChatGptModels).mockRejectedValueOnce("Offline");
		vi.mocked(getSettings).mockResolvedValue(
			buildSettings("chatGpt", signedIn),
		);
		renderTab(buildSettings("chatGpt", signedIn));
		await screen.findByText("Offline");

		// Act

		fireEvent.click(screen.getByText("Try again"));

		// Assert

		await screen.findByDisplayValue("GPT-6.2 Sol");
		expect(screen.queryByText("Offline")).not.toBeInTheDocument();
	});

	it("Should offer to sign in again when the sign-in is cancelled", async () => {
		// Arrange

		let endSignIn = () => {};
		vi.mocked(signInToChatGpt).mockReturnValue(
			new Promise(resolve => (endSignIn = resolve)),
		);
		vi.mocked(cancelChatGptSignIn).mockImplementation(() => {
			endSignIn();
			return Promise.resolve();
		});
		vi.mocked(getSettings).mockResolvedValue(buildSettings("chatGpt"));
		renderTab(buildSettings("chatGpt"));
		fireEvent.click(screen.getByText("Continue with ChatGPT"));

		// Act

		fireEvent.click(await screen.findByText("Cancel"));

		// Assert

		await waitFor(() =>
			expect(screen.queryByText("Cancel")).not.toBeInTheDocument(),
		);
		expect(
			screen.getByRole("button", { name: "Continue with ChatGPT" }),
		).toBeEnabled();
	});
});
