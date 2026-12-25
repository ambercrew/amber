/* eslint-disable @typescript-eslint/no-empty-function */
import "@testing-library/jest-dom";
import type { TestingLibraryMatchers } from "@testing-library/jest-dom/matchers";
import { beforeEach, vi } from "vitest";
import {
	virtualizerScrollToEnd,
	virtualizerScrollToIndex,
} from "./test-utils/virtualizerScrollToIndex";

// Vitest 5 no longer merges `jest.Matchers`, and jest-dom's own `vitest` types target the old `Assertion<T>`.
declare module "vitest" {
	// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars -- merged interfaces must redeclare `T`
	interface Matchers<R, T> extends TestingLibraryMatchers<unknown, R> {}
}

vi.mock("@tauri-apps/api/app", () => ({
	onBackButtonPress: vi.fn().mockResolvedValue({ unregister: vi.fn() }),
}));

// Reads a global the Tauri shell injects, so it has to be stubbed here. Tests
// that care about the platform mock `utils/tauriUtils` instead.
vi.mock("@tauri-apps/plugin-os", () => ({
	type: vi.fn().mockReturnValue("linux"),
}));

// `convertFileSrc` reads a URL template the Tauri shell injects; stubbed with the Windows/CEF form.
vi.mock("@tauri-apps/api/core", async importOriginal => ({
	...(await importOriginal<typeof import("@tauri-apps/api/core")>()),
	convertFileSrc: (path: string, protocol = "asset") =>
		`http://${protocol}.localhost/${encodeURIComponent(path)}`,
}));

// The real `listen` needs Tauri internals jsdom lacks; tests about a specific event
// mock this module themselves and capture the handler.
vi.mock("@tauri-apps/api/event", () => ({
	listen: vi.fn().mockResolvedValue(() => {
		/* Empty */
	}),
}));

// jsdom has no layout, so nothing would ever be in view: every row renders instead.
vi.mock("@tanstack/react-virtual", async importOriginal => ({
	...(await importOriginal<typeof import("@tanstack/react-virtual")>()),
	useVirtualizer: ({
		count,
		getItemKey = index => index,
	}: {
		count: number;
		getItemKey?: (index: number) => string | number;
	}) => ({
		getVirtualItems: () =>
			Array.from({ length: count }, (_, index) => ({
				index,
				key: getItemKey(index),
				start: 0,
				end: 0,
			})),
		getTotalSize: () => 0,
		measureElement: () => undefined,
		scrollToIndex: virtualizerScrollToIndex,
		scrollToEnd: virtualizerScrollToEnd,
		takeSnapshot: () => [],
	}),
}));

// eslint-disable-next-line @typescript-eslint/unbound-method
const { getComputedStyle } = window;
window.getComputedStyle = elt => getComputedStyle(elt);
window.HTMLElement.prototype.scrollIntoView = () => {};
// Lexical measures the caret's range to scroll it into view after an update.
Range.prototype.getBoundingClientRect = () => new DOMRect();

Object.defineProperty(window, "matchMedia", {
	writable: true,
	value: vi.fn().mockImplementation(query => ({
		matches: false,
		// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
		media: query,
		onchange: null,
		addListener: vi.fn(),
		removeListener: vi.fn(),
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		dispatchEvent: vi.fn(),
	})),
});

Object.defineProperty(document, "fonts", {
	value: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
});

class ResizeObserver {
	observe() {}
	unobserve() {}
	disconnect() {}
}

window.ResizeObserver = ResizeObserver;

// jsdom has no layout, so report everything as intersecting and components using
// useInViewport (e.g. lazy images) behave as visible.
class IntersectionObserver {
	constructor(
		private callback: (
			entries: Pick<IntersectionObserverEntry, "isIntersecting">[],
		) => void,
	) {}
	observe(target: Element) {
		this.callback([{ isIntersecting: true } as IntersectionObserverEntry]);
		void target;
	}
	unobserve() {}
	disconnect() {}
}

window.IntersectionObserver =
	IntersectionObserver as unknown as typeof window.IntersectionObserver;

// Local storage
const localStorageMock = (() => {
	let store: Record<string, string> = {};
	return {
		getItem: (key: string) => store[key] || null,
		setItem: (key: string, value: string) => {
			store[key] = value.toString();
		},
		clear: () => {
			store = {};
		},
		removeItem: (key: string) => {
			delete store[key];
		},
		key: (index: number) => Object.keys(store)[index] ?? null,
		get length() {
			return Object.keys(store).length;
		},
	};
})();

Object.defineProperty(window, "localStorage", {
	value: localStorageMock,
});

// Components that persist state with `useLocalStorage` would otherwise leak
// that state into later tests in the same file.
beforeEach(() => {
	window.localStorage.clear();
});
