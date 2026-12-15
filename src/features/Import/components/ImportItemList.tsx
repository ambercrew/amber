import { ReactNode } from "react";
import {
	Anchor,
	Box,
	CloseButton,
	Group,
	Loader,
	Progress,
	SegmentedControl,
	Stack,
	Text,
} from "@mantine/core";
import {
	AddIcon,
	AnkiPackageFileIcon,
	DocxFileIcon,
	EpubFileIcon,
	ErrorIcon,
	GenericFileIcon,
	HtmlFileIcon,
	HyperlinkIcon,
	MarkdownFileIcon,
	PastedTextIcon,
	PdfFileIcon,
	SuccessIcon,
	TextFileIcon,
} from "../../../config/icons";
import type { Icon } from "@phosphor-icons/react";
import {
	describeItem,
	ImportItem,
	ImportItemStatus,
	isPdfItem,
} from "../utils/importItems";
import { SUPPORTED_FORMATS_ANY } from "../utils/fileFormats";
import { FileFormat } from "../utils/fileFormat";
import { pdfFormat } from "../pdf/format";
import { epubFormat } from "../epub/format";
import { docxFormat } from "../docx/format";
import { ankiFormat } from "../anki/format";
import { markdownFormat } from "../markdown/format";
import { htmlFormat } from "../html/format";
import { textFormat } from "../text/format";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { useIsSmallScreen } from "../../../hooks/useIsSmallScreen";

const BORDER = "1px solid var(--mantine-color-default-border)";
const ICON_SIZE = 18;

const FORMAT_ICONS = new Map<FileFormat, Icon>([
	[pdfFormat, PdfFileIcon],
	[epubFormat, EpubFileIcon],
	[docxFormat, DocxFileIcon],
	[ankiFormat, AnkiPackageFileIcon],
	[markdownFormat, MarkdownFileIcon],
	[htmlFormat, HtmlFileIcon],
	[textFormat, TextFileIcon],
]);

const PDF_MODES = [
	{ value: "extract", label: "Extract text" },
	{ value: "pdf", label: "Keep as PDF" },
];

/** The item's kind, or what became of it once the import has reached it. */
function itemIcon(
	item: ImportItem,
	status: ImportItemStatus | undefined,
): ReactNode {
	switch (status?.kind) {
		case "importing":
			return <Loader size={ICON_SIZE - 4} />;
		case "imported":
			return (
				<SuccessIcon
					size={ICON_SIZE}
					color="var(--mantine-color-green-filled)"
				/>
			);
		case "failed":
			return (
				<ErrorIcon
					size={ICON_SIZE}
					color="var(--mantine-color-red-filled)"
				/>
			);
		case "queued":
		case undefined:
			return kindIcon(item);
	}
}

function kindIcon(item: ImportItem): ReactNode {
	switch (item.kind) {
		case "file": {
			const FormatIcon =
				(item.format && FORMAT_ICONS.get(item.format)) ??
				GenericFileIcon;
			return <FormatIcon size={ICON_SIZE} />;
		}
		case "url":
		case "raw":
			return <HyperlinkIcon size={ICON_SIZE} />;
		case "content":
			return <PastedTextIcon size={ICON_SIZE} />;
	}
}

interface ImportItemListProps {
	items: ImportItem[];
	/** Each item's place in the import, shown on its row; an item not tried yet has none. */
	statuses: Readonly<Record<string, ImportItemStatus>>;
	onRemove: (key: string) => void;
	onExtractPdfChange: (key: string, extract: boolean) => void;
	onImportRawPage: (key: string) => void;
	onBrowse: () => void;
	/** The field for adding another link or pasted content; `null` hides the row while importing. */
	addInput: ReactNode | null;
}

