// Draws the stores' icons and the Snap Store's banner into build/store/.
// Run it after screenshots.mjs, whose snap-store/desktop/1-read.png the banner shows.
import { draw, png, svg } from "./drawing.mjs";

/** The app's icon, on its background to the edges, as Play rounds the corners itself. */
const icon = () =>
	`<img src="${svg("bg.svg")}" style="inset:0;width:100%"><img src="${svg("android-fg.svg")}" style="inset:-15%;width:130%">`;
const bareIcon = () =>
	`<img src="${svg("icon.svg")}" style="inset:6%;width:88%">`;

/** `unit` is a hundredth of the height, so one design fits every shape. */
const banner = (width, height) => {
	const unit = height / 100;
	return `<div style="inset:0;background:radial-gradient(circle at 62% 45%,#fbe3ad,#fdf4de 70%)"></div>
<div style="left:${9 * unit}px;top:0;height:100%;display:flex;flex-direction:column;justify-content:center;gap:${7 * unit}px;color:#1f1b14">
  <span style="display:flex;align-items:center;gap:${3 * unit}px;font:600 ${9 * unit}px N"><img src="${svg("icon.svg")}" style="position:static;height:${13 * unit}px">Amber</span>
  <span style="font:700 ${15 * unit}px/1.15 N;letter-spacing:-.02em">Remember<br>what you<br><mark style="background:#f5cb5f;color:inherit;padding:0 ${1.5 * unit}px;margin-left:${-1.5 * unit}px">read</mark></span>
</div>
<img src="${png("snap-store/desktop/1-read.png")}" style="left:${width * 0.46}px;top:${14 * unit}px;height:${125 * unit}px;border-radius:${2 * unit}px;box-shadow:0 ${unit}px ${8 * unit}px #874d0d40">`;
};

const graphics = {
	"google-play/icon.png": [512, 512, icon],
	"microsoft-store/app-tile.png": [300, 300, bareIcon],
	"snap-store/icon.png": [512, 512, bareIcon],
	"snap-store/banner.png": [1920, 640, banner],
};

await draw(
	Object.entries(graphics).map(([file, [width, height, html]]) => ({
		files: [file],
		width,
		height,
		html: html(width, height),
	})),
);
