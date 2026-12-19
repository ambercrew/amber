import { fireEvent, screen, within } from "@testing-library/react";
import { Menu } from "@mantine/core";
import userEvent from "@testing-library/user-event";
import { addListener } from "@reduxjs/toolkit";
import { createEditor } from "lexical";
import { openUrl } from "@tauri-apps/plugin-opener";
import { LinkOpenerProvider } from "../../../../../components/Editor/plugins/LinkPlugin/LinkOpenerProvider";
import { LinkMenuItems } from "../../../../../components/Editor/plugins/LinkPlugin/LinkMenuItems";
import {
	AnyElementDto,
	MetaResponseDto,
} from "../../../../../api/elements/dto/anyElementDto";
import {
	ImportLinkRequest,
	openImportModal,
} from "../../../../../stores/app/appReducer";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";

vi.mock(import("@tauri-apps/plugin-opener"));

const URL = "https://example.com/article";
const PARENT = { type: "folder" as const, id: "folder-1" };

function meta(elementId: MetaResponseDto["elementId"]): MetaResponseDto {
	return {
		elementId,
		name: "Element",
		nameSource: "manual",
		parent: PARENT,
		position: "a",
		tags: [],
		createdAt: "",
		modifiedAt: "",
		bibliographicalSourceId: null,
		derivedFrom: null,
	};
}

const EXTRACT: AnyElementDto = {
	type: "extract",
	data: {
		meta: meta({ type: "extract", id: "extract-1" }),
		content: "",
		intervalMultiplier: 1,
	},
};

const CARD: AnyElementDto = {
	type: "card",
	data: {
		meta: meta({ type: "card", id: "card-1" }),
		content: { type: "basic", front: "", back: "" },
	},
};

async function renderLinkMenu(currentElement: AnyElementDto | null, url = URL) {
	const user = userEvent.setup();
	const result = renderWithProviders(
		<LinkOpenerProvider>
			<Menu opened>
				<Menu.Target>
					<button type="button">Target</button>
				</Menu.Target>
				<Menu.Dropdown>
					<LinkMenuItems
						link={{ editor: createEditor(), key: "1", url }}
						onEdit={vi.fn()}
					/>
				</Menu.Dropdown>
			</Menu>
		</LinkOpenerProvider>,
		{
			preloadedState: {
				elements: {
					tree: [],
					isLoading: false,
					error: null,
					currentElement,
					zoomOwnedByCurrentView: false,
				},
			},
		},
	);
	const importRequests: (ImportLinkRequest | undefined)[] = [];
	result.store.dispatch(
		addListener({
			actionCreator: openImportModal,
			effect: ({ payload }) => {
				importRequests.push(payload);
			},
		}),
	);
	await user.click(screen.getByRole("menuitem", { name: /^Link/ }));
	return { ...result, importRequests };
}

describe("LinkMenuItems", () => {
	it("Should show the link's domain without www on the Link row when the menu opens", async () => {
		// Arrange & Act

		await renderLinkMenu(EXTRACT, "https://www.example.com/article");

		// Assert

		expect(
			screen.getByRole("menuitem", { name: /Link/ }),
		).toHaveTextContent("example.com");
		expect(screen.queryByText(/www\./)).not.toBeInTheDocument();
	});

	it("Should ask to confirm opening the link when Open link is clicked", async () => {
		// Arrange

		await renderLinkMenu(EXTRACT);

		// Act

		fireEvent.click(screen.getByRole("menuitem", { name: "Open link" }));

		// Assert

		expect(
			within(screen.getByRole("dialog")).getByText(URL),
		).toBeInTheDocument();
		expect(openUrl).not.toHaveBeenCalled();
	});

	it("Should copy the link when Copy link is clicked", async () => {
		// Arrange

		await renderLinkMenu(EXTRACT);

		// Act

		fireEvent.click(screen.getByRole("menuitem", { name: "Copy link" }));

		// Assert

		expect(await navigator.clipboard.readText()).toBe(URL);
	});

	it("Should ask the Import modal to import the link under the open element when Import as child is clicked", async () => {
		// Arrange

		const { store, importRequests } = await renderLinkMenu(EXTRACT);

		// Act

		fireEvent.click(
			screen.getByRole("menuitem", { name: "Import as child" }),
		);

		// Assert

		expect(importRequests).toEqual([
			{ url: URL, parent: { type: "extract", id: "extract-1" } },
		]);
		expect(store.getState().app.importModalOpened).toBe(true);
	});

	it("Should ask the Import modal to import the link beside the open element when Import as sibling is clicked", async () => {
		// Arrange

		const { importRequests } = await renderLinkMenu(EXTRACT);

		// Act

		fireEvent.click(
			screen.getByRole("menuitem", { name: "Import as sibling" }),
		);

		// Assert

		expect(importRequests).toEqual([{ url: URL, parent: PARENT }]);
	});

	it("Should separate the import actions from those on the link itself when an element is open", async () => {
		// Arrange & Act

		await renderLinkMenu(EXTRACT);

		// Assert

		const divider = screen.getByRole("menuitem", {
			name: "Remove link",
		}).nextElementSibling;
		expect(divider).not.toHaveAttribute("role", "menuitem");
		expect(divider?.nextElementSibling).toHaveTextContent(
			"Import as child",
		);
	});

	it("Should offer only Import as sibling when the open element is a card", async () => {
		// Arrange & Act

		await renderLinkMenu(CARD);

		// Assert

		expect(
			screen.queryByRole("menuitem", { name: "Import as child" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("menuitem", { name: "Import as sibling" }),
		).toBeInTheDocument();
	});

	it("Should not offer to import when no element is open", async () => {
		// Arrange & Act

		await renderLinkMenu(null);

		// Assert

		expect(
			screen.queryByRole("menuitem", { name: /Import/ }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("menuitem", { name: "Remove link" })
				.nextElementSibling,
		).toBeNull();
	});
});
