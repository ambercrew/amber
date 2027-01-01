import { Box, CloseButton, Group, Pill } from "@mantine/core";
import useAppSelector from "../../../hooks/useAppSelector";
import useAppDispatch from "../../../hooks/useAppDispatch";
import {
	selectAiContextPictures,
	selectAiContextSnippets,
} from "../../../stores/aiContext/aiContextSelectors";
import {
	removeAiContextPicture,
	removeAiContextSnippet,
} from "../../../stores/aiContext/aiContextReducer";
import { previewText } from "../utils/contextSnippetPreview";
import { snippetAsText } from "../utils/snippetPictures";
import PictureThumbnail from "./PictureThumbnail";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";

const PICTURE_SIZE = "2.75rem";

/** The snippets and pictures the next message is sent with. */
function AiContextItems() {
	const snippets = useAppSelector(selectAiContextSnippets);
	const pictures = useAppSelector(selectAiContextPictures);
	const dispatch = useAppDispatch();

	if (snippets.length + pictures.length === 0) return null;

	return (
		<Group gap="xs" py="xs" wrap="wrap">
			{pictures.map(assetId => (
				<Box key={assetId} pos="relative">
					<PictureThumbnail assetId={assetId} size={PICTURE_SIZE} />
					<CloseButton
						size="xs"
						radius="xl"
						bg="var(--mantine-color-body)"
						bd="1px solid var(--mantine-color-default-border)"
						pos="absolute"
						top={-6}
						right={-6}
						aria-label="Remove picture"
						onClick={() =>
							dispatch(removeAiContextPicture(assetId))
						}
					/>
				</Box>
			))}
			{snippets.map(snippet => (
				<AppTooltip
					key={snippet.id}
					label={snippetAsText(snippet.text)}
					multiline>
					<Pill
						size="lg"
						withRemoveButton
						onRemove={() =>
							dispatch(removeAiContextSnippet(snippet.id))
						}
						removeButtonProps={{
							"aria-label": "Remove context",
						}}
						style={{
							background: "var(--mantine-primary-color-light)",
							color: "var(--mantine-primary-color-light-color)",
						}}>
						{previewText(snippet.text)}
					</Pill>
				</AppTooltip>
			))}
		</Group>
	);
}

export default AiContextItems;
