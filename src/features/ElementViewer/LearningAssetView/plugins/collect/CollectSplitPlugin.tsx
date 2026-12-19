import CollectPlugin from "../../../collect/CollectPlugin";
import { useRecordExtractReadPoint } from "../../../readPoint/readPointContext";
import { useSplit } from "../../core/readerCoreContext";
import { useCollect } from "./collectContext";

/** Collect in one split, moving the read point as an extract does. */
export default function CollectSplitPlugin() {
	const seq = useSplit();
	const host = useCollect();
	const recordReadPoint = useRecordExtractReadPoint();

	return (
		<CollectPlugin
			seq={seq}
			host={host}
			onCollected={endBlock => recordReadPoint(seq, endBlock)}
		/>
	);
}
