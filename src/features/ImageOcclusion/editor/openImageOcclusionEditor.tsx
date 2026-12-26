import { FocusTrap } from "@mantine/core";
import { modals } from "@mantine/modals";
import type { OcclusionEditorTarget } from "./ImageOcclusionEditor";
import ResponsiveOcclusionEditor from "./ResponsiveOcclusionEditor";
import { ModalHotkeysContext } from "../../../commands/useAppHotkeys";
import { offsetClearOfSafeArea } from "../../../utils/safeArea";

// Inset on big screens, so the editor's close button isn't mistaken for the window's own.
const SCREEN_MARGIN = "var(--mantine-spacing-xl)";
const VERTICAL_SCREEN_MARGIN = offsetClearOfSafeArea(SCREEN_MARGIN);

/** Opens the mask editor (full screen on small screens); usable outside React (e.g. from a command). */
export function openImageOcclusionEditor(
	target: OcclusionEditorTarget,
	onSaved?: (occlusionId: string) => void,
) {
	const modalId = crypto.randomUUID();
	modals.open({
		modalId,
		centered: true,
		size: "100%",
		xOffset: SCREEN_MARGIN,
		yOffset: VERTICAL_SCREEN_MARGIN,
		withCloseButton: false,
		// Only Cancel or Save close it, so a stray key or click can't discard unsaved masks.
		closeOnEscape: false,
		closeOnClickOutside: false,
		padding: 0,
		children: (
			<ModalHotkeysContext value>
				{/* Takes the initial focus so the name input doesn't pop up the on-screen keyboard. */}
				<FocusTrap.InitialFocus />
				<ResponsiveOcclusionEditor
					modalId={modalId}
					verticalMargin={VERTICAL_SCREEN_MARGIN}
					target={target}
					onSaved={onSaved}
				/>
			</ModalHotkeysContext>
		),
	});
}
