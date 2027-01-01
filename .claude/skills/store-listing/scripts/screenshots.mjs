// Takes the screenshots of every store from the real frontend on the demo library. See SKILL.md.
//   node screenshots.mjs                              everything → build/store/
//   node screenshots.mjs raw/android-phone            one set
//   node screenshots.mjs microsoft-store/desktop read one screenshot of it
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openMock, sleep, stop } from "../../run-amber/scripts/amber.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const out = join(repo, "build/store");

const ARTICLE = "/learningAsset/la-forget";
const touch = { hasTouch: true, isMobile: true };

/** Commands mock.js leaves out as they return nothing. */
const NOTHING_TO_ANSWER = new Set([
	"set_system_chrome_theme",
	"place_macos_window_buttons",
	"update_read_point",
]);

const blur = page => page.evaluate(() => document.activeElement?.blur());

async function expandTree(page) {
	for (const name of [
		"Learning & memory",
		"Why we forget",
		"Reviews spread over days",
	]) {
		await page.getByRole("treeitem", { name }).first().focus();
		await page.keyboard.press("ArrowRight");
		await sleep(250);
	}
	await blur(page);
}

async function showAnswer(page) {
	await page.keyboard.press("Control+Shift+L");
	await sleep(1500);
	await page.keyboard.press("Space");
	await sleep(500);
	await blur(page);
}

/** Selects with the mouse from the start of `from` to the end of `to`, so Amber's menu opens over it. */
async function select(page, from, to = from) {
	const ends = await page.evaluate(
		([from, to]) => {
			const find = text => {
				const walker = document.createTreeWalker(
					document.querySelector("main"),
					NodeFilter.SHOW_TEXT,
				);
				while (walker.nextNode()) {
					const start = walker.currentNode.data.indexOf(text);
					if (start < 0) continue;
					const range = document.createRange();
					range.setStart(walker.currentNode, start);
					range.setEnd(walker.currentNode, start + text.length);
					return [...range.getClientRects()];
				}
			};
			const [first, last] = [find(from)[0], find(to).at(-1)];
			return {
				start: [first.left + 1, first.top + first.height / 2],
				end: [last.right, last.top + last.height / 2],
			};
		},
		[from, to],
	);
	await page.mouse.move(...ends.start);
	await page.mouse.down();
	await page.mouse.move(...ends.end, { steps: 8 });
	await page.mouse.up();
}

/** The passage the pictures follow: saved in `extract`, and made into a card in `cards`. */
const PASSAGE = [
	"Reviews spread over days are worth far more than the same number of reviews crammed into one sitting. Each well-timed review flattens the curve, so the next one can wait longer.",
	"The best moment to review is just before you would forget: early enough that you can still recall it, late enough that recalling takes some effort. That effort is not a sign of failure. It is what makes the memory stronger.",
];

/** Gives the extract the whole passage, as the demo library's holds only its first sentence. */
const afterExtracting = `(passage => {
	const tauri = window.__TAURI_INTERNALS__;
	const { invoke } = tauri;
	tauri.invoke = async (command, args) => {
		const result = await invoke(command, args);
		if (command !== "get_element_by_id" || args.elementId.id !== "ex-spacing")
			return result;
		const document = JSON.parse(result.data.content);
		const [paragraph] = document.root.children;
		document.root.children = passage.map(text => ({
			...paragraph,
			children: [{ ...paragraph.children[0], text }],
		}));
		return {
			...result,
			data: { ...result.data, content: JSON.stringify(document) },
		};
	};
})(${JSON.stringify(PASSAGE)})`;

/** Takes the passage's highlight out of the article, as the demo library has it extracted already. */
function beforeExtracting() {
	const tauri = window.__TAURI_INTERNALS__;
	const { invoke } = tauri;
	const unmark = node =>
		node.children
			? {
					...node,
					children: node.children
						.map(unmark)
						.flatMap(child =>
							JSON.stringify({ ...child, children: [] }).includes(
								"ex-spacing",
							)
								? child.children
								: [child],
						),
				}
			: node;
	tauri.invoke = async (command, args) => {
		const result = await invoke(command, args);
		if (command !== "get_learning_asset_split_content") return result;
		const { root } = JSON.parse(result);
		return JSON.stringify({ root: unmark(root) });
	};
}

