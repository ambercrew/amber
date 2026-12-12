import {
	ClipboardEvent,
	KeyboardEvent,
	SyntheticEvent,
	useEffect,
	useEffectEvent,
	useRef,
	useState,
} from "react";
import { useNavigate } from "react-router";
import { addListener } from "@reduxjs/toolkit";
import { useStore } from "react-redux";
import { notifications } from "@mantine/notifications";
import { Button, Fieldset, Stack, Text } from "@mantine/core";
import { Dropzone } from "@mantine/dropzone";
import { ArrowsInSimpleIcon } from "@phosphor-icons/react";
import AppModal from "../../../components/AppModal/AppModal";
import AutosizeTextInput from "../../../components/AutosizeTextInput/AutosizeTextInput";
import ElementSelect from "../../../components/ElementSelect/ElementSelect";
import TagInput from "../../../components/TagInput/TagInput";
import useAppSelector from "../../../hooks/useAppSelector";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { selectIsImportModalOpened } from "../../../stores/app/appSelectors";
import { selectCurrentElement } from "../../../stores/elements/elementsSelectors";
import {
	closeImportModal,
	ImportLinkRequest,
	openImportModal,
} from "../../../stores/app/appReducer";
import { RootState } from "../../../stores/store";
import { countNoun } from "../../../utils/countNoun";
import { ElementId } from "../../../types/elements/elementId";
import { ElementNodeType } from "../../../types/elements/elementNodeType";
import { asUrl, classifyPaste } from "../utils/classify";
import {
	FILE_FORMATS_ACCEPT,
	SUPPORTED_FORMATS_ALL,
} from "../utils/fileFormats";
import { pdfFormat } from "../pdf/format";
import { PdfProgress } from "../pdf/extract";
import { ImportContext } from "../utils/importContext";
import { openImportedElement } from "../utils/openImportedElement";
import {
	addContent,
	addFiles,
	addUrl,
	ImportItem,
	ImportItemStatus,
	runImportItem,
} from "../utils/importItems";
import ImportPrioritySection from "./ImportPrioritySection";
import ImportItemList from "./ImportItemList";
import ImportFilePicker from "./ImportFilePicker";
import ImportField from "./ImportField";
import { useImportPriority } from "../hooks/useImportPriority";
import { useParentTags } from "../hooks/useParentTags";
import {
	applyTagEdits,
	NO_TAG_EDITS,
	TagEdits,
	tagEditsBetween,
} from "../utils/tagEdits";
import ModalActions from "../../../components/AppModal/ModalActions";
import ImportNotificationMessage from "./ImportNotificationMessage";

// Dropzone turns off pointer events on its contents, so the form turns them back on. It and the
// Dropzone fill the body, so a full-screen modal's buttons reach its bottom.
const FORM_STYLE = {
	pointerEvents: "all" as const,
	flex: 1,
	display: "flex",
	flexDirection: "column" as const,
};
const DROPZONE_STYLES = {
	root: {
		border: "none",
		flex: 1,
		display: "flex",
		flexDirection: "column" as const,
	},
	inner: { flex: 1, display: "flex", flexDirection: "column" as const },
};

const PARENT_TYPES: ElementNodeType[] = ["folder", "learningAsset", "extract"];

const PROGRESS_NOTIFICATION_ID = "import-progress";

/** The running import, for the notification standing in for the modal while it's closed. */
interface RunningImport {
	label: string;
	progress?: PdfProgress;
}

function defaultParent(current: ElementId | null): ElementId | null {
	return current && PARENT_TYPES.includes(current.type) ? current : null;
}

function itemsLabel(count: number): string {
	return count === 1 ? "1 item" : `${count} items`;
}

function progressText(label: string, progress?: PdfProgress): string {
	return progress ? `${label} ${progress.done}/${progress.total}` : label;
}

