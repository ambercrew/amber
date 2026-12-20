import { useLocalStorage } from "@mantine/hooks";

/** Whether an Element info group is open, remembered and shared with a field that needs to open its group. */
export function useInfoGroupOpened(storageKey: string, defaultOpened = true) {
	return useLocalStorage({
		key: `element-info-panel.${storageKey}.opened`,
		defaultValue: defaultOpened,
	});
}
