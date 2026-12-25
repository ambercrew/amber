import { act, renderHook } from "@testing-library/react";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	createEditor,
	LexicalEditor,
} from "lexical";
import { afterEach, describe, expect, it } from "vitest";
import { useSpaceAfterBlock } from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/useSpaceAfterBlock";

const STYLES = `
	p { padding-bottom: 8px; margin-bottom: 4px; }
	.boxed { background-color: rgb(240, 240, 240); }
`;

/** An editor with `count` paragraphs in a root inside an anchor, as a split renders it. */
function editorWith(count: number): {
	editor: LexicalEditor;
	root: HTMLElement;
} {
	const style = document.createElement("style");
	style.textContent = STYLES;
	const anchor = document.createElement("div");
	const root = document.createElement("div");
	anchor.append(root);
	document.body.append(style, anchor);
	const editor = createEditor({
		onError: error => {
			throw error;
		},
	});
	editor.setRootElement(root);
	editor.update(
		() => {
			for (let index = 0; index < count; index++)
				$getRoot().append(
					$createParagraphNode().append(
						$createTextNode(`Block ${index}`),
					),
				);
		},
		{ discrete: true },
	);
	return { editor, root };
}

function block(root: HTMLElement, index: number): HTMLElement {
	return root.children[index] as HTMLElement;
}

async function render(
	editor: LexicalEditor,
	blockIndex: number,
	space: number,
) {
	const boxRef = { current: document.createElement("div") };
	const hook = renderHook(
		({ space }) => useSpaceAfterBlock(editor, blockIndex, space, boxRef),
		{ initialProps: { space } },
	);
	await act(() => new Promise(resolve => requestAnimationFrame(resolve)));
	return hook;
}

describe("useSpaceAfterBlock", () => {
	afterEach(() => {
		document.body.innerHTML = "";
	});

	it("Should add the space to the block's own padding when the block paints no background", async () => {
		// Arrange

		const { editor, root } = editorWith(2);

		// Act

		await render(editor, 0, 100);

		// Assert

		expect(block(root, 0).style.paddingBottom).toBe("108px");
	});

	it("Should leave the space in the block's margin when its background would stretch over it", async () => {
		// Arrange

		const { editor, root } = editorWith(2);
		block(root, 0).classList.add("boxed");

		// Act

		await render(editor, 0, 100);

		// Assert

		expect(block(root, 0).style.paddingBottom).toBe("");
		expect(block(root, 0).style.marginBottom).toBe("104px");
	});

	it("Should leave the space in the root's padding when the last block paints a background", async () => {
		// Arrange

		const { editor, root } = editorWith(2);
		block(root, 1).classList.add("boxed");

		// Act

		await render(editor, 1, 100);

		// Assert

		expect(block(root, 1).style.marginBottom).toBe("");
		expect(root.style.paddingBottom).toBe("100px");
	});

	it("Should keep the block's own padding when the card takes no room", async () => {
		// Arrange

		const { editor, root } = editorWith(2);
		const hook = await render(editor, 0, 100);

		// Act

		hook.rerender({ space: 0 });

		// Assert

		expect(block(root, 0).style.paddingBottom).toBe("");
	});

	it("Should keep the space under its block when a block is added before it", async () => {
		// Arrange

		const { editor, root } = editorWith(2);
		await render(editor, 1, 100);

		// Act

		act(() =>
			editor.update(
				() =>
					$getRoot()
						.getFirstChildOrThrow()
						.insertBefore(
							$createParagraphNode().append(
								$createTextNode("New"),
							),
						),
				{ discrete: true },
			),
		);

		// Assert

		expect(block(root, 1).style.paddingBottom).toBe("");
		expect(block(root, 2).style.paddingBottom).toBe("108px");
	});
});
