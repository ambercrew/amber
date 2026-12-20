import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Editor from "../../../../../components/Editor/Editor";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";
import { htmlToLexicalJson } from "../../../../../components/Editor/lexicalJsonConversion";

/** Opens the right-click menu of the link in "see docs now" and clicks one of its actions. */
async function chooseLinkAction(name: string) {
	const user = userEvent.setup();
	renderWithProviders(
		<Editor
			initialContent={htmlToLexicalJson(
				'<p>see <a href="https://example.com/old">docs</a> now</p>',
			)}
		/>,
	);
	// Opened by right-click, so the menu reads the link under the pointer.
	await act(async () => {
		fireEvent.contextMenu(screen.getByText("docs"));
	});
	await user.click(await screen.findByRole("menuitem", { name: /^Link/ }));
	fireEvent.click(await screen.findByRole("menuitem", { name }));
	return user;
}

describe("Editing a link", () => {
	it("Should change the link's address when a new one is saved", async () => {
		// Arrange

		const user = await chooseLinkAction("Edit link");
		const field = await screen.findByLabelText("Address");

		// Act

		await user.clear(field);
		await user.type(field, "example.org/new{Enter}");

		// Assert

		await waitFor(() =>
			expect(screen.getByText("docs").closest("a")).toHaveAttribute(
				"href",
				"https://example.org/new",
			),
		);
		expect(screen.queryByLabelText("Address")).not.toBeInTheDocument();
	});

	it("Should not save when the address is empty", async () => {
		// Arrange

		const user = await chooseLinkAction("Edit link");

		// Act

		await user.clear(await screen.findByLabelText("Address"));

		// Assert

		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
	});

	it("Should keep the text when the link is removed", async () => {
		// Arrange & Act

		await chooseLinkAction("Remove link");

		// Assert

		const editor = screen.getByLabelText("Rich text editor");
		await waitFor(() => expect(editor.querySelector("a")).toBeNull());
		expect(editor).toHaveTextContent("see docs now");
	});
});

function ReadOnlyPlugin() {
	const [editor] = useLexicalComposerContext();
	useEffect(() => editor.setEditable(false), [editor]);
	return null;
}

describe("A link in a read-only editor", () => {
	function renderReadOnly() {
		renderWithProviders(
			<Editor
				initialContent={htmlToLexicalJson(
					'<p>see <a href="https://example.com/old">docs</a> now</p>',
				)}>
				<ReadOnlyPlugin />
			</Editor>,
		);
		return screen.getByText("docs");
	}

	it("Should ask to open it instead of following it when clicked", async () => {
		// Arrange

		const link = renderReadOnly();

		// Act

		let followed = true;
		await act(async () => {
			followed = fireEvent.click(link);
		});

		// Assert

		expect(followed).toBe(false);
		expect(await screen.findByRole("dialog")).toHaveTextContent(
			"https://example.com/old",
		);
	});

	it("Should offer no change to it when right-clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const link = renderReadOnly();

		// Act

		await act(async () => void fireEvent.contextMenu(link));
		await user.click(
			await screen.findByRole("menuitem", { name: /^Link/ }),
		);

		// Assert

		expect(
			await screen.findByRole("menuitem", { name: "Copy link" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("menuitem", { name: "Edit link" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("menuitem", { name: "Remove link" }),
		).not.toBeInTheDocument();
	});
});
