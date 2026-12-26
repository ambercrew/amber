import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getCurrentWindow, Window } from "@tauri-apps/api/window";
import { dragLinuxWindow } from "../../../api/systemChrome/api/systemChromeApi";
import TitleBar from "../../../components/TitleBar/TitleBar";
import SettingsDto from "../../../api/settings/dto/settingsDto";
import { isLinux, isMacOS, isMobile } from "../../../utils/tauriUtils";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

vi.mock(import("@tauri-apps/api/window"));
vi.mock(import("../../../api/systemChrome/api/systemChromeApi"));
vi.mock(import("../../../utils/tauriUtils"));

const appWindow = {
	isMaximized: vi.fn(),
	isFullscreen: vi.fn(),
	minimize: vi.fn(),
	toggleMaximize: vi.fn(),
	close: vi.fn(),
};

async function renderTitleBar(zoomPercentage = 100) {
	const result = renderWithProviders(
		<TitleBar>
			<span>Why we forget</span>
			<button type="button">Toggle left sidebar</button>
		</TitleBar>,
		{
			preloadedState: {
				settings: { settings: { zoomPercentage } as SettingsDto },
			},
		},
	);
	// The window's state arrives a tick after the first render.
	await act(async () => {});
	return result;
}

function resizeEdges(container: HTMLElement) {
	return container.querySelectorAll("[data-window-edge]");
}

describe("TitleBar", () => {
	beforeEach(() => {
		appWindow.isMaximized.mockResolvedValue(false);
		appWindow.isFullscreen.mockResolvedValue(false);
		vi.mocked(getCurrentWindow).mockReturnValue(
			appWindow as Partial<Window> as Window,
		);
		vi.mocked(isMobile).mockReturnValue(false);
		vi.mocked(isLinux).mockReturnValue(true);
		vi.mocked(isMacOS).mockReturnValue(false);
	});

	it("Should minimize, maximize and close the window when its buttons are clicked", async () => {
		// Arrange

		await renderTitleBar();
		const user = userEvent.setup();

		// Act

		await user.click(screen.getByRole("button", { name: "Minimize" }));
		await user.click(screen.getByRole("button", { name: "Maximize" }));
		await user.click(screen.getByRole("button", { name: "Close" }));

		// Assert

		expect(appWindow.minimize).toHaveBeenCalledOnce();
		expect(appWindow.toggleMaximize).toHaveBeenCalledOnce();
		expect(appWindow.close).toHaveBeenCalledOnce();
	});

	it("Should offer to restore the window, without resize edges, when it's maximized", async () => {
		// Arrange

		appWindow.isMaximized.mockResolvedValue(true);

		// Act

		const { container } = await renderTitleBar();

		// Assert

		expect(
			screen.getByRole("button", { name: "Restore" }),
		).toBeInTheDocument();
		expect(resizeEdges(container)).toHaveLength(0);
	});

	it("Should move the window when pressed outside its controls on Linux", async () => {
		// Arrange

		await renderTitleBar();

		// Act

		fireEvent.mouseDown(screen.getByText("Why we forget"), { detail: 1 });

		// Assert

		expect(dragLinuxWindow).toHaveBeenCalledExactlyOnceWith();
	});

	it("Should not move the window when a control is pressed or on a double click", async () => {
		// Arrange

		await renderTitleBar();

		// Act

		fireEvent.mouseDown(
			screen.getByRole("button", { name: "Toggle left sidebar" }),
			{ detail: 1 },
		);
		fireEvent.mouseDown(screen.getByText("Why we forget"), { detail: 2 });

		// Assert

		expect(dragLinuxWindow).not.toHaveBeenCalled();
	});

	it("Should resize the window from the pressed edge on Linux", async () => {
		// Arrange

		const { container } = await renderTitleBar();

		// Act

		fireEvent.mouseDown(
			container.querySelector("[data-window-edge=SouthEast]")!,
		);

		// Assert

		expect(dragLinuxWindow).toHaveBeenCalledExactlyOnceWith("SouthEast");
	});

	it("Should leave dragging and resizing to Tauri when on Windows", async () => {
		// Arrange

		vi.mocked(isLinux).mockReturnValue(false);

		// Act

		const { container } = await renderTitleBar();
		fireEvent.mouseDown(screen.getByText("Why we forget"), { detail: 1 });

		// Assert

		expect(resizeEdges(container)).toHaveLength(0);
		expect(dragLinuxWindow).not.toHaveBeenCalled();
	});

	it("Should keep as much room for macOS's window buttons when the page is zoomed out", async () => {
		// Arrange

		vi.mocked(isLinux).mockReturnValue(false);
		vi.mocked(isMacOS).mockReturnValue(true);

		// Act

		await renderTitleBar(50);

		// Assert

		expect(screen.getByTestId("macos-window-buttons")).toHaveStyle({
			width: "152px",
		});
	});

	it("Should leave the window buttons to the system when on macOS", async () => {
		// Arrange

		vi.mocked(isLinux).mockReturnValue(false);
		vi.mocked(isMacOS).mockReturnValue(true);

		// Act

		await renderTitleBar();

		// Assert

		expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
	});

	it("Should render nothing when on mobile", async () => {
		// Arrange

		vi.mocked(isMobile).mockReturnValue(true);

		// Act

		await renderTitleBar();

		// Assert

		expect(screen.queryByText("Why we forget")).toBeNull();
	});
});
