import { fireEvent, screen, waitFor } from "@testing-library/react";
import { notifications } from "@mantine/notifications";
import { attachAiPicture } from "../../../../api/aiIntegration/api/aiApi";
import SettingsDto from "../../../../api/settings/dto/settingsDto";
import FloatingMenuBar from "../../../../components/FloatingMenuBar/FloatingMenuBar";
import { useAiPictureMenuItems } from "../../../../features/ElementViewer/hooks/useAiPictureMenuItems";
import { localizeImage } from "../../../../features/Import/images/localize";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../api/aiIntegration/api/aiApi"));
vi.mock(import("../../../../features/Import/images/localize"));
// jsdom can't load an asset to see whether it's an SVG.
vi.mock(import("../../../../utils/svgToPng"), async importOriginal => ({
	...(await importOriginal()),
	svgToPng: vi.fn((src: string) => Promise.resolve(src)),
}));

const ASSET_SRC = `amber-asset:${"a".repeat(64)}`;

function renderMenu(src: string, { enableAi = true } = {}) {
	function Harness() {
		const items = useAiPictureMenuItems()({
			src,
			altText: "",
			occlusionId: null,
			setOcclusionId: vi.fn(),
		});
		return <FloatingMenuBar items={items} />;
	}

	return renderWithProviders(<Harness />, {
		preloadedState: { settings: { settings: { enableAi } as SettingsDto } },
	});
}

describe("useAiPictureMenuItems", () => {
	it("Should offer nothing when AI is off", () => {
		// Arrange & Act

		renderMenu(ASSET_SRC, { enableAi: false });

		// Assert

		expect(screen.queryByRole("button")).not.toBeInTheDocument();
	});

	it("Should attach the image to the chat when it's clicked", async () => {
		// Arrange

		vi.mocked(attachAiPicture).mockResolvedValue("picture");
		const { store } = renderMenu(ASSET_SRC);

		// Act

		fireEvent.click(screen.getByRole("button", { name: /AI context/i }));

		// Assert

		await waitFor(() =>
			expect(store.getState().ai.pictures).toEqual(["picture"]),
		);
		expect(attachAiPicture).toHaveBeenCalledWith({ src: ASSET_SRC });
	});

	it("Should say the image couldn't be stored when it can't be downloaded", async () => {
		// Arrange

		const src = "https://example.com/cell.png";
		vi.mocked(localizeImage).mockResolvedValue({
			ok: false,
			originalUrl: src,
		});
		const show = vi.spyOn(notifications, "show");
		renderMenu(src);

		// Act

		fireEvent.click(screen.getByRole("button", { name: /AI context/i }));

		// Assert

		await waitFor(() =>
			expect(show).toHaveBeenCalledWith(
				expect.objectContaining({
					message: "Couldn't download or store the image",
				}),
			),
		);
	});
});
