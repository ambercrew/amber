import { Group, Menu, Text } from "@mantine/core";
import { useClipboard } from "@mantine/hooks";
import {
	CopyTextIcon,
	DrillInIcon,
	EditIcon,
	FollowLinkIcon,
	HyperlinkIcon,
	OpenIcon,
	RemoveLinkIcon,
	RevealInTreeIcon,
} from "../../../../config/icons";
import { useLinkOpener } from "./linkOpenerContext";
import { type LinkTarget, removeLink } from "./linkTarget";
import { anchorOfLink } from "../AnchorPlugin/anchorState";
import { useLinkImport } from "./useLinkImport";

interface LinkMenuItemsProps {
	link: LinkTarget;
	onEdit: () => void;
}

/** The editor's right-click menu row for the link under the pointer, its actions in a submenu. */
export function LinkMenuItems({ link, onEdit }: LinkMenuItemsProps) {
	const { url } = link;
	const { openLink } = useLinkOpener();
	const inDocument = anchorOfLink(url) !== null;
	const openElementImport = useLinkImport();
	// A link within the document has nothing to import.
	const linkImport = inDocument ? null : openElementImport;
	const importAsChild = linkImport?.importAsChild;
	const clipboard = useClipboard();

	return (
		<Menu.Sub>
			<Menu.Sub.Target>
				<Menu.Sub.Item
					leftSection={<HyperlinkIcon size={16} />}
					// Replaces the submenu's chevron, so it draws its own.
					rightSection={
						<Group gap={4} wrap="nowrap">
							<Text size="xs" c="dimmed" truncate maw={160}>
								{hostname(url)}
							</Text>
							<DrillInIcon size={14} />
						</Group>
					}>
					Link
				</Menu.Sub.Item>
			</Menu.Sub.Target>
			<Menu.Sub.Dropdown>
				<Menu.Item
					leftSection={<OpenIcon size={16} />}
					onClick={() => openLink(url, link.editor)}>
					{inDocument ? "Go to target" : "Open link"}
				</Menu.Item>
				<Menu.Item
					leftSection={<CopyTextIcon size={16} />}
					onClick={() => clipboard.copy(url)}>
					Copy link
				</Menu.Item>
				{/* A read-only editor's changes aren't saved. */}
				{link.editor.isEditable() && (
					<>
						<Menu.Item
							leftSection={<EditIcon size={16} />}
							onClick={onEdit}>
							Edit link
						</Menu.Item>
						<Menu.Item
							leftSection={<RemoveLinkIcon size={16} />}
							onClick={() => removeLink(link)}>
							Remove link
						</Menu.Item>
					</>
				)}
				{/* Sets the actions that create elements apart from those on the link itself. */}
				{linkImport && <Menu.Divider />}
				{importAsChild && (
					<Menu.Item
						leftSection={<FollowLinkIcon size={16} />}
						onClick={() => importAsChild(url)}>
						Import as child
					</Menu.Item>
				)}
				{linkImport && (
					<Menu.Item
						leftSection={<RevealInTreeIcon size={16} />}
						onClick={() => linkImport.importAsSibling(url)}>
						Import as sibling
					</Menu.Item>
				)}
			</Menu.Sub.Dropdown>
		</Menu.Sub>
	);
}

/** The link's domain, so the row tells apart links that sit close together; empty if it isn't a URL. */
function hostname(url: string): string {
	return URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : "";
}
