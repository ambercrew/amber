import { fireEvent, screen, waitFor } from "@testing-library/react";
import { useLocation } from "react-router";
import { openUrl } from "@tauri-apps/plugin-opener";
import AiMarkdown from "../../../../features/Ai/components/AiMarkdown";
import { getElementName } from "../../../../api/elements/api/elementsApi";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../api/elements/api/elementsApi"));
vi.mock(import("@tauri-apps/plugin-opener"));

describe("AiMarkdown", () => {
	beforeEach(() => vi.resetAllMocks());

	it("Should link to the element by its name when the markdown references one", async () => {
		// Arrange

		vi.mocked(getElementName).mockResolvedValue("Geography");

		// Act

		renderWithProviders(
			<AiMarkdown markdown='In <element-ref data-type="folder" data-id="f-1"></element-ref> **now**' />,
		);
		fireEvent.click(await screen.findByRole("link", { name: "Geography" }));

		// Assert

		expect(getElementName).toHaveBeenCalledWith({
			type: "folder",
			id: "f-1",
		});
		expect(screen.getByText("now").tagName).toBe("STRONG");
		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"/folder/f-1",
		);
	});

	it("Should color a code block and keep its text when its language is known", async () => {
		// Arrange

		const code = 'let a = "<b>";\nlet b = 2;\n';

		// Act

		const { container } = renderWithProviders(
			<AiMarkdown markdown={`\`\`\`rust\n${code}\`\`\``} />,
		);

		// Assert

		const block = container.querySelector("pre > code");
		await waitFor(() =>
			expect(block?.querySelector("span[style*='color']")).toBeTruthy(),
		);
		expect(block).toHaveTextContent(code, { normalizeWhitespace: false });
	});

	it("Should color the whole of a long block once it stops growing", async () => {
		// Arrange

		const code = "let a = 1;\n".repeat(300);
		const markdown = (text: string) => (
			<AiMarkdown markdown={`\`\`\`rust\n${text}`} />
		);
		const { container, rerender } = renderWithProviders(markdown(code));
		const countColored = () =>
			container.querySelectorAll("pre span[style*='color']").length;
		await waitFor(() => expect(countColored()).toBeGreaterThan(0));
		const before = countColored();

		// Act

		rerender(markdown(`${code}let b = 2;`));

		// Assert

		expect(container.querySelector("pre")).toHaveTextContent(/let b = 2;$/);
		expect(countColored()).toBe(before);
		await waitFor(() => expect(countColored()).toBeGreaterThan(before));
	});

	it.each([
		["4", { openedAtSpot: true, revealBlock: 4 }],
		["-1", null],
		["next", null],
	])(
		"Should open the element at its passage only when the block is a number, given %s",
		async (block, expected) => {
			// Arrange

			vi.mocked(getElementName).mockResolvedValue("Geography");
			let state: unknown;
			function StateProbe() {
				state = useLocation().state;
				return null;
			}

			// Act

			renderWithProviders(
				<>
					<AiMarkdown
						markdown={`<element-ref data-type="extract" data-id="e-1" data-block="${block}"></element-ref>`}
					/>
					<StateProbe />
				</>,
			);
			fireEvent.click(
				await screen.findByRole("link", { name: "Geography" }),
			);

			// Assert

			expect(state).toEqual(expected);
		},
	);

	it("Should show a missing element when the referenced element can't be found", async () => {
		// Arrange

		vi.mocked(getElementName).mockRejectedValue("Not found");

		// Act

		renderWithProviders(
			<AiMarkdown markdown='<element-ref data-type="card" data-id="c-1"></element-ref>' />,
		);

		// Assert

		expect(await screen.findByText("Missing element")).toBeInTheDocument();
	});

	it("Should leave the reference out when its type is unknown", () => {
		// Arrange

		// Act

		renderWithProviders(
			<AiMarkdown markdown='See <element-ref data-type="bogus" data-id="x"></element-ref>' />,
		);

		// Assert

		expect(screen.queryByRole("link")).not.toBeInTheDocument();
		expect(getElementName).not.toHaveBeenCalled();
	});

	it.each([
		["[Site](https://example.com/a)", "https://example.com/a"],
		["![Site](https://example.com/a.png)", "https://example.com/a.png"],
		[
			'<img src="//example.com/a.png" alt="Site">',
			"https://example.com/a.png",
		],
	])(
		"Should open the link in the browser once confirmed when %s is clicked",
		(markdown, expected) => {
			// Arrange

			renderWithProviders(<AiMarkdown markdown={markdown} />);

			// Act

			const wasFollowed = fireEvent.click(screen.getByText("Site"));
			const openedBefore = vi.mocked(openUrl).mock.calls.length;
			fireEvent.click(screen.getByRole("button", { name: "Open" }));

			// Assert

			expect(wasFollowed).toBe(false);
			expect(openedBefore).toBe(0);
			expect(openUrl).toHaveBeenCalledExactlyOnceWith(expected);
		},
	);

	it("Should stay on the page when a relative link is clicked", () => {
		// Arrange

		renderWithProviders(<AiMarkdown markdown="[Site](other/page)" />);

		// Act

		const wasFollowed = fireEvent.click(screen.getByText("Site"));

		// Assert

		expect(wasFollowed).toBe(false);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});
});
