// Draws HTML into the pictures of build/store/, for graphics.mjs and slides.mjs.
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, website } from "../../run-amber/scripts/amber.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
export const out = join(repo, "build/store");

const dataUrl = (type, file) =>
	`data:${type};base64,${readFileSync(file).toString("base64")}`;
export const svg = name => dataUrl("image/svg+xml", join(repo, "public", name));
export const png = file => dataUrl("image/png", join(out, file));
const font = dataUrl(
	"font/woff2",
	join(
		website,
		"node_modules/@fontsource-variable/noto-sans/files/noto-sans-latin-wght-normal.woff2",
	),
);

/**
 * Draws each `{ files, width, height, html }`, whose top elements are placed absolutely and whose font is
 * `N`. More than one file cuts the drawing into that many pictures, side by side.
 */
export async function draw(drawings) {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		for (const { files, width, height, html } of drawings) {
			await page.setViewportSize({ width: width * files.length, height });
			await page.setContent(
				`<style>@font-face{font-family:N;font-weight:100 900;src:url(${font})}*{box-sizing:border-box}body{margin:0;overflow:hidden}body>*{position:absolute}</style>${html}`,
			);
			await page.evaluate(() => document.fonts.ready);
			for (const [i, file] of files.entries()) {
				mkdirSync(dirname(join(out, file)), { recursive: true });
				await page.screenshot({
					path: join(out, file),
					clip: { x: i * width, y: 0, width, height },
					omitBackground: true,
				});
				console.log(file);
			}
		}
	} finally {
		await browser.close();
	}
}
