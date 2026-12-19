import { createContext, use } from "react";
import { CollectHost } from "../../../collect/collectHost";

export const CollectContext = createContext<CollectHost | null>(null);

export function useCollect(): CollectHost {
	const value = use(CollectContext);
	if (!value)
		throw new Error("useCollect must be used inside CollectProvider");
	return value;
}
