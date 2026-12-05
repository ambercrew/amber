/** Per synced table, the first primary key value of each row a sync changed (an element's id for its rows). */
export type ChangedKeys = Record<string, string[]>;

/** Whether a sync changed a row keyed `key` in a table `inTable` accepts (any by default); `true` when unknown (`null`). */
export function syncChangedKey(
	changedKeys: ChangedKeys | null,
	key: string,
	inTable: (table: string) => boolean = () => true,
): boolean {
	if (!changedKeys) return true;
	return Object.entries(changedKeys).some(
		([table, keys]) => inTable(table) && keys.includes(key),
	);
}
