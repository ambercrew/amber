import { ChangedKeys } from "../../../utils/syncChangedKeys";

export interface SyncResponseDto {
	/** The changed rows' keys per table, or `null` when too many changed to list. */
	changedKeys: ChangedKeys | null;
}
