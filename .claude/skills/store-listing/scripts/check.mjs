// Checks the texts in docs/store/ and the pictures in build/store/ against the stores' limits.
//   node check.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const problems = [];
const problem = (where, what) => problems.push(`${where}: ${what}`);

/** Per heading: `max` characters (`bytes` instead for some), of each list item where there's `items`. */
const TEXTS = {
	"google-play": {
		"App name": { max: 30 },
		"Short description": { max: 80 },
		"Full description": { max: 4000 },
		"Release notes": { max: 500 },
		"Feature graphic alt text": { max: 140 },
	},
	"app-store": {
		Name: { max: 30 },
		Subtitle: { max: 30 },
		"Promotional text": { max: 170 },
		Keywords: { bytes: 100 },
		Description: { max: 4000 },
		"What's new": { max: 4000, optional: true },
		"Review notes": { bytes: 4000 },
	},
	"microsoft-store": {
		"Short description": { max: 270 },
		Description: { max: 10_000 },
		"What's new": { max: 1500, optional: true },
		"Product features": { max: 200, items: 20 },
		"Search terms": { max: 40, items: 7, words: 21 },
		"Screenshot captions": { max: 200, items: 10 },
		Copyright: { max: 200 },
	},
};

const exactly =
	(...sizes) =>
	(width, height) =>
		sizes.some(([w, h]) => w === width && h === height);
const between =
	([minWidth, minHeight], [maxWidth, maxHeight]) =>
	(width, height) =>
		width >= minWidth &&
		height >= minHeight &&
		width <= maxWidth &&
		height <= maxHeight;
const ratio = (width, height) =>
	Math.max(width, height) / Math.min(width, height);
const sixteenByNine = (width, height) =>
	Math.abs(ratio(width, height) - 16 / 9) < 0.01;

/** Per folder or file: the sizes the store takes, how many pictures, and whether they may be transparent. */
const IMAGES = {
	"google-play/icon.png": { size: exactly([512, 512]), kb: 1024 },
	"google-play/feature-graphic.png": { size: exactly([1024, 500]) },
	"google-play/phone": {
		size: (w, h) =>
			between([320, 320], [3840, 3840])(w, h) && sixteenByNine(w, h),
		count: [2, 8],
		kb: 8192,
	},
	"google-play/tablet-7": { size: playTablet, count: [4, 8], kb: 8192 },
	"google-play/tablet-10": { size: playTablet, count: [4, 8], kb: 8192 },
	"app-store/iphone-large": {
		size: exactly([1260, 2736], [1290, 2796], [1320, 2868]),
		count: [1, 10],
	},
	"app-store/iphone-medium": {
		size: exactly([1179, 2556], [1206, 2622]),
		count: [1, 10],
	},
	"app-store/ipad-13": {
		size: exactly([2064, 2752], [2752, 2064], [2048, 2732], [2732, 2048]),
		count: [1, 10],
	},
	"mac-app-store/desktop": {
		size: exactly([1280, 800], [1440, 900], [2560, 1600], [2880, 1800]),
		count: [1, 10],
	},
	"microsoft-store/app-tile.png": { size: exactly([300, 300]), alpha: true },
	"microsoft-store/desktop": {
		size: between([1366, 768], [3840, 2160]),
		count: [4, 10],
	},
	"snap-store/icon.png": {
		size: exactly([512, 512]),
		alpha: true,
	},
	"snap-store/banner.png": {
		size: (w, h) => between([720, 240], [4320, 1440])(w, h) && w === 3 * h,
		kb: 2048,
	},
	"snap-store/desktop": {
		size: (w, h) =>
			between([480, 480], [3840, 2160])(w, h) && ratio(w, h) <= 2,
		count: [1, 5],
		kb: 2048,
	},
};

function playTablet(width, height) {
	return (
		between([1080, 1080], [7680, 7680])(width, height) &&
		sixteenByNine(width, height)
	);
}

function checkTexts(store, limits) {
	const file = join(repo, "docs/store", `${store}.md`);
	if (!existsSync(file)) return problem(store, "no texts");
	const fields = new Map(
		readFileSync(file, "utf8")
			.split(/^## /m)
			.slice(1)
			.map(section => {
				const [name] = section.split("\n", 1);
				return [name.trim(), section.slice(name.length).trim()];
			}),
	);
	for (const [name, limit] of Object.entries(limits)) {
		const text = fields.get(name);
		if (text) checkField(`${store}, ${name}`, text, limit);
		else if (!limit.optional) problem(store, `no "${name}"`);
	}
	for (const [name, text] of fields)
		for (const todo of text.match(/TODO.*/g) ?? [])
			problem(`${store}, ${name}`, todo);
}

function checkField(where, text, { max, bytes, items, words }) {
	const values = items
		? text.split("\n").map(line => line.replace(/^- /, "").trim())
		: [text];
	if (items && values.length > items)
		problem(where, `${values.length} items of ${items}`);
	for (const value of values) {
		const length = bytes ? Buffer.byteLength(value) : [...value].length;
		if (length > (bytes ?? max))
			problem(
				where,
				`${length} of ${bytes ?? max}: ${value.slice(0, 40)}…`,
			);
		if (!items) console.log(`${where}: ${length} of ${bytes ?? max}`);
	}
	const distinct = new Set(values.join(" ").toLowerCase().split(/\s+/)).size;
	if (words && distinct > words)
		problem(where, `${distinct} different words of ${words}`);
}

function checkImages(name, { size, count, alpha, kb }) {
	const path = join(repo, "build/store", name);
	if (!existsSync(path)) return problem(name, "missing");
	const files = count
		? readdirSync(path).map(file => join(path, file))
		: [path];
	if (count && (files.length < count[0] || files.length > count[1]))
		problem(name, `${files.length} pictures, not ${count.join(" to ")}`);
	for (const file of files) {
		const png = readFileSync(file);
		const where = file.slice(join(repo, "build/store/").length);
		// The PNG header: its size, then the color type, which is 4 or 6 with transparency.
		const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
		if (!size(width, height)) problem(where, `${width} × ${height}`);
		if (!alpha && [4, 6].includes(png[25])) problem(where, "transparent");
		if (kb && png.length > kb * 1024)
			problem(where, `${Math.round(png.length / 1024)} KB of ${kb}`);
	}
}

/** The Snap Store takes these from the package itself. */
function checkSnapcraft() {
	const yaml = readFileSync(join(repo, "snapcraft.yaml"), "utf8");
	for (const [key, max] of [
		["title", 40],
		["summary", 78],
	])
		checkField(
			`snapcraft.yaml, ${key}`,
			yaml.match(new RegExp(`^${key}: (.*)$`, "m"))[1],
			{ max },
		);
}

for (const [store, limits] of Object.entries(TEXTS)) checkTexts(store, limits);
checkSnapcraft();
for (const [name, limits] of Object.entries(IMAGES)) checkImages(name, limits);

if (problems.length) {
	console.error(`\nTo fix or fill in:\n${problems.join("\n")}`);
	process.exitCode = 1;
}