/** What a closed modal's notification says when some items still need the user. */
function importNeedsAttentionText(
	failed: number,
	total: number,
	awaitingPdfChoice: number,
): string {
	const parts: string[] = [];
	if (failed > 0)
		parts.push(
			`${countNoun(failed, "item")} of ${total} couldn't be imported.`,
		);
	if (awaitingPdfChoice === 1)
		parts.push("Choose how to import the downloaded PDF.");
	else if (awaitingPdfChoice > 1)
		parts.push(
			`Choose how to import ${awaitingPdfChoice} downloaded PDFs.`,
		);
	return parts.join(" ");
}

function ImportModal() {
	const opened = useAppSelector(selectIsImportModalOpened);
	const currentElement = useAppSelector(selectCurrentElement);
	const dispatch = useAppDispatch();
	const navigate = useNavigate();
	const store = useStore<RootState>();

	const [value, setValue] = useState("");
	const [items, setItems] = useState<ImportItem[]>([]);
	// The user's edits to the parent's tags, kept when the parent changes.
	const [tagEdits, setTagEdits] = useState<TagEdits>(NO_TAG_EDITS);
	// `undefined` until the user picks, so it follows the open element.
	const [pickedParent, setPickedParent] = useState<ElementId | null>();
	const [statuses, setStatuses] = useState<
		Readonly<Record<string, ImportItemStatus>>
	>({});
	const [running, setRunning] = useState<RunningImport | null>(null);
	const [inputError, setInputError] = useState<string | null>(null);
	const parent =
		pickedParent === undefined
			? defaultParent(currentElement?.data.meta.elementId ?? null)
			: pickedParent;
	const priority = useImportPriority(opened, parent);
	const parentTags = useParentTags(opened ? parent : null);
	// `null` while the parent's tags load, so an import then lets the backend copy them.
	const tags = parentTags.tags && applyTagEdits(parentTags.tags, tagEdits);
	const openRef = useRef<() => void>(null);
	const cancelledRef = useRef(false);

	function reset() {
		setValue("");
		setItems([]);
		setTagEdits(NO_TAG_EDITS);
		setPickedParent(undefined);
		setStatuses({});
		setRunning(null);
		setInputError(null);
		priority.reset();
	}

	// Read when the import ends, as the user may have closed or reopened the modal since it started.
	function isModalClosed() {
		return !selectIsImportModalOpened(store.getState());
	}

	function handleClose() {
		// Closing mid-import only hides the modal: the import goes on and reports in a notification.
		if (!running) {
			cancelledRef.current = true;
			reset();
		}
		dispatch(closeImportModal());
	}

	const showModal = () => dispatch(openImportModal());

	// A link sent from elsewhere (e.g. one clicked in an imported page) is staged under its parent.
	const stageRequestedLink = useEffectEvent(
		({ url, parent }: ImportLinkRequest) => {
			// Ignored while importing: the items are locked until the import ends.
			if (running) return;
			updateItems(staged => addUrl(staged, url, importedKeys()));
			setPickedParent(parent);
		},
	);

	useEffect(
		() =>
			dispatch(
				addListener({
					actionCreator: openImportModal,
					effect: ({ payload }) => {
						if (payload) stageRequestedLink(payload);
					},
				}),
			),
		[dispatch],
	);

	/** Changes the staged items, dropping the status of any removed or replaced, so a re-added one starts fresh. */
	function updateItems(update: (items: ImportItem[]) => ImportItem[]) {
		const next = update(items);
		setItems(next);
		setInputError(null);
		const kept = new Set(next);
		setStatuses(current =>
			Object.fromEntries(
				items
					.filter(item => kept.has(item) && item.key in current)
					.map(item => [item.key, current[item.key]]),
			),
		);
	}

	/** Imported items, which a newly staged item with the same key replaces, to import it again. */
	function importedKeys(): ReadonlySet<string> {
		return new Set(
			items
				.filter(item => statuses[item.key]?.kind === "imported")
				.map(item => item.key),
		);
	}

	function setStatus(key: string, status: ImportItemStatus) {
		setStatuses(current => ({ ...current, [key]: status }));
	}

	/** Stages the typed link; resolves to the staged items, or `null` if the text isn't a link. */
	function stageTypedLink(): ImportItem[] | null {
		const trimmed = value.trim();
		if (!trimmed) return items;

		const url = asUrl(trimmed);
		if (url === null) {
			setInputError("Enter a link.");
			return null;
		}

		const staged = addUrl(items, url, importedKeys());
		updateItems(() => staged);
		setValue("");
		return staged;
	}

	/** Imports the given items in order, carrying on past failures; the imported stay listed as done. */
	async function importAll(toImport: ImportItem[]) {
		if (toImport.length === 0) return;
		cancelledRef.current = false;
		// Set before the first await, so the form locks at once and a second click can't start another run.
		setRunning({ label: "Importing…" });
		const importedBefore = items.filter(
			item => statuses[item.key]?.kind === "imported",
		).length;
		// Pinned, so opening an imported element doesn't move a retry's parent.
		setPickedParent(parent);
		setInputError(null);
		setStatuses(current => ({
			...current,
			...Object.fromEntries(
				toImport.map(item => [item.key, { kind: "queued" } as const]),
			),
		}));

		const ctx: ImportContext = {
			dispatch,
			parent,
			priorityPosition: await priority.resolvePosition(),
			tags: tags ?? undefined,
		};
		// Each element takes the next position, keeping the batch in order.
		let placed = 0;
		let failed = 0;
		let awaitingPdfChoice = 0;
		let succeeded = 0;
		let lastCreated: ElementId | null = null;

		for (const [index, item] of toImport.entries()) {
			const label =
				toImport.length > 1
					? `Importing ${index + 1} of ${toImport.length}…`
					: "Importing…";
			setRunning({ label });
			setStatus(item.key, { kind: "importing" });

			const result = await runImportItem(
				item,
				{ ...ctx, priorityPosition: ctx.priorityPosition + placed },
				progress => {
					if (cancelledRef.current) return;
					setRunning({ label, progress });
					setStatus(item.key, { kind: "importing", progress });
				},
			);
			if (cancelledRef.current) return;

			if (result.ok) {
				setStatus(item.key, { kind: "imported" });
				succeeded++;
				if (result.created) {
					lastCreated = result.created;
					placed++;
				}
			} else if (result.error.pdf) {
				const pdf = result.error.pdf;
				setItems(current =>
					current.map(staged =>
						staged.key === item.key
							? {
									kind: "file",
									key: item.key,
									...pdf,
									format: pdfFormat,
									extractPdf: true,
								}
							: staged,
					),
				);
				setStatuses(current =>
					Object.fromEntries(
						Object.entries(current).filter(
							([key]) => key !== item.key,
						),
					),
				);
				awaitingPdfChoice++;
			} else {
				setStatus(item.key, { kind: "failed", error: result.error });
				failed++;
			}
		}
		setRunning(null);

		if (failed > 0 || awaitingPdfChoice > 0) {
			// The failed items stay for a retry, which goes after the ones placed here.
			if (placed > 0) priority.advance(ctx.priorityPosition, placed);
			if (isModalClosed()) {
				notifications.show({
					color: failed > 0 ? "red" : undefined,
					autoClose: false,
					message: (
						<ImportNotificationMessage
							text={importNeedsAttentionText(
								failed,
								toImport.length,
								awaitingPdfChoice,
							)}
							actionLabel="Show"
							onAction={showModal}
						/>
					),
				});
			} else if (lastCreated)
				await openImportedElement(dispatch, navigate, lastCreated);
			return;
		}

		// A user who moved on isn't taken away from what they're doing; the notification offers the element.
		if (isModalClosed()) {
			// Counts earlier attempts' imports too, as a retry finishes the whole batch.
			const text = `Imported ${countNoun(importedBefore + succeeded, "item")}.`;
			const opened = lastCreated;
			notifications.show({
				message: opened ? (
					<ImportNotificationMessage
						text={text}
						actionLabel="Open"
						onAction={() =>
							void openImportedElement(dispatch, navigate, opened)
						}
					/>
				) : (
					text
				),
			});
		} else if (lastCreated)
			await openImportedElement(dispatch, navigate, lastCreated);
		reset();
		dispatch(closeImportModal());
	}

	/** What an import would take: everything staged that hasn't been imported yet. */
	function notImported(staged: ImportItem[]): ImportItem[] {
		return staged.filter(item => statuses[item.key]?.kind !== "imported");
	}

	function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
		e.preventDefault();
		const staged = stageTypedLink();
		if (staged) void importAll(notImported(staged));
	}

	function handleImportRawPage(key: string) {
		const status = statuses[key];
		if (status?.kind !== "failed" || !status.error.rawPage) return;
		const { rawHtml, sourceUrl } = status.error.rawPage;
		const staged = items.map(item =>
			item.key === key
				? ({ kind: "raw", key, rawHtml, sourceUrl } as const)
				: item,
		);
		setItems(staged);
		void importAll(notImported(staged));
	}

	function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
		if (e.key !== "Enter") return;
		// Enter stages a typed link, and imports once there's nothing left to stage.
		if (value.trim()) stageTypedLink();
		else e.currentTarget.form?.requestSubmit();
	}

	function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
		const input = classifyPaste(e.clipboardData);
		switch (input.kind) {
			case "ambiguous":
				return;
			case "file":
				// Staged here, so the Dropzone around the form doesn't stage them again.
				e.preventDefault();
				e.stopPropagation();
				updateItems(staged =>
					addFiles(staged, input.files, importedKeys()),
				);
				return;
			case "url":
				e.preventDefault();
				updateItems(staged =>
					addUrl(staged, input.url, importedKeys()),
				);
				return;
			case "content":
				e.preventDefault();
				updateItems(staged =>
					addContent(staged, input.html, input.text),
				);
		}
	}

	const isImporting = running !== null;
	const backgroundProgress =
		!opened && running
			? progressText(running.label, running.progress)
			: null;
	const isImportingInBackground = backgroundProgress !== null;

	// While the modal is closed, a notification stands in for its progress view.
	useEffect(() => {
		if (!isImportingInBackground) return;
		notifications.show({
			id: PROGRESS_NOTIFICATION_ID,
			loading: true,
			autoClose: false,
			withCloseButton: false,
			message: "",
		});
		return () => {
			notifications.hide(PROGRESS_NOTIFICATION_ID);
		};
	}, [isImportingInBackground]);

	useEffect(() => {
		if (backgroundProgress === null) return;
		notifications.update({
			id: PROGRESS_NOTIFICATION_ID,
			message: (
				<ImportNotificationMessage
					text={backgroundProgress}
					actionLabel="Show"
					onAction={() => dispatch(openImportModal())}
				/>
			),
		});
	}, [backgroundProgress, dispatch]);
	const count = notImported(items).length + (value.trim() ? 1 : 0);
	const tagCount = tags?.length ?? 0;

	const input = (
		<AutosizeTextInput
			placeholder={
				items.length > 0
					? "Paste another link or content"
					: "Paste a link or content"
			}
			aria-label="Link or content"
			variant={items.length > 0 ? "unstyled" : "default"}
			data-autofocus
			value={value}
			error={inputError}
			onKeyDown={handleKeyDown}
			onPaste={handlePaste}
			onChange={e => {
				setValue(e.currentTarget.value);
				if (inputError) setInputError(null);
			}}
		/>
	);

	return (
		<AppModal
			opened={opened}
			onClose={handleClose}
			title="Import"
			size="lg"
			fullScreenOnSmallScreen>
			<Dropzone
				accept={FILE_FORMATS_ACCEPT}
				activateOnClick={false}
				disabled={isImporting}
				openRef={openRef}
				onDrop={files =>
					updateItems(staged =>
						addFiles(staged, files, importedKeys()),
					)
				}
				onReject={() =>
					setInputError(
						`Only ${SUPPORTED_FORMATS_ALL} files are supported.`,
					)
				}
				p={0}
				styles={DROPZONE_STYLES}>
				<form onSubmit={handleSubmit} style={FORM_STYLE}>
					<Stack gap="md" flex={1}>
						{/* Locked while importing, as the running import has already read them. */}
						<Fieldset
							variant="unstyled"
							disabled={isImporting}
							p={0}
							m={0}>
							<Stack gap="md">
								{items.length > 0 ? (
									<ImportItemList
										items={items}
										statuses={statuses}
										onRemove={key =>
											updateItems(staged =>
												staged.filter(
													item => item.key !== key,
												),
											)
										}
										onExtractPdfChange={(key, extractPdf) =>
											updateItems(staged =>
												staged.map(item =>
													item.key === key &&
													item.kind === "file"
														? {
																...item,
																extractPdf,
															}
														: item,
												),
											)
										}
										onImportRawPage={handleImportRawPage}
										onBrowse={() => openRef.current?.()}
										addInput={isImporting ? null : input}
									/>
								) : (
									<Stack gap="xs">
										{input}
										<ImportFilePicker
											onBrowse={() => openRef.current?.()}
										/>
									</Stack>
								)}
								{items.length > 0 && inputError && (
									<Text size="sm" c="red">
										{inputError}
									</Text>
								)}
								<ImportField label="Import into">
									<ElementSelect
										value={parent}
										onChange={setPickedParent}
										types={PARENT_TYPES}
										placeholder="Top level"
										clearable
									/>
								</ImportField>
								<ImportField
									label="Tags"
									description={
										count > 1 && tagCount > 0
											? `Applied to all ${itemsLabel(count)}`
											: undefined
									}>
									<TagInput
										placeholder={
											tagCount > 0 ? undefined : "Add tag"
										}
										aria-label="Tags"
										value={tags ?? []}
										disabled={tags === null}
										error={parentTags.errorMessage}
										onChange={value =>
											setTagEdits(
												tagEditsBetween(
													parentTags.tags ?? [],
													value,
												),
											)
										}
									/>
								</ImportField>
								<ImportPrioritySection
									total={priority.total}
									position={priority.position}
									count={count}
									onPositionChange={
										priority.handlePositionChange
									}
								/>
							</Stack>
						</Fieldset>
						{isImporting && (
							<Text size="xs" c="dimmed">
								You can close this and keep working; the import
								carries on.
							</Text>
						)}
						<ModalActions>
							{/* Closing mid-import only hides the modal, so it says so rather than Cancel. */}
							<Button variant="default" onClick={handleClose}>
								{isImporting ? "Hide" : "Cancel"}
							</Button>
							<Button
								type="submit"
								loading={isImporting}
								disabled={count === 0}>
								{count > 1
									? `Import ${itemsLabel(count)}`
									: "Import"}
							</Button>
						</ModalActions>
					</Stack>
				</form>

				<Dropzone.Accept>
					<Stack
						align="center"
						justify="center"
						gap="xs"
						pos="absolute"
						top={0}
						left={0}
						right={0}
						bottom={0}
						style={{
							border: "2px dashed var(--mantine-primary-color-filled)",
							borderRadius: "var(--mantine-radius-md)",
							// Opaque so the form underneath is fully covered
							// while dragging.
							backgroundColor:
								"light-dark(var(--mantine-primary-color-0), var(--mantine-primary-color-9))",
						}}>
						<ArrowsInSimpleIcon
							size={28}
							color="var(--mantine-primary-color-light-color)"
						/>
						<Text
							fw={600}
							c="var(--mantine-primary-color-light-color)">
							Drop to import
						</Text>
					</Stack>
				</Dropzone.Accept>
			</Dropzone>
		</AppModal>
	);
}

export default ImportModal;
