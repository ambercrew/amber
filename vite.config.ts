/// <reference types="vitest" />
///// <reference types="vitest/config" />
/// <reference types="vite/client" />

import { defineConfig } from "vitest/config";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";

const host = process.env.TAURI_DEV_HOST as string | null;

// Tests run in one timezone, whose clocks skip a midnight, so mistakes in counting days show on any machine.
if (process.env.VITEST) process.env.TZ = "Africa/Cairo";

function injectDevTools() {
	return {
		name: "inject-devtools",
		transformIndexHtml(html: string) {
			if (process.env.NODE_ENV === "development") {
				return html.replace(
					"</head>",
					'<script src="http://localhost:8097"></script></head>',
				);
			}
			return html;
		},
	};
}

/** Imports each icon from its own file in tests, as the package's index loads about 3,000 files per test file. */
function importIconsDirectly() {
	return {
		name: "import-icons-directly",
		enforce: "pre" as const,
		transform: {
			filter: { id: /\/src\/config\/icons\.ts$/ },
			handler: (code: string) =>
				code.replace(
					/import \{([^}]*)\} from "@phosphor-icons\/react";/,
					(_, names: string) =>
						names
							.split(",")
							.map(name => name.trim())
							.filter(Boolean)
							.map(
								name =>
									`import { ${name} } from "@phosphor-icons/react/dist/csr/${name.replace(/Icon$/, "")}";`,
							)
							.join(" "),
				),
		},
	};
}

/** Names the file VS Code's language detection loads its other half from, as a bundler can't follow the computed name. */
function bundleLanguageDetection() {
	return {
		name: "bundle-language-detection",
		transform: {
			filter: { id: /vscode-languagedetection\/dist\/lib\/index\.js$/ },
			handler: (code: string) => {
				const computed = 'require("./"+r.u(e))';
				if (!code.includes(computed))
					throw new Error(
						"@vscode/vscode-languagedetection loads its other half differently now: update bundleLanguageDetection",
					);
				return code.replace(computed, 'require("./979.js")');
			},
		},
	};
}

// https://vitejs.dev/config/
export default defineConfig({
	plugins: [
		react(),
		babel({
			presets: [reactCompilerPreset()],
		}),
		injectDevTools(),
		...(process.env.VITEST ? [importIconsDirectly()] : []),
	],

	// The dev server bundles dependencies apart from the plugins above.
	optimizeDeps: {
		// Only a worker imports it, so it would be found, and the app reloaded, at the first import of code.
		include: ["@vscode/vscode-languagedetection"],
		rolldownOptions: { plugins: [bundleLanguageDetection()] },
	},

	worker: {
		format: "es",
		plugins: () => [bundleLanguageDetection()],
	},

	// Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
	//
	// 1. prevent vite from obscuring rust errors
	clearScreen: false,
	// 2. tauri expects a fixed port, fail if that port is not available
	server: {
		port: 1420,
		strictPort: true,
		host: host ?? false,
		hmr: host
			? {
					protocol: "ws",
					host,
					port: 1421,
				}
			: undefined,
		watch: {
			// 3. tell vite to ignore watching `src-tauri`
			ignored: ["**/src-tauri/**"],
		},
	},

	test: {
		globals: true,
		environment: "jsdom",
		// Shares a worker between files, each still isolated in its own VM context.
		pool: "vmThreads",
		// Contexts leak memory, so a worker past this is replaced.
		vmMemoryLimit: "500MB",
		fsModuleCache: true,
		setupFiles: "./src/__test__/setup.ts",
		css: true,
		// Mantine + userEvent component tests regularly need more than the 5s
		// default when the whole suite runs in parallel on a loaded machine.
		testTimeout: 20000,
		hookTimeout: 20000,
		coverage: {
			reporter: ["lcov"],
			include: ["src/**/*.{ts,tsx,js,jsx}"],
		},
		clearMocks: true,
	},
});
