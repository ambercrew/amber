import { RootState } from "../store";

export const selectLinkHistoryPosition = (state: RootState, key: string) =>
	state.linkHistory.positions[key] ?? null;
