import { useCallback } from "react";
import { notifications } from "@mantine/notifications";
import { ImageMenuTarget } from "../../../components/Editor/plugins/ImagePlugin/imageMenuContext";
import { FloatingMenuBarItem } from "../../../components/FloatingMenuBar/FloatingMenuBar";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { attachAiPictureAction } from "../../../stores/aiContext/aiContextActions";
import { selectSettings } from "../../../stores/settings/settingsSelectors";
import { assetSrc } from "../../../utils/assetUrl";
import errorToString from "../../../utils/errorToString";
import { toImageAssetId } from "../../ImageOcclusion/utils/toImageAssetId";
import { ADD_AI_CONTEXT_BUTTON } from "../utils/highlightFloatingMenuButtons";

/** Image popover item adding the image to the AI chat. */
export function useAiPictureMenuItems() {
	const dispatch = useAppDispatch();
	const aiEnabled = useAppSelector(selectSettings)?.enableAi ?? false;

	return useCallback(
		({ src }: ImageMenuTarget): FloatingMenuBarItem[] => {
			if (!aiEnabled) return [];
			const attach = async () => {
				try {
					// Downloaded first when it's still on the web.
					const id = await toImageAssetId(src);
					await dispatch(attachAiPictureAction(assetSrc(id)));
				} catch (error) {
					// A popover item has no inline spot for the error.
					notifications.show({
						color: "red",
						message: errorToString(error),
					});
				}
			};
			return [
				{
					...ADD_AI_CONTEXT_BUTTON,
					// The popover has one row, and its shortcut is the text selection's.
					row: undefined,
					shortcut: undefined,
					showLabel: true,
					onClick: () => void attach(),
				},
			];
		},
		[aiEnabled, dispatch],
	);
}
