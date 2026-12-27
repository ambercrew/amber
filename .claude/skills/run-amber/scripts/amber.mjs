// Runs Amber apart from the user's own app and data, and drives it with Playwright. See SKILL.md.
//   node amber.mjs start [--db <file>] [--show]   build and start the real app (Linux)
//   node amber.mjs server                         start the sync server on its own database
//   node amber.mjs stop [--clean]                 stop what this started (and delete its data)
import { execFileSync, spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
// Beside the main checkout, also when this one is a worktree.
const siblings = dirname(
	dirname(resolve(repo, output("git", ["rev-parse", "--git-common-dir"]))),
);
export const website =
	process.env.AMBER_WEBSITE_DIR ?? join(siblings, "amber-website");
const backend =
	process.env.AMBER_BACKEND_DIR ?? join(siblings, "amber-backend");

// Not in /tmp, which is often held in memory.
export const runDir =
	process.env.AMBER_RUN_DIR ?? join(homedir(), ".cache/amber-run");
const data = join(runDir, "data/dev.amberapp.amber");
const pids = join(runDir, "pids.json");

const VITE_PORT = 1520; // The app's own 1420 may be the user's.
const DEBUG_PORT = 9343;
const SERVER = "http://localhost:5078"; // What development builds sync with.
const SERVER_DATABASE = "amber_run";

export const { chromium } = createRequire(join(website, "package.json"))(
	"playwright",
);
export const sleep = ms => new Promise(done => setTimeout(done, ms));

function output(command, args, options) {
	return execFileSync(command, args, {
		cwd: repo,
		encoding: "utf8",
		...options,
	}).trim();
}

async function answers(url) {
	try {
		await fetch(url);
		return true;
	} catch {
		return false;
	}
}

async function until(check, seconds, what, log) {
	for (
		const end = Date.now() + seconds * 1000;
		Date.now() < end;
		await sleep(250)
	)
		if (await check()) return;
	const tail =
		log && existsSync(log) ? readFileSync(log, "utf8").slice(-2000) : "";
	throw new Error(`${what} didn't start in ${seconds} s\n${tail}`);
}

const running = () =>
	existsSync(pids) ? JSON.parse(readFileSync(pids, "utf8")) : {};

/** Starts `command` in a process group of its own, logged to `<name>.log`, so `stop` ends all of it. */
function launch(name, command, args, options) {
	const log = join(runDir, `${name}.log`);
	const file = openSync(log, "w");
	const child = spawn(command, args, {
		cwd: repo,
		detached: true,
		stdio: ["ignore", file, file],
		...options,
	});
	child.unref();
	writeFileSync(pids, JSON.stringify({ ...running(), [name]: child.pid }));
	return log;
}

async function startVite() {
	if (await answers(`http://localhost:${VITE_PORT}`)) return;
	mkdirSync(runDir, { recursive: true });
	const log = launch("vite", process.execPath, [
		"node_modules/vite/bin/vite.js",
		"--port",
		`${VITE_PORT}`,
		"--strictPort",
	]);
	await until(
		() => answers(`http://localhost:${VITE_PORT}`),
		30,
		"Vite",
		log,
	);
}

export async function start({ db, show = false } = {}) {
	if (await answers(`http://127.0.0.1:${DEBUG_PORT}/json`))
		throw new Error("Already running: `stop` it first");
	execFileSync("cargo", ["build", "--features", "cef"], {
		cwd: join(repo, "src-tauri"),
		stdio: "inherit",
	});
	mkdirSync(join(runDir, "runtime"), { recursive: true, mode: 0o700 });
	mkdirSync(data, { recursive: true });
	if (db) {
		// A snapshot, so the original is only read. It's signed out, as secrets aren't in the database.
		for (const suffix of ["", "-wal", "-shm"])
			rmSync(join(data, `amber.dev.db${suffix}`), { force: true });
		output("sqlite3", [
			"-readonly",
			resolve(db),
			`VACUUM INTO '${join(data, "amber.dev.db")}'`,
		]);
	}
	await startVite();

	const bin = join(repo, "src-tauri/target/debug");
	const app = [
		join(bin, "Amber"),
		`--host-resolver-rules=MAP localhost:1420 localhost:${VITE_PORT}`,
	];
	const env = {
		...process.env,
		AMBER_DEBUG_PORT: `${DEBUG_PORT}`,
		LD_LIBRARY_PATH: bin,
		XDG_DATA_HOME: join(runDir, "data"),
		XDG_CONFIG_HOME: join(runDir, "config"),
		XDG_CACHE_HOME: join(runDir, "cache"),
		XDG_STATE_HOME: join(runDir, "state"),
	};
	// Its own D-Bus session, or the user's running app would be focused instead.
	let command = app;
	if (!show) {
		for (const name of Object.keys(env))
			if (
				/^(QT|KWIN|KDE|PLASMA|DISPLAY$|WAYLAND_|XDG_CURRENT)/.test(name)
			)
				delete env[name];
		env.XDG_RUNTIME_DIR = join(runDir, "runtime");
		const script = join(runDir, "app.sh");
		writeFileSync(
			script,
			`#!/bin/sh\nexec ${app.map(part => `'${part}'`).join(" ")}\n`,
			{ mode: 0o755 },
		);
		command = [
			"kwin_wayland",
			"--virtual",
			"--xwayland",
			"--width",
			"1400",
			"--height",
			"1050",
			"--no-lockscreen",
			"--socket",
			"amber-run",
			"--exit-with-session",
			script,
		];
	}
	const log = launch("app", "dbus-run-session", ["--", ...command], { env });
	const page = async () => {
		const tabs = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`).then(
			r => r.json(),
			() => [],
		);
		return tabs.some(tab => tab.url.startsWith("http://localhost:1420"));
	};
	await until(page, 60, "Amber", log);
}

/** The real app's page. `invoke(page, …)` calls a command of its backend. */
export async function connect() {
	const browser = await chromium.connectOverCDP(
		`http://127.0.0.1:${DEBUG_PORT}`,
	);
	const page = browser
		.contexts()
		.flatMap(context => context.pages())
		.find(p => p.url().startsWith("http://localhost:1420"));
	await page.locator("header").first().waitFor();
	return { browser, page };
}

export const invoke = (page, command, args) =>
	page.evaluate(
		([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a),
		[command, args],
	);

/**
 * The frontend in Chromium, on the website's demo library in place of the backend. `cfg` is mock.js's
 * (`dark`, `os: "android"`…), and `context` Playwright's (viewport, `hasTouch`…). `init` runs in the page
 * after mock.js, before the app.
 */
export async function openMock({
	path = "/",
	cfg = {},
	context = {},
	init,
} = {}) {
	await startVite();
	const browser = await chromium.launch();
	const page = await (
		await browser.newContext({
			colorScheme: cfg.dark ? "dark" : "light",
			...context,
		})
	).newPage();
	page.on("pageerror", error => console.warn("page error:", error.message));
	await page.route("http://localhost:8097/**", route => route.abort());
	const mock = readFileSync(
		join(website, "scripts/screenshots/mock.js"),
		"utf8",
	);
	await page.addInitScript(
		`window.__SHOT__ = ${JSON.stringify(cfg)};\n${mock}`,
	);
	if (init) await page.addInitScript(init);
	await page.goto(`http://localhost:${VITE_PORT}${path}`, {
		timeout: 60_000,
	});
	await page.locator("header").first().waitFor({ timeout: 60_000 });
	return {
		browser,
		page,
		missing: () => page.evaluate(() => [...(window.__MISSING__ ?? [])]),
	};
}

/**
 * Times `action` until the page stops changing: `settled` ms to the last change, `blocked` ms in tasks
 * over 50 ms, the `longest` of those, and `dropped` frames. Medians of `runs`, after one to warm up.
 */
export async function measure(page, action, { runs = 5, reset, cpu = 1 } = {}) {
	const session = await page.context().newCDPSession(page);
	await session.send("Emulation.setCPUThrottlingRate", { rate: cpu });
	const results = [];
	for (let run = 0; run <= runs; run++) {
		await reset?.(page);
		await sleep(500);
		await page.evaluate(() => {
			const m = (window.__measure = {
				start: performance.now(),
				last: performance.now(),
				tasks: [],
				frames: [],
			});
			m.changes = new MutationObserver(
				() => (m.last = performance.now()),
			);
			m.changes.observe(document, {
				subtree: true,
				childList: true,
				attributes: true,
				characterData: true,
			});
			m.long = new PerformanceObserver(list =>
				m.tasks.push(...list.getEntries().map(e => e.duration)),
			);
			m.long.observe({ type: "longtask" });
			const frame = time => {
				m.frames.push(time);
				m.raf = requestAnimationFrame(frame);
			};
			m.raf = requestAnimationFrame(frame);
		});
		await action(page);
		results.push(
			await page.evaluate(async () => {
				const m = window.__measure;
				while (
					performance.now() - m.last < 500 &&
					performance.now() - m.start < 20_000
				)
					await new Promise(done => setTimeout(done, 50));
				m.changes.disconnect();
				m.long.disconnect();
				cancelAnimationFrame(m.raf);
				const gaps = m.frames
					.slice(1)
					.map((time, i) => time - m.frames[i])
					.filter((_, i) => m.frames[i] <= m.last);
				const usual =
					[...gaps].sort((a, b) => a - b)[
						Math.floor(gaps.length / 2)
					] || 16.7;
				return {
					settled: m.last - m.start,
					blocked: m.tasks.reduce((sum, ms) => sum + ms, 0),
					longest: Math.max(0, ...m.tasks),
					dropped: gaps.reduce(
						(sum, gap) =>
							sum + Math.max(0, Math.round(gap / usual) - 1),
						0,
					),
				};
			}),
		);
	}
	await session.send("Emulation.setCPUThrottlingRate", { rate: 1 });
	const measured = results.slice(1);
	const median = key =>
		Math.round(
			measured.map(r => r[key]).sort((a, b) => a - b)[
				Math.floor(measured.length / 2)
			],
		);
	const spread = measured
		.map(r => Math.round(r.settled))
		.sort((a, b) => a - b);
	return {
		...Object.fromEntries(
			Object.keys(measured[0]).map(key => [key, median(key)]),
		),
		settledRange: [spread[0], spread.at(-1)],
	};
}

const psql = (sql, database = SERVER_DATABASE) =>
	output(
		"docker",
		[
			"compose",
			"-f",
			"docker-compose.local.yml",
			"exec",
			"-T",
			"db",
			"psql",
			"-U",
			"postgres",
			"-d",
			database,
			"-Atc",
			sql,
		],
		{ cwd: backend },
	);

export async function startServer() {
	if (await answers(SERVER))
		throw new Error(
			`${SERVER} is taken, maybe by the user's own server: ask before using it`,
		);
	mkdirSync(runDir, { recursive: true });
	execFileSync(
		"docker",
		["compose", "-f", "docker-compose.local.yml", "up", "-d", "--wait"],
		{ cwd: backend, stdio: "inherit" },
	);
	const limits = ["Global", "Auth", "Session"].flatMap(name =>
		["TokenLimit", "TokensPerPeriod"].map(key => [
			`${name}RateLimiterConfiguration__${key}`,
			"100000",
		]),
	);
	const log = launch(
		"server",
		"dotnet",
		["run", "--project", "Amber.WebApi", "--launch-profile", "http"],
		{
			cwd: backend,
			env: {
				...process.env,
				...Object.fromEntries(limits),
				ConnectionStrings__Database: `Host=127.0.0.1;Database=${SERVER_DATABASE};Username=postgres;Trust Server Certificate=true`,
			},
		},
	);
	await until(() => answers(SERVER), 120, "The server", log);
}

/** Signs the app up for a new account on `startServer`'s server and verifies its email. */
export async function signUp(page, username = `run${Date.now()}`) {
	const password = "Run-amber-1!";
	await invoke(page, "sign_up", {
		request: {
			username,
			password,
			email: `${username}@example.com`,
			firstName: "Run",
			lastName: "Amber",
		},
	});
	const code = psql(
		`SELECT "EmailVerificationCode" FROM users WHERE "Username" = '${username}'`,
	);
	await invoke(page, "verify_user_email", { verificationCode: code });
	await page.reload();
	await page.locator("header").first().waitFor();
	return { username, password };
}

export async function stop({ clean = false } = {}) {
	const started = running();
	for (const pid of Object.values(started))
		try {
			process.kill(-pid);
		} catch {
			// It already ended.
		}
	rmSync(pids, { force: true });
	if (!clean) return;
	await sleep(1500); // The app writes a little more as it ends.
	rmSync(runDir, { recursive: true, force: true, maxRetries: 5 });
	if (started.server)
		psql(
			`DROP DATABASE IF EXISTS ${SERVER_DATABASE} WITH (FORCE)`,
			"postgres",
		);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const [command, ...rest] = process.argv.slice(2);
	const db = rest.includes("--db")
		? rest[rest.indexOf("--db") + 1]
		: undefined;
	if (command === "start") await start({ db, show: rest.includes("--show") });
	else if (command === "server") await startServer();
	else if (command === "stop")
		await stop({ clean: rest.includes("--clean") });
	else throw new Error("Use start, server or stop");
	console.log(`${command}: done (${runDir})`);
}
