import { useLocalStorage } from "@mantine/hooks";

/** Whether an Element info group is open, remembered on this device. */
export function useInfoGroupOpened(storageKey: string, defaultOpened = true) {
	return useLocalStorage({
		key: `element-info-panel.${storageKey}.opened`,
		defaultValue: defaultOpened,
		// Read at once, as a group remounts per element and would animate from its default each time.
		getInitialValueInEffect: false,
	});
}
