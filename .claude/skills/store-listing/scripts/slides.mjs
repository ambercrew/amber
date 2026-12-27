// Draws the phone and tablet pictures of Google Play and the App Store, and Play's feature graphic:
// a headline over a device showing a raw screenshot. Run it after screenshots.mjs.
//   node slides.mjs [app-store/ipad-13]
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { draw, out, png, svg } from "./drawing.mjs";

const AMBER = "linear-gradient(135deg,#f08c0a,#d9541a)";
const INK = "#1f1b14";
const PAPER = "#fdfaf3";

/** In CSS pixels: the screen's width (`points`) and height, and its status bar's, which raw screenshots lack. */
const devices = {
	"android-phone": {
		points: 412,
		screen: 915,
		status: 40,
		radius: 0.12,
		bezel: 0.026,
		camera: "hole",
	},
	iphone: {
		points: 402,
		screen: 874,
		status: 54,
		radius: 0.16,
		bezel: 0.03,
		camera: "island",
	},
	"android-tablet-7": {
		points: 600,
		screen: 960,
		status: 28,
		radius: 0.05,
		bezel: 0.03,
	},
	"android-tablet-10": {
		points: 1280,
		screen: 800,
		status: 28,
		radius: 0.028,
		bezel: 0.02,
	},
	ipad: {
		points: 1376,
		screen: 1032,
		status: 28,
		radius: 0.028,
		bezel: 0.02,
	},
};

/** The set opens with what Amber is for, then goes through its steps in order, and ends with extras. */
const OPENING = "Remember what you read";
const steps = [
	["tutor", "Understand it", "with your AI tutor"],
	["extract", "Save", "the best parts"],
	["cards", "Make cards", "in seconds"],
	["review", "Review", "before you forget"],
	["progress", "See your progress", "day by day"],
];
const importing = ["import", "Bring anything", "articles, books, PDFs"];
const portraitSlides = [...steps, importing];
const landscapeSlides = [
	...steps,
	["browser", "Find", "anything you've saved"],
	importing,
];

const sets = {
	"google-play/phone": portrait("android-phone", 1080, 1920),
	"google-play/tablet-7": portrait("android-tablet-7", 1080, 1920),
	"google-play/tablet-10": landscape("android-tablet-10", 2560, 1440),
	"app-store/iphone-large": portrait("iphone", 1320, 2868),
	"app-store/iphone-medium": portrait("iphone", 1206, 2622),
	"app-store/ipad-13": landscape("ipad", 2752, 2064),
};

function raw(device, scene) {
	const folder = `raw/${device}`;
	const file = readdirSync(join(out, folder)).find(name =>
		name.endsWith(`-${scene}.png`),
	);
	if (!file) throw new Error(`No ${scene} in ${folder}: run screenshots.mjs`);
	return png(`${folder}/${file}`);
}

/** Wi-Fi, signal and a full battery, as Google asks for. */
const statusIcons = height =>
	`<svg height="${height}" viewBox="0 0 62 16" fill="${INK}"><path d="M10 14.5 1 5.2a13 13 0 0 1 18 0z"/><path d="M36 1v14H22z"/><rect x="41" y="2.5" width="18" height="11" rx="3"/><rect x="60" y="6" width="2" height="4" rx="1"/></svg>`;

const cameras = {
	hole: at =>
		`<i style="position:absolute;left:50%;top:50%;width:${at(16)}px;height:${at(16)}px;transform:translate(-50%,-50%);border-radius:50%;background:#000"></i>`,
	island: at =>
		`<i style="position:absolute;left:50%;top:${at(11)}px;width:${at(118)}px;height:${at(34)}px;transform:translateX(-50%);border-radius:${at(17)}px;background:#000"></i>`,
};

/** A device `width` pixels wide, at its natural height. `style` places it. */
function device(name, scene, width, style) {
	const { points, status, radius, bezel, camera } = devices[name];
	const edge = width * bezel;
	const at = value => (value * (width - 2 * edge)) / points;
	const image = raw(name, scene);
	return `<div style="width:${width}px;padding:${edge}px;border-radius:${width * radius}px;background:#17150f;box-shadow:0 0 0 ${width * 0.004}px #4a4539,0 ${width * 0.03}px ${width * 0.1}px #4a2c0a59;${style}">
  <div style="overflow:hidden;border-radius:${width * radius - edge}px;background:${PAPER}">
    <div style="position:relative;height:${at(status)}px;padding:0 ${at(camera ? 28 : 18)}px;display:flex;align-items:center;justify-content:space-between;font:600 ${at(camera ? 15 : 13)}px N;color:${INK};background:url(${image}) top/100% 1000000px">
      <span>9:41</span>${statusIcons(at(camera ? 13 : 11))}${camera ? cameras[camera](at) : ""}
    </div>
    <img src="${image}" style="display:block;width:100%">
  </div>
</div>`;
}

const circle = (size, x, y) =>
	`<i style="left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;border-radius:50%;background:${AMBER}"></i>`;