const extract = {
	path: ARTICLE,
	init: beforeExtracting,
	act: async page => {
		// High up, so that on a narrow screen the menu opens under the selection rather than over it.
		await page
			.getByRole("heading", { name: "The spacing effect" })
			.evaluate(heading => heading.scrollIntoView({ block: "start" }));
		await sleep(500);
		await select(
			page,
			"Reviews spread over days",
			"It is what makes the memory stronger.",
		);
	},
};

const importing = {
	path: "/folder/f-learn",
	act: async page => {
		await page.keyboard.press("Control+Shift+N");
		const link = page.getByLabel("Link or content");
		await link.fill("https://example.com/why-we-forget");
		await link.press("Enter");
		const file = (name, mimeType) => ({
			name,
			mimeType,
			buffer: Buffer.alloc(1),
		});
		await page
			.getByRole("dialog")
			.locator("input[type=file]")
			.setInputFiles([
				file("How We Learn.epub", "application/epub+zip"),
				file("Spacing effects, a review.pdf", "application/pdf"),
			]);
		await sleep(500);
		await blur(page);
	},
};

async function openChat(page) {
	await page.getByLabel("Toggle right sidebar").click();
	await sleep(800);
	await page.locator("aside input").first().click();
	await page.getByRole("option", { name: "Why spacing works" }).click();
	await sleep(600);
	await blur(page);
}

/** A chat that shows the AI's range: it reads the article and the library, explains, and drafts a card. */
function tutorChat() {
	const article = { type: "learningAsset", id: "la-forget" };
	const extract = id =>
		`<element-ref data-type="extract" data-id="${id}"></element-ref>`;
	const field = (label, text) =>
		`<approval-field data-label="${label}" data-name="${label.toLowerCase()}">${text}</approval-field>`;
	const card = {
		front: "Why review after some forgetting?",
		back: "Recalling it takes effort, which strengthens it.",
	};
	const toolCall = (id, name) => [
		{ type: "toolCall", value: { id, name, arguments: {} } },
		{ type: "toolResult", value: { id, text: "" } },
	];
	const contents = [
		{
			type: "human",
			value: "Explain spacing, then make a card",
		},
		...toolCall("t2", "search_library"),
		{
			type: "assistant",
			value: `Each review **flattens the curve**, so you forget more slowly. Recalling what has started to fade takes effort, and that strengthens it.\n\nYou saved the same idea in ${extract("ex-again")}.`,
		},
		{
			type: "toolCall",
			value: {
				id: "t3",
				name: "create_card",
				arguments: card,
				approval: { context: null, status: "pending" },
			},
		},
	];
	const messages = contents.map((content, i) => ({
		id: `m${i}`,
		createdDate: new Date().toISOString(),
		chatId: "chat-1",
		content,
		contextSnippets: [],
		...(content.value.approval && {
			toolLocation: article,
			approvalMarkdown:
				field("Front", card.front) + field("Back", card.back),
			approvalOpenElement: article,
		}),
	}));
	const tauri = window.__TAURI_INTERNALS__;
	const { invoke } = tauri;
	tauri.invoke = async (command, args) =>
		command === "get_chat_messages_ordered"
			? messages
			: invoke(command, args);
}

const tutor = {
	path: ARTICLE,
	cfg: { storage: { "aside.open-tab": "ai" } },
	init: tutorChat,
	act: openChat,
};

const cards = {
	path: "/extract/ex-spacing",
	init: afterExtracting,
	act: page => select(page, "just before you would forget"),
};

/** The diagram comes first in the queue with `extraCards`. */
const review = { path: ARTICLE, cfg: { extraCards: true }, act: showAnswer };

const progress = { path: "/" };

/** In the order the stores show them: read, understand, save, make cards, review, then what else there is. */
const desktopScenes = {
	read: { path: ARTICLE, act: expandTree },
	tutor,
	extract,
	cards: {
		...cards,
		act: async page => {
			await expandTree(page);
			await cards.act(page);
		},
	},
	review: {
		...review,
		act: async page => {
			await page.getByRole("tab", { name: /^Study queue/ }).click();
			await showAnswer(page);
		},
	},
	progress,
	browser: { path: "/browser" },
	import: importing,
};

/** The Snap Store takes five, so without the steps that the others show too. */
const { cards: _, progress: __, import: ___, ...fiveScenes } = desktopScenes;

