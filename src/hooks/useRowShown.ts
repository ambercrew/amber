import { useState } from "react";

/** Whether a row is shown in full: not if it mounts during a fast scroll, but once it is, it stays so, keeping its focus and state. */
export function useRowShown(fastScrolling: boolean): boolean {
	const [shown, setShown] = useState(!fastScrolling);
	if (!shown && !fastScrolling) setShown(true);
	return shown || !fastScrolling;
}