const paper = `<i style="inset:0;background:${PAPER}"></i>`;

const headline = (first, rest, size, style) =>
	`<div style="left:0;right:0;text-align:center;text-transform:uppercase;font:800 ${size}px/1.15 N;letter-spacing:-.01em;color:${INK};${style}"><span style="color:#d4640a">${first}</span><br>${rest}</div>`;

/** Amber's name over the opening headline, in white. */
const opening = (size, style) =>
	`<div style="color:#fff;font:800 ${size}px/1.15 N;letter-spacing:-.01em;text-transform:uppercase;${style}">
  <span style="display:flex;align-items:center;gap:${size * 0.25}px;font-size:${size * 0.6}px;margin-bottom:${size * 0.6}px"><img src="${svg("icon.svg")}" style="height:${size * 1.1}px;padding:${size * 0.16}px;border-radius:${size * 0.28}px;background:${PAPER}">Amber</span>${OPENING.split(" ").slice(0, 1)}<br>${OPENING.split(" ").slice(1, 3).join(" ")}<br>${OPENING.split(" ")[3]}</div>`;

/** Where a shape peeks in from the side, below the headline, as shares of the picture, in turn. */
const sides = [
	[1, 0.68],
	[0, 0.45],
	[1, 0.5],
	[0, 0.72],
	[1, 0.45],
	[0, 0.55],
	[1, 0.6],
];

/** The widest `name` can be for all of it to show within `height`. */
function wholeWidth(name, height) {
	const { points, screen, bezel } = devices[name];
	return height / ((screen / points) * (1 - 2 * bezel) + 2 * bezel);
}

function portrait(name, width, height) {
	const tablet = name.includes("tablet");
	const widest = width * (tablet ? 0.86 : 0.82);
	// A phone runs off the bottom edge, but not where that would hide the grade buttons.
	const widthFor = scene =>
		scene === "review"
			? Math.min(widest, wholeWidth(name, height * 0.78))
			: widest;
	return set => [
		{
			// One device across the first two pictures.
			files: [`${set}/1-opening.png`, `${set}/2-read.png`],
			width,
			height,
			html: `${paper}${circle(height * 1.25, width * 0.62, height * 0.52)}${circle(width * 0.5, width * 1.98, 0)}
${opening(width * 0.112, `left:${width * 0.08}px;top:${height * 0.1}px`)}
${device(name, "read", width * (tablet ? 0.95 : 0.88), `left:${width * 0.86}px;top:${height * 0.2}px;transform:rotate(12deg)`)}`,
		},
		...portraitSlides.map(([scene, first, rest], i) => ({
			files: [`${set}/${i + 3}-${scene}.png`],
			width,
			height,
			html: `${paper}${circle(width * 0.75, sides[i][0] * width, sides[i][1] * height)}
${headline(first, rest, width * 0.078, `top:${height * 0.055}px`)}
${device(name, scene, widthFor(scene), `left:${(width - widthFor(scene)) / 2}px;top:${height * 0.19}px`)}`,
		})),
	];
}

function landscape(name, width, height) {
	const deviceWidth = Math.min(width * 0.8, wholeWidth(name, height * 0.74));
	return set => [
		{
			files: [`${set}/1-read.png`],
			width,
			height,
			html: `${paper}${circle(width * 1.1, width * 0.16, height * 0.75)}${circle(width * 0.25, width * 0.98, 0)}
${opening(width * 0.052, `left:${width * 0.05}px;top:${height * 0.27}px`)}
${device(name, "read", width * 0.72, `left:${width * 0.44}px;top:${height * 0.2}px;transform:rotate(6deg)`)}`,
		},
		...landscapeSlides.map(([scene, first, rest], i) => ({
			files: [`${set}/${i + 2}-${scene}.png`],
			width,
			height,
			html: `${paper}${circle(width * 0.4, sides[i][0] * width, sides[i][1] * height)}
${headline(first, rest, width * 0.036, `top:${height * 0.05}px`)}
${device(name, scene, deviceWidth, `left:${(width - deviceWidth) / 2}px;top:${height * 0.22}px`)}`,
		})),
	];
}

const featureGraphic = {
	files: ["google-play/feature-graphic.png"],
	width: 1024,
	height: 500,
	html: () => `${paper}${circle(1000, 230, 560)}${circle(260, 1000, -20)}
${opening(62, "left:56px;top:92px")}
${device("android-phone", "read", 330, "left:610px;top:70px;transform:rotate(8deg)")}`,
};

const [only] = process.argv.slice(2);
if (only && !sets[only])
	throw new Error(`No such set. There are: ${Object.keys(sets).join(", ")}`);
const chosen = Object.entries(sets).filter(([set]) => !only || set === only);
// A renamed slide would leave its old file among the new ones.
for (const [set] of chosen)
	rmSync(join(out, set), { recursive: true, force: true });
await draw([
	...chosen.flatMap(([set, slides]) => slides(set)),
	...(only ? [] : [{ ...featureGraphic, html: featureGraphic.html() }]),
]);