const phoneScenes = {
	read: { path: ARTICLE },
	tutor,
	extract,
	cards,
	review,
	progress: {
		...progress,
		// Past the import box, so the year of activity shows too.
		act: page =>
			page.getByText("Studied today").evaluate(label => {
				label.style.scrollMarginTop = "2.5rem";
				label.scrollIntoView({ block: "start" });
			}),
	},
	import: importing,
};

/**
 * The `raw` ones are only a device's screen below its status bar, which slides.mjs draws the stores'
 * pictures from. For the others, `width` × `height` × `scale` is a size the store accepts.
 */
const sets = {
	"raw/android-phone": phone("android", 412, 875, 3),
	"raw/android-tablet-7": phone("android", 600, 932, 2),
	"raw/android-tablet-10": desktop("android", 1280, 772, 2, touch),
	"raw/iphone": phone("ios", 402, 820, 3),
	"raw/ipad": desktop("ios", 1376, 1004, 2, touch),
	"mac-app-store/desktop": desktop("macos", 1280, 800, 2),
	"microsoft-store/desktop": desktop("windows", 1280, 800, 2),
	"snap-store/desktop": {
		...desktop("linux", 1280, 800, 2),
		scenes: fiveScenes,
	},
};

function phone(os, width, height, scale) {
	return { os, width, height, scale, context: touch, scenes: phoneScenes };
}
function desktop(os, width, height, scale, context = {}) {
	return { os, width, height, scale, context, scenes: desktopScenes };
}

/** macOS draws these itself, where `macos_window_buttons.rs` puts them, so the page only leaves them room. */
const drawWindowButtons = page =>
	page.getByTestId("macos-window-buttons").evaluate(box => {
		box.style.cssText +=
			"display:flex;align-items:center;gap:8px;padding-left:14px";
		for (const color of ["#ff5f57", "#febc2e", "#28c840"]) {
			const button = document.createElement("i");
			button.style.cssText = `width:12px;height:12px;border-radius:50%;background:${color}`;
			box.append(button);
		}
	});

async function capture(setName, sceneName, number) {
	const { os, width, height, scale, context, scenes } = sets[setName];
	const { path, cfg, init, act } = scenes[sceneName];
	const file = `${setName}/${number}-${sceneName}.png`;
	const { browser, page, missing } = await openMock({
		path,
		cfg: { ...cfg, os },
		init,
		context: {
			viewport: { width, height },
			deviceScaleFactor: scale,
			locale: "en-US",
			...context,
		},
	});
	try {
		page.setDefaultTimeout(15_000);
		await sleep(1500);
		await act?.(page);
		// On the title bar, as the text shows its scrollbar while the mouse is over it.
		await page.mouse.move(2, 2);
		if (os === "macos") await drawWindowButtons(page);
		await sleep(1500);
		await page.screenshot({ path: join(out, file) });
		const unanswered = (await missing()).filter(
			command => !NOTHING_TO_ANSWER.has(command),
		);
		if (unanswered.length)
			console.warn(
				`${file}: mock.js doesn't answer ${unanswered.join(", ")}`,
			);
		console.log(file);
	} finally {
		await browser.close();
	}
}

const [onlySet, onlyScene] = process.argv.slice(2);
if (onlySet && !sets[onlySet])
	throw new Error(`No such set. There are: ${Object.keys(sets).join(", ")}`);
const queue = Object.entries(sets)
	.filter(([name]) => !onlySet || name === onlySet)
	.flatMap(([name, { scenes }]) =>
		Object.keys(scenes)
			.map((scene, i) => [name, scene, i + 1])
			.filter(([, scene]) => !onlyScene || scene === onlyScene),
	);
for (const name of new Set(queue.map(([set]) => set))) {
	// A renamed or reordered scene would leave its old file among the new ones.
	if (!onlyScene) rmSync(join(out, name), { recursive: true, force: true });
	mkdirSync(join(out, name), { recursive: true });
}

const failed = [];
const work = async () => {
	for (let job; (job = queue.shift());)
		await capture(...job).catch(error =>
			failed.push(`${job[0]} ${job[1]}: ${error.message.split("\n")[0]}`),
		);
};
try {
	// The first starts Vite and compiles the app, which the others then share.
	const first = queue.splice(1);
	await work();
	queue.push(...first);
	await Promise.all([work(), work(), work(), work()]);
} finally {
	await stop();
}
if (failed.length) {
	console.error(`Failed:\n${failed.join("\n")}`);
	process.exitCode = 1;
}
