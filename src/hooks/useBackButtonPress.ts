import { useCallback, useEffect, useRef } from "react";
import {
	BackButtonPriority,
	defaultBackButtonManager,
} from "../managers/backButtonManager";

/**
 * Runs `cb` when Android's back button is pressed while `enabled`, as long as
 * nothing with a higher priority is listening. See `BackButtonManager`.
 * Returns whether a back press would run `cb` now, i.e. its overlay is on top.
 */
export default function useBackButtonPress(
	cb: () => void,
	enabled = true,
	priority: BackButtonPriority = BackButtonPriority.Medium,
): () => boolean {
	const cbRef = useRef(cb);
	const handlerRef = useRef<(() => void) | null>(null);

	useEffect(() => {
		cbRef.current = cb;
	});

	// `cb` is read through a ref so callers can pass an inline function without
	// re-registering the handler on every render.
	useEffect(() => {
		if (!enabled) return;
		const handler = () => cbRef.current();
		handlerRef.current = handler;
		const remove = defaultBackButtonManager.addHandler(handler, priority);
		return () => {
			remove();
			handlerRef.current = null;
		};
	}, [enabled, priority]);

	return useCallback(
		() =>
			handlerRef.current !== null &&
			defaultBackButtonManager.activeHandler === handlerRef.current,
		[],
	);
}
