import { Group, Menu, Text } from "@mantine/core";
import { useClipboard } from "@mantine/hooks";
import {
	ArrowBendDownRightIcon,
	ArrowSquareOutIcon,
	CaretRightIcon,
	CopyIcon,
	LinkBreakIcon,
	LinkIcon,
	PencilSimpleIcon,
	TreeStructureIcon,
} from "@phosphor-icons/react";
import { useLinkOpener } from "./linkOpenerContext";
import { type LinkTarget, removeLink } from "./linkTarget";
import { useLinkImport } from "./useLinkImport";

interface LinkMenuItemsProps {
	link: LinkTarget;
	onEdit: () => void;
}

/** The editor's right-click menu row for the link under the pointer, its actions in a submenu. */
export function LinkMenuItems({ link, onEdit }: LinkMenuItemsProps) {
	const { url } = link;
	const { openLink } = useLinkOpener();
	const linkImport = useLinkImport();
	const importAsChild = linkImport?.importAsChild;
	const clipboard = useClipboard();

	return (
		<Menu.Sub>
			<Menu.Sub.Target>
				<Menu.Sub.Item
					leftSection={<LinkIcon size={16} />}
					// Replaces the submenu's chevron, so it draws its own.
					rightSection={
						<Group gap={4} wrap="nowrap">
							<Text size="xs" c="dimmed" truncate maw={160}>
								{hostname(url)}
							</Text>
							<CaretRightIcon size={14} />
						</Group>
					}>
					Link
				</Menu.Sub.Item>
			</Menu.Sub.Target>
			<Menu.Sub.Dropdown>
				<Menu.Item
					leftSection={<ArrowSquareOutIcon size={16} />}
					onClick={() => openLink(url)}>
					Open link
				</Menu.Item>
				<Menu.Item
					leftSection={<CopyIcon size={16} />}
					onClick={() => clipboard.copy(url)}>
					Copy link
				</Menu.Item>
				<Menu.Item
					leftSection={<PencilSimpleIcon size={16} />}
					onClick={onEdit}>
					Edit link
				</Menu.Item>
				<Menu.Item
					leftSection={<LinkBreakIcon size={16} />}
					onClick={() => removeLink(link)}>
					Remove link
				</Menu.Item>
				{/* Sets the actions that create elements apart from those on the link itself. */}
				{linkImport && <Menu.Divider />}
				{importAsChild && (
					<Menu.Item
						leftSection={<ArrowBendDownRightIcon size={16} />}
						onClick={() => importAsChild(url)}>
						Import as child
					</Menu.Item>
				)}
				{linkImport && (
					<Menu.Item
						leftSection={<TreeStructureIcon size={16} />}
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
