import errorToString from "./errorToString";

/** Throws what several independent steps failed with as one error, each message on a line of its own. */
export function throwErrors(errors: unknown[]) {
	if (errors.length === 0) return;
	throw new Error([...new Set(errors.map(errorToString))].join("\n"));
}
