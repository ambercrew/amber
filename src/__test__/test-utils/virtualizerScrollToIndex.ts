import { vi } from "vitest";

/** What the mocked `useVirtualizer` scrolls with, as jsdom has no layout to scroll. */
export const virtualizerScrollToIndex = vi.fn();

/** Likewise for the end of a list, such as a chat. */
export const virtualizerScrollToEnd = vi.fn();
