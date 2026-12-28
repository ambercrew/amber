import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SectionedModal from "../../../components/AppModal/SectionedModal";
import { useIsSmallScreen } from "../../../hooks/useIsSmallScreen";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

vi.mock(import("../../../hooks/useIsSmallScreen"));
vi.mock(import("../../../hooks/useBackButtonPress"));

const sections = [
	{ value: "a", label: "First", icon: null, render: () => "First body" },
	{ value: "b", label: "Second", icon: null, render: () => "Second body" },
];

function renderSectionedModal() {
	renderWithProviders(
		<SectionedModal
			opened
			onClose={vi.fn()}
			title="Title"
			navAriaLabel="Open navigation"
			sections={sections}
		/>,
	);
}

/** Waits for the modal's focus trap to take focus, so it doesn't take it back later. */
async function waitForInitialFocus() {
	await waitFor(() => expect(document.body).not.toHaveFocus());
}

describe("SectionedModal", () => {
	beforeEach(() => {
		vi.mocked(useIsSmallScreen).mockReturnValue(false);
	});

	it("Should label the tab list and select the first section when opened", () => {
		// Arrange & Act

		renderSectionedModal();

		// Assert

		expect(
			screen.getByRole("tablist", { name: "Title sections" }),
		).toBeInTheDocument();
		expect(screen.getByRole("tab", { name: "First" })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		expect(screen.getByRole("tabpanel")).toHaveTextContent("First body");
	});

	it("Should focus the selected section when opened", async () => {
		// Arrange & Act

		renderSectionedModal();

		// Assert

		await waitFor(() =>
			expect(screen.getByRole("tab", { name: "First" })).toHaveFocus(),
		);
	});

	it("Should select the next section when pressing the down arrow", async () => {
		// Arrange

		const user = userEvent.setup();
		renderSectionedModal();
		await waitForInitialFocus();
		screen.getByRole("tab", { name: "First" }).focus();

		// Act

		await user.keyboard("{ArrowDown}");

		// Assert

		const second = screen.getByRole("tab", { name: "Second" });
		expect(second).toHaveFocus();
		expect(second).toHaveAttribute("aria-selected", "true");
		expect(screen.getByRole("tabpanel")).toHaveTextContent("Second body");
	});

	it("Should leave the tab list for the content when pressing Tab", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(
			<SectionedModal
				opened
				onClose={vi.fn()}
				title="Title"
				navAriaLabel="Open navigation"
				sections={[
					{
						value: "a",
						label: "First",
						icon: null,
						render: () => <button type="button">Inside</button>,
					},
					sections[1],
				]}
			/>,
		);
		await waitForInitialFocus();
		screen.getByRole("tab", { name: "First" }).focus();

		// Act

		await user.tab();

		// Assert

		expect(screen.getByRole("button", { name: "Inside" })).toHaveFocus();
	});

	it("Should scroll the content back to the top when switching sections", async () => {
		// Arrange

		const user = userEvent.setup();
		renderSectionedModal();
		const viewport = document.querySelector<HTMLElement>(
			".mantine-ScrollArea-viewport",
		)!;
		viewport.scrollTop = 100;

		// Act

		await user.click(screen.getByRole("tab", { name: "Second" }));

		// Assert

		expect(viewport.scrollTop).toBe(0);
	});

	it("Should scroll the modal body back to the top when switching sections on a small screen", async () => {
		// Arrange

		vi.mocked(useIsSmallScreen).mockReturnValue(true);
		const user = userEvent.setup();
		renderSectionedModal();
		const body = document.querySelector<HTMLElement>(
			".mantine-Modal-body",
		)!;
		body.scrollTop = 100;
		await user.click(
			screen.getByRole("button", { name: "Open navigation" }),
		);

		// Act

		await user.click(await screen.findByRole("tab", { name: "Second" }));

		// Assert

		expect(body.scrollTop).toBe(0);
	});

	it("Should lay out the drawer's tabs in a vertical root linked to the panel when on a small screen", async () => {
		// Arrange

		vi.mocked(useIsSmallScreen).mockReturnValue(true);
		const user = userEvent.setup();
		renderSectionedModal();

		// Act

		await user.click(
			screen.getByRole("button", { name: "Open navigation" }),
		);

		// Assert

		const tablist = await screen.findByRole("tablist");
		expect(
			tablist.closest(".mantine-Tabs-root[data-orientation='vertical']"),
		).not.toBeNull();
		expect(screen.getByRole("tabpanel")).toHaveAttribute(
			"aria-labelledby",
			screen.getByRole("tab", { name: "First" }).id,
		);
	});

	it("Should show the section it's asked to open at when opened again", () => {
		// Arrange

		const modal = (opened: boolean, openAt?: string) => (
			<SectionedModal
				opened={opened}
				onClose={vi.fn()}
				title="Title"
				navAriaLabel="Open navigation"
				sections={sections}
				openAt={openAt}
			/>
		);
		const { rerender } = renderWithProviders(modal(false));

		// Act

		rerender(modal(true, "b"));

		// Assert

		expect(screen.getByRole("tabpanel")).toHaveTextContent("Second body");
	});
});
