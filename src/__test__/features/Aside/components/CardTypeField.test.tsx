import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setCardType } from "../../../../api/elements/api/elementsApi";
import { CardResponseDto } from "../../../../api/elements/dto/anyElementDto";
import CardTypeField from "../../../../features/Aside/components/CardTypeField";
import InfoGroup from "../../../../features/Aside/components/InfoGroup";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../../../../managers/syncEventManager";
import { SAVE_FAILED } from "../../../../features/ElementViewer/utils/saveOpenEditors";
import { requestFocus } from "../../../../hooks/useFocusRequest";
import { CardContent } from "../../../../types/elements/cardContent";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../api/elements/api/elementsApi"));

const BASIC: CardContent = { type: "basic", front: "", back: "" };
const CLOZE: CardContent = { type: "cloze", text: "", extra: null };

function render(content: CardContent) {
	const card: CardResponseDto = {
		meta: {
			elementId: { type: "card", id: "card-1" },
			name: "Card",
			nameSource: "manual",
			parent: null,
			position: "0",
			tags: [],
			createdAt: "2024-01-01T00:00:00Z",
			modifiedAt: "2024-01-01T00:00:00Z",
			bibliographicalSourceId: null,
			derivedFrom: null,
		},
		content,
	};
	return renderWithProviders(
		<InfoGroup title="Details" storageKey="details" focusTarget="cardType">
			<CardTypeField card={card} />
		</InfoGroup>,
	);
}

const field = () => screen.getByRole("combobox", { name: "Card type" });

describe("CardTypeField", () => {
	beforeEach(() => localStorage.clear());

	it("Should change the type when another one is picked", async () => {
		// Arrange

		vi.mocked(setCardType).mockResolvedValue(BASIC);
		const user = userEvent.setup();
		render(CLOZE);

		// Act

		await user.click(field());
		await user.click(await screen.findByRole("option", { name: /^Basic/ }));

		// Assert

		await waitFor(() =>
			expect(setCardType).toHaveBeenCalledWith({
				id: "card-1",
				type: "basic",
			}),
		);
	});

	it("Should save what was typed before changing the type when an editor has unsaved changes", async () => {
		// Arrange

		const order: string[] = [];
		vi.mocked(setCardType).mockImplementation(() => {
			order.push("type");
			return Promise.resolve(CLOZE);
		});
		const save = () => {
			order.push("editor");
			return Promise.resolve();
		};
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PreSyncStart,
			save,
		);
		const user = userEvent.setup();
		render(BASIC);

		// Act

		await user.click(field());
		await user.click(await screen.findByRole("option", { name: /^Cloze/ }));

		// Assert

		await waitFor(() => expect(order[order.length - 1]).toBe("type"));
		expect(order[0]).toBe("editor");
		defaultGlobalSyncEventManager.removeListener(
			ListenerType.PreSyncStart,
			save,
		);
	});

	it("Should leave the type alone and say why when what was typed can't be saved", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.mocked(setCardType).mockClear();
		const failingSave = () => Promise.resolve(SAVE_FAILED);
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PreSyncStart,
			failingSave,
		);
		const user = userEvent.setup();
		render(BASIC);

		// Act

		await user.click(field());
		await user.click(await screen.findByRole("option", { name: /^Cloze/ }));

		// Assert

		expect(
			await screen.findByText(/last changes couldn't be saved/),
		).toBeInTheDocument();
		expect(setCardType).not.toHaveBeenCalled();
		defaultGlobalSyncEventManager.removeListener(
			ListenerType.PreSyncStart,
			failingSave,
		);
	});

	it("Should describe each type in its option when the list is opened", async () => {
		// Arrange

		const user = userEvent.setup();
		render(CLOZE);

		// Act

		await user.click(field());

		// Assert

		expect(
			await screen.findByRole("option", {
				name: /^Basic.*A question on the front/,
			}),
		).toBeInTheDocument();
	});

	it("Should grey out image occlusion with its reason when the card isn't one", async () => {
		// Arrange

		const user = userEvent.setup();
		render(BASIC);

		// Act

		await user.click(field());

		// Assert

		expect(
			await screen.findByRole("option", {
				name: /Image occlusion.*Made by hiding parts of an image/,
			}),
		).toHaveAttribute("data-combobox-disabled", "true");
	});

	it("Should show the error when the change fails", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.mocked(setCardType).mockRejectedValue(new Error("Busy"));
		const user = userEvent.setup();
		render(CLOZE);

		// Act

		await user.click(field());
		await user.click(await screen.findByRole("option", { name: /^Basic/ }));

		// Assert

		expect(await screen.findByText("Busy")).toBeInTheDocument();
	});

	it("Should open its group and take the focus when the command asks for it", async () => {
		// Arrange

		localStorage.setItem("element-info-panel.details.opened", "false");
		const { store } = render(BASIC);

		// Act

		act(() => void store.dispatch(requestFocus("cardType")));

		// Assert

		await waitFor(() => expect(field()).toHaveFocus());
		expect(localStorage.getItem("element-info-panel.details.opened")).toBe(
			"true",
		);
	});
});
