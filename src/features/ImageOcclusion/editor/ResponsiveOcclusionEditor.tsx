import { useLayoutEffect } from "react";
import { useMantineTheme } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { modals } from "@mantine/modals";
import ImageOcclusionEditor, {
	OcclusionEditorTarget,
} from "./ImageOcclusionEditor";
import { smallScreenQuery } from "../../../hooks/useIsSmallScreen";
import {
	SAFE_AREA_BOTTOM,
	SAFE_AREA_TOP,
	safeAreaVerticalStyle,
} from "../../../utils/safeArea";

interface ResponsiveOcclusionEditorProps {
	modalId: string;
	/** The modal's inset from the screen's top and bottom while not full screen. */
	verticalMargin: string;
	target: OcclusionEditorTarget;
	onSaved?: (occlusionId: string) => void;
}

/** Keeps its modal full screen exactly while the window is small, even as it's resized. */
export default function ResponsiveOcclusionEditor({
	modalId,
	verticalMargin,
	target,
	onSaved,
}: ResponsiveOcclusionEditorProps) {
	const theme = useMantineTheme();
	// Read synchronously, so the first render agrees with the size the modal opened at.
	const fullScreen = useMediaQuery(
		smallScreenQuery(theme.breakpoints),
		undefined,
		{ getInitialValueInEffect: false },
	);

	// Before paint, so a small screen never sees the inset modal flash first.
	// Full screen, it clears the title bar, or the status and gesture bars, as `AppModal` does.
	useLayoutEffect(() => {
		modals.updateModal({
			modalId,
			fullScreen,
			styles: {
				content: fullScreen ? safeAreaVerticalStyle() : undefined,
			},
		});
	}, [modalId, fullScreen]);

	return (
		<ImageOcclusionEditor
			target={target}
			height={
				fullScreen
					? `calc(100dvh - ${SAFE_AREA_TOP} - ${SAFE_AREA_BOTTOM})`
					: `calc(100dvh - 2 * ${verticalMargin})`
			}
			onSaved={onSaved}
			onClose={() => modals.close(modalId)}
		/>
	);
}