/** The staged imports, one row each, ending in a row for adding more. */
function ImportItemList({
	items,
	statuses,
	onRemove,
	onExtractPdfChange,
	onImportRawPage,
	onBrowse,
	addInput,
}: ImportItemListProps) {
	// A small screen puts a PDF's mode under its name, which would otherwise be squeezed to a few letters.
	const isSmallScreen = useIsSmallScreen();
	return (
		<Box bd={BORDER} style={{ borderRadius: "var(--mantine-radius-sm)" }}>
			{items.map(item => {
				const { title, subtitle } = describeItem(item);
				const status = statuses[item.key];
				// Fixed once importing starts: an imported item is done, and the rest wait their turn.
				const locked = status !== undefined && status.kind !== "failed";
				const pdfMode = item.kind === "file" && isPdfItem(item) && (
					<SegmentedControl
						size="xs"
						data={PDF_MODES}
						value={item.extractPdf ? "extract" : "pdf"}
						disabled={locked}
						aria-label={`How to import ${item.file.name}`}
						onChange={mode =>
							onExtractPdfChange(item.key, mode === "extract")
						}
						style={{ flexShrink: 0, alignSelf: "flex-start" }}
						mt={isSmallScreen ? 4 : 0}
					/>
				);
				return (
					<Group
						key={item.key}
						wrap="nowrap"
						gap="sm"
						px="sm"
						py="xs"
						style={{ borderBottom: BORDER }}>
						<Box
							c="dimmed"
							style={{ flexShrink: 0, display: "flex" }}>
							{itemIcon(item, status)}
						</Box>
						<Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
							<Text size="sm" fw={500} truncate>
								{title}
							</Text>
							<ItemStatusLine
								status={status}
								subtitle={subtitle}
								onImportRawPage={() =>
									onImportRawPage(item.key)
								}
							/>
							{isSmallScreen && pdfMode}
						</Stack>
						{!isSmallScreen && pdfMode}
						{!locked && (
							<CloseButton
								size="sm"
								aria-label={`Remove ${title}`}
								onClick={() => onRemove(item.key)}
							/>
						)}
					</Group>
				);
			})}
			{addInput !== null && (
				<Group wrap="nowrap" gap="sm" px="sm" py={4}>
					<Box c="dimmed" style={{ flexShrink: 0, display: "flex" }}>
						<AddIcon size={ICON_SIZE} />
					</Box>
					<Box style={{ flex: 1, minWidth: 0 }}>{addInput}</Box>
					<Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
						<Text span size="xs" visibleFrom="xs">
							or drop more files —{" "}
						</Text>
						<AppTooltip label={`${SUPPORTED_FORMATS_ANY} files`}>
							<Anchor
								size="xs"
								component="button"
								type="button"
								onClick={onBrowse}>
								browse
							</Anchor>
						</AppTooltip>
					</Text>
				</Group>
			)}
		</Box>
	);
}

interface ItemStatusLineProps {
	status: ImportItemStatus | undefined;
	subtitle: string;
	onImportRawPage: () => void;
}

/** The line under an item's name: its kind until the import reaches it, then how it's going. */
function ItemStatusLine({
	status,
	subtitle,
	onImportRawPage,
}: ItemStatusLineProps) {
	switch (status?.kind) {
		case undefined:
			return (
				<Text size="xs" c="dimmed" truncate>
					{subtitle}
				</Text>
			);
		case "queued":
			return (
				<Text size="xs" c="dimmed">
					Waiting…
				</Text>
			);
		case "importing": {
			// A count with no total yet (a PDF before its pages are known) shows as busy too.
			const progress = status.progress?.total
				? status.progress
				: undefined;
			return (
				<Stack gap={4} mt={2}>
					<Text size="xs" c="dimmed">
						{progress
							? `Importing… ${progress.done}/${progress.total}`
							: "Importing…"}
					</Text>
					{/* Striped and full while there's no count to show, so it reads as busy, not stuck. */}
					<Progress
						size="sm"
						aria-label="Import progress"
						value={
							progress
								? (progress.done / progress.total) * 100
								: 100
						}
						striped={!progress}
						animated={!progress}
					/>
				</Stack>
			);
		}
		case "imported":
			return (
				<Text size="xs" c="green">
					Imported
				</Text>
			);
		case "failed":
			return (
				<Text size="xs" c="red">
					{status.error.message}
					{status.error.rawPage && (
						<>
							{" "}
							<Anchor
								size="xs"
								component="button"
								type="button"
								onClick={onImportRawPage}>
								Import raw page
							</Anchor>
						</>
					)}
				</Text>
			);
	}
}

export default ImportItemList;
