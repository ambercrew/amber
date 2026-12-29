import { createElement, ReactNode } from "react";
import { NavigateFunction } from "react-router";
import { notifications } from "@mantine/notifications";
import { AppDispatch, RootState } from "../stores/store";
import { setVirtualKeyboardSuppressedAction } from "../stores/app/appActions";
import {
	openAiPromptLibraryModal,
	openDueDateModal,
	openImportModal,
	openPriorityModal,
	openShortcutsModal,
	openSettingsModal,
	openSplitIntoPartsModal,
	openStudyProfileModal,
	openStudySessionSettingsModal,
} from "../stores/app/appReducer";
import { openSearch } from "../stores/search/searchReducer";
import {
	startStudySession,
	stopStudySessionAction,
} from "../stores/study/studyActions";
import {
	selectStudyReturnItem,
	selectStudyStatus,
} from "../stores/study/studySelectors";
import { saveSettings } from "../stores/settings/settingsActions";
import { buildUpdateSettingsRequest } from "../api/settings/dto/updateSettingsRequestDto";
import { selectSettings } from "../stores/settings/settingsSelectors";
import { isCurrentlyDark } from "./commandUtils";
import {
	selectCanZoomAppWide,
	selectCurrentElement,
	selectElementTreeError,
} from "../stores/elements/elementsSelectors";
import { sync } from "../stores/sync/syncActions";
import { startAnkiSync } from "../stores/ankiSync/ankiSyncActions";
import { selectIsAnkiSyncBusy } from "../stores/ankiSync/ankiSyncSelectors";
import { selectIsSyncing } from "../stores/sync/syncSelectors";
import {
	selectIsSignedIn,
	selectUserInformation,
} from "../stores/user/userSelectors";
import { runReadingCommand } from "./readingCommands";
import { selectCollectedPieces } from "../stores/collectedPieces/collectedPiecesSelectors";
import { MarkSlot } from "../types/elements/learningAssetMark";
import { isMobile } from "../utils/tauriUtils";
import { isCoarsePointer } from "../utils/pointer";
import { selectIsVirtualKeyboardSuppressed } from "../stores/app/appSelectors";
import { ZOOM_STEP, clampZoom } from "../utils/zoom";
import {
	CREATE_CARD_SHORTCUT,
	CREATE_COLLECTED_EXTRACT_SHORTCUT,
	FIND_IN_PAGE_SHORTCUT,
	FOCUS_AI_CHAT_SHORTCUT,
	FOCUS_TREE_SHORTCUT,
	FILTER_TREE_SHORTCUT,
	SEARCH_ALL_ELEMENTS_SHORTCUT,
	GO_BACK_SHORTCUT,
	GO_FORWARD_SHORTCUT,
	GO_HOME_SHORTCUT,
	GO_TO_BROWSER_SHORTCUT,
	IMPORT_SHORTCUT,
	OPEN_DUE_DATE_SHORTCUT,
	OPEN_PRIORITY_SHORTCUT,
	OPEN_SETTINGS_SHORTCUT,
	OPEN_STUDY_SESSION_SETTINGS_SHORTCUT,
	GO_TO_MARK_1_SHORTCUT,
	GO_TO_MARK_2_SHORTCUT,
	GO_TO_MARK_3_SHORTCUT,
	GO_TO_READ_POINT_SHORTCUT,
	RESET_ZOOM_SHORTCUT,
	SET_MARK_1_SHORTCUT,
	SET_MARK_2_SHORTCUT,
	SET_MARK_3_SHORTCUT,
	SET_READ_POINT_SHORTCUT,
	SHOW_SHORTCUTS_SHORTCUT,
	SYNC_SHORTCUT,
	TOGGLE_LEFT_SIDEBAR_SHORTCUT,
	TOGGLE_RIGHT_SIDEBAR_SHORTCUT,
	RETURN_TO_STUDY_SESSION_SHORTCUT,
	TOGGLE_STUDY_SESSION_SHORTCUT,
	ZOOM_IN_ALT_SHORTCUT,
	ZOOM_IN_SHORTCUT,
	ZOOM_OUT_SHORTCUT,
	CAPTURE_AREA_SHORTCUT,
} from "../config/shortcuts";
import { TOGGLE_LEFT_SIDEBAR_REQUESTED } from "../types/events/toggleLeftSidebarRequestedEvent";
import { requestFocus } from "../hooks/useFocusRequest";
import { TOGGLE_RIGHT_SIDEBAR_REQUESTED } from "../types/events/toggleRightSidebarRequestedEvent";
import { createCardAction } from "../stores/elements/elementsActions";
import { hasDue } from "../utils/elementDue";
import { newCardDto } from "../features/Sidebar/utils/newCardDto";
import { paths } from "../paths";
import { REVIEW_NAVIGATION_STATE } from "../types/study/reviewNavigationState";
import {
	AiPromptLibraryIcon,
	AnkiIcon,
	AskAiIcon,
	BackIcon,
	BrowserIcon,
	CaptureAreaIcon,
	CardElementIcon,
	ClearReadPointIcon,
	CreateCollectedExtractIcon,
	DeleteIcon,
	ExitStudySessionIcon,
	FilterIcon,
	ForwardIcon,
	GoToIcon,
	HomeIcon,
	ImportIcon,
	MarkIcon,
	NewAiPromptIcon,
	OnScreenKeyboardIcon,
	StudyQueueIcon,
	ReadPointIcon,
	ResetIcon,
	ReturnToSessionIcon,
	RevealInTreeIcon,
	SearchIcon,
	SetDueDateIcon,
	SetPriorityIcon,
	SettingsIcon,
	ShortcutsIcon,
	SidebarIcon,
	SplitIntoPartsIcon,
	StudyModeIcon,
	StudyProfilesIcon,
	StudySessionSettingsIcon,
	SyncIcon,
	ThemeIcon,
	TrashBinIcon,
	ZoomInIcon,
	ZoomOutIcon,
} from "../config/icons";
import {
	LeftSidebarTab,
	SHOW_LEFT_SIDEBAR_TAB_REQUESTED,
} from "../types/events/showLeftSidebarTabRequestedEvent";

export const commandIds = [
	"enter-study-mode",
	"enter-edit-mode",
	"return-to-study-session",
	"open-study-session-settings",
	"manage-study-profiles",
	"import",
	"create-card",
	"change-card-type",
	"split-into-parts",
	"open-priority",
	"open-due-date",
	"set-read-point",
	"go-to-read-point",
	"clear-read-point",
	"set-mark-1",
	"set-mark-2",
	"set-mark-3",
	"go-to-mark-1",
	"go-to-mark-2",
	"go-to-mark-3",
	"capture-area",
	"create-collected-extract",
	"discard-collected-pieces",
	"go-home",
	"go-to-browser",
	"go-back",
	"go-forward",
	"focus-tree",
	"filter-tree",
	"search-all-elements",
	"show-study-queue",
	"show-trash",
	"focus-ai-chat",
	"open-ai-prompt-library",
	"new-ai-prompt",
	"find-in-page",
	"zoom-in",
	"zoom-out",
	"reset-zoom",
	"sync",
	"sync-with-anki",
	"open-settings",
	"show-shortcuts",
	"toggle-theme",
	"toggle-left-sidebar",
	"toggle-right-sidebar",
	"disable-virtual-keyboard",
	"enable-virtual-keyboard",
] as const;
export type CommandId = (typeof commandIds)[number];

export const commandGroups = [
	"Study",
	"Elements",
	"Editor",
	"Navigation",
	"AI",
	"Find in page",
	"Zoom",
	"App",
] as const;
export type CommandGroup = (typeof commandGroups)[number];

export interface Command {
	id: CommandId;
	group: CommandGroup;
	label: string | ((state: RootState) => string);
	shortcut?: string; // useHotkeys format: 'mod+L', 'mod+shift+P', 'alt+ArrowUp'
	/** Further keys that also run the command but aren't displayed, e.g. `mod+=` beside `mod+[plus]`. */
	extraShortcuts?: string[];
	/** Describes the shortcut in the help when one key runs several commands; the others are left out. */
	shortcutLabel?: string;
	/** Hidden from the palette until a search is typed. */
	searchOnly?: boolean;
	/** Keep the shortcuts from firing while typing in a text field or the editor. */
	outsideTextFields?: boolean;
	icon?: ReactNode;
	enabled?: (state: RootState) => boolean;
	execute: (
		dispatch: AppDispatch,
		getState: () => RootState,
		navigate: NavigateFunction,
	) => void;
}

export const commandsById: Record<CommandId, Command> = {
	"enter-study-mode": {
		id: "enter-study-mode",
		group: "Study",
		label: "Start study session",
		shortcutLabel: "Start or end a study session",
		shortcut: TOGGLE_STUDY_SESSION_SHORTCUT,
		icon: createElement(StudyModeIcon),
		searchOnly: true,
		enabled: state => selectStudyStatus(state) !== "studying",
		execute: (dispatch, _getState, navigate) => {
			void dispatch(startStudySession(navigate)).then(started => {
				if (!started) notifications.show({ message: "Nothing due" });
			});
		},
	},
	"enter-edit-mode": {
		id: "enter-edit-mode",
		group: "Study",
		label: "End study session",
		shortcut: TOGGLE_STUDY_SESSION_SHORTCUT,
		icon: createElement(ExitStudySessionIcon),
		enabled: state => selectStudyStatus(state) === "studying",
		execute: dispatch => dispatch(stopStudySessionAction()),
	},
	"return-to-study-session": {
		id: "return-to-study-session",
		group: "Study",
		label: "Return to study session",
		shortcut: RETURN_TO_STUDY_SESSION_SHORTCUT,
		icon: createElement(ReturnToSessionIcon),
		enabled: state => selectStudyReturnItem(state) !== null,
		execute: (_dispatch, getState, navigate) => {
			const item = selectStudyReturnItem(getState());
			if (!item) return;
			const { type, id } = item.elementId;
			void navigate(paths.element(type, id), {
				state: REVIEW_NAVIGATION_STATE,
			});
		},
	},
	"open-study-session-settings": {
		id: "open-study-session-settings",
		group: "Study",
		label: "Study session settings",
		shortcut: OPEN_STUDY_SESSION_SETTINGS_SHORTCUT,
		icon: createElement(StudySessionSettingsIcon),
		execute: dispatch => dispatch(openStudySessionSettingsModal()),
	},
	"manage-study-profiles": {
		id: "manage-study-profiles",
		group: "Study",
		label: "Manage study profiles",
		icon: createElement(StudyProfilesIcon),
		execute: dispatch => dispatch(openStudyProfileModal()),
	},
	import: {
		id: "import",
		group: "Elements",
		label: "Import file or web page…",
		shortcut: IMPORT_SHORTCUT,
		icon: createElement(ImportIcon),
		execute: dispatch => dispatch(openImportModal()),
	},
	"create-card": {
		id: "create-card",
		group: "Elements",
		label: "New card under current element",
		searchOnly: true,
		shortcut: CREATE_CARD_SHORTCUT,
		icon: createElement(CardElementIcon),
		enabled: state => {
			const type = selectCurrentElement(state)?.type;
			return !!type && type !== "card";
		},
		execute: (dispatch, getState, navigate) => {
			const parent =
				selectCurrentElement(getState())?.data.meta.elementId;
			if (!parent || parent.type === "card") return;
			const id = crypto.randomUUID();
			void dispatch(createCardAction(newCardDto(parent, id))).then(
				created => {
					if (created) void navigate(paths.element("card", id));
					// The tree may be hidden, so its error alert can't be relied on.
					else
						notifications.show({
							color: "red",
							title: "Couldn't create the card",
							message: selectElementTreeError(getState()),
						});
				},
			);
		},
	},
	"change-card-type": {
		id: "change-card-type",
		group: "Elements",
		label: "Change card type",
		icon: createElement(CardElementIcon),
		enabled: state => selectCurrentElement(state)?.type === "card",
		execute: dispatch => dispatch(requestFocus("cardType")),
	},
	"split-into-parts": {
		id: "split-into-parts",
		group: "Elements",
		label: "Split into parts…",
		searchOnly: true,
		icon: createElement(SplitIntoPartsIcon),
		// A PDF kept as one has no stored text to split.
		enabled: state => {
			const element = selectCurrentElement(state);
			return (
				element?.type === "learningAsset" &&
				element.data.type === "extracted"
			);
		},
		execute: dispatch => dispatch(openSplitIntoPartsModal()),
	},
	"open-priority": {
		id: "open-priority",
		group: "Elements",
		label: "Set priority",
		shortcut: OPEN_PRIORITY_SHORTCUT,
		icon: createElement(SetPriorityIcon),
		enabled: state => selectCurrentElement(state) !== null,
		execute: dispatch => dispatch(openPriorityModal()),
	},
	"open-due-date": {
		id: "open-due-date",
		group: "Elements",
		label: "Set due date",
		shortcut: OPEN_DUE_DATE_SHORTCUT,
		icon: createElement(SetDueDateIcon),
		enabled: state => {
			const type = selectCurrentElement(state)?.type;
			return !!type && hasDue(type);
		},
		execute: dispatch => dispatch(openDueDateModal()),
	},
	"set-read-point": {
		id: "set-read-point",
		group: "Elements",
		label: "Set read point",
		searchOnly: true,
		shortcut: SET_READ_POINT_SHORTCUT,
		icon: createElement(ReadPointIcon),
		enabled: state => selectCurrentElement(state)?.type === "learningAsset",
		execute: dispatch => {
			dispatch(runReadingCommand({ type: "set-read-point" }));
			notifications.show({ message: "Read point set" });
		},
	},
	"capture-area": {
		id: "capture-area",
		group: "Elements",
		label: "Capture area",
		searchOnly: true,
		shortcut: CAPTURE_AREA_SHORTCUT,
		icon: createElement(CaptureAreaIcon),
		enabled: state => {
			const element = selectCurrentElement(state);
			return (
				element?.type === "learningAsset" && element.data.type === "pdf"
			);
		},
		execute: dispatch =>
			dispatch(runReadingCommand({ type: "capture-area" })),
	},
	"create-collected-extract": {
		id: "create-collected-extract",
		group: "Elements",
		label: "Create extract from collected pieces",
		searchOnly: true,
		shortcut: CREATE_COLLECTED_EXTRACT_SHORTCUT,
		icon: createElement(CreateCollectedExtractIcon),
		enabled: state => selectCollectedPieces(state).length > 0,
		execute: dispatch =>
			dispatch(runReadingCommand({ type: "create-collected-extract" })),
	},
	"discard-collected-pieces": {
		id: "discard-collected-pieces",
		group: "Elements",
		label: "Discard collected pieces",
		searchOnly: true,
		icon: createElement(DeleteIcon),
		enabled: state => selectCollectedPieces(state).length > 0,
		execute: dispatch =>
			dispatch(runReadingCommand({ type: "discard-collected-pieces" })),
	},
	"go-to-read-point": {
		id: "go-to-read-point",
		group: "Elements",
		label: "Go to read point",
		searchOnly: true,
		shortcut: GO_TO_READ_POINT_SHORTCUT,
		icon: createElement(GoToIcon),
		enabled: state => selectCurrentElement(state)?.type === "learningAsset",
		execute: dispatch =>
			dispatch(runReadingCommand({ type: "go-to-read-point" })),
	},
	"clear-read-point": {
		id: "clear-read-point",
		group: "Elements",
		label: "Clear read point",
		searchOnly: true,
		icon: createElement(ClearReadPointIcon),
		enabled: state => selectCurrentElement(state)?.type === "learningAsset",
		execute: dispatch => {
			dispatch(runReadingCommand({ type: "clear-read-point" }));
			notifications.show({ message: "Read point cleared" });
		},
	},
	"set-mark-1": setMarkCommand(1, SET_MARK_1_SHORTCUT),
	"set-mark-2": setMarkCommand(2, SET_MARK_2_SHORTCUT),
	"set-mark-3": setMarkCommand(3, SET_MARK_3_SHORTCUT),
	"go-to-mark-1": goToMarkCommand(1, GO_TO_MARK_1_SHORTCUT),
	"go-to-mark-2": goToMarkCommand(2, GO_TO_MARK_2_SHORTCUT),
	"go-to-mark-3": goToMarkCommand(3, GO_TO_MARK_3_SHORTCUT),
	"go-home": {
		id: "go-home",
		group: "Navigation",
		label: "Go to Home",
		searchOnly: true,
		shortcut: GO_HOME_SHORTCUT,
		icon: createElement(HomeIcon),
		execute: (_dispatch, _getState, navigate) =>
			void navigate(paths.root()),
	},
	"go-to-browser": {
		id: "go-to-browser",
		group: "Navigation",
		label: "Go to Browser",
		searchOnly: true,
		shortcut: GO_TO_BROWSER_SHORTCUT,
		icon: createElement(BrowserIcon),
		execute: (_dispatch, _getState, navigate) =>
			void navigate(paths.browser()),
	},
	"go-back": {
		id: "go-back",
		group: "Navigation",
		label: "Go back",
		searchOnly: true,
		shortcut: GO_BACK_SHORTCUT,
		outsideTextFields: true,
		icon: createElement(BackIcon),
		enabled: () => canGoBack(),
		execute: (_dispatch, _getState, navigate) => void navigate(-1),
	},
	"go-forward": {
		id: "go-forward",
		group: "Navigation",
		label: "Go forward",
		searchOnly: true,
		shortcut: GO_FORWARD_SHORTCUT,
		outsideTextFields: true,
		icon: createElement(ForwardIcon),
		execute: (_dispatch, _getState, navigate) => void navigate(1),
	},
	"focus-tree": {
		id: "focus-tree",
		group: "Navigation",
		label: "Reveal current element in the tree",
		searchOnly: true,
		shortcut: FOCUS_TREE_SHORTCUT,
		icon: createElement(RevealInTreeIcon),
		execute: dispatch => dispatch(requestFocus("tree")),
	},
	"filter-tree": {
		id: "filter-tree",
		group: "Navigation",
		label: "Filter elements in the tree",
		searchOnly: true,
		shortcut: FILTER_TREE_SHORTCUT,
		icon: createElement(FilterIcon),
		execute: dispatch => dispatch(requestFocus("treeFilter")),
	},
	"search-all-elements": {
		id: "search-all-elements",
		group: "Navigation",
		label: "Search in all elements",
		searchOnly: true,
		shortcut: SEARCH_ALL_ELEMENTS_SHORTCUT,
		icon: createElement(SearchIcon),
		execute: dispatch => dispatch(requestFocus("globalSearch")),
	},
	"show-study-queue": {
		id: "show-study-queue",
		group: "Navigation",
		label: "Show study queue",
		searchOnly: true,
		icon: createElement(StudyQueueIcon),
		execute: () => showLeftSidebarTab("priority-queue"),
	},
	"show-trash": {
		id: "show-trash",
		group: "Navigation",
		label: "Show trash",
		searchOnly: true,
		icon: createElement(TrashBinIcon),
		execute: () => showLeftSidebarTab("trash"),
	},
	"focus-ai-chat": {
		id: "focus-ai-chat",
		group: "AI",
		label: "Ask AI",
		shortcut: FOCUS_AI_CHAT_SHORTCUT,
		searchOnly: true,
		icon: createElement(AskAiIcon),
		enabled: state => selectSettings(state)?.enableAi ?? false,
		execute: dispatch => dispatch(requestFocus("aiChat")),
	},
	"open-ai-prompt-library": {
		id: "open-ai-prompt-library",
		group: "AI",
		label: "Open prompt library",
		searchOnly: true,
		icon: createElement(AiPromptLibraryIcon),
		enabled: state => selectSettings(state)?.enableAi ?? false,
		execute: dispatch => dispatch(openAiPromptLibraryModal()),
	},
	"new-ai-prompt": {
		id: "new-ai-prompt",
		group: "AI",
		label: "New AI prompt",
		searchOnly: true,
		icon: createElement(NewAiPromptIcon),
		enabled: state => selectSettings(state)?.enableAi ?? false,
		execute: dispatch =>
			dispatch(openAiPromptLibraryModal({ newPrompt: true })),
	},
	"find-in-page": {
		id: "find-in-page",
		group: "Find in page",
		label: "Find in page",
		shortcut: FIND_IN_PAGE_SHORTCUT,
		icon: createElement(SearchIcon),
		searchOnly: true,
		enabled: state => selectCurrentElement(state) !== null,
		execute: dispatch => dispatch(openSearch()),
	},
	"zoom-in": {
		id: "zoom-in",
		group: "Zoom",
		label: "Zoom in",
		searchOnly: true,
		shortcut: ZOOM_IN_SHORTCUT,
		extraShortcuts: [ZOOM_IN_ALT_SHORTCUT],
		icon: createElement(ZoomInIcon),
		enabled: state => !isMobile() && selectCanZoomAppWide(state),
		execute: (dispatch, getState) => {
			const current = selectSettings(getState())?.zoomPercentage ?? 100;
			void dispatch(
				saveSettings(
					buildUpdateSettingsRequest({
						zoomPercentage: clampZoom(current + ZOOM_STEP),
					}),
				),
			);
		},
	},
	"zoom-out": {
		id: "zoom-out",
		group: "Zoom",
		label: "Zoom out",
		searchOnly: true,
		shortcut: ZOOM_OUT_SHORTCUT,
		icon: createElement(ZoomOutIcon),
		enabled: state => !isMobile() && selectCanZoomAppWide(state),
		execute: (dispatch, getState) => {
			const current = selectSettings(getState())?.zoomPercentage ?? 100;
			void dispatch(
				saveSettings(
					buildUpdateSettingsRequest({
						zoomPercentage: clampZoom(current - ZOOM_STEP),
					}),
				),
			);
		},
	},
	"reset-zoom": {
		id: "reset-zoom",
		group: "Zoom",
		label: "Reset zoom",
		searchOnly: true,
		shortcut: RESET_ZOOM_SHORTCUT,
		icon: createElement(ResetIcon),
		enabled: state => !isMobile() && selectCanZoomAppWide(state),
		execute: dispatch => {
			void dispatch(
				saveSettings(
					buildUpdateSettingsRequest({ zoomPercentage: 100 }),
				),
			);
		},
	},
	sync: {
		id: "sync",
		group: "App",
		label: "Sync",
		shortcut: SYNC_SHORTCUT,
		icon: createElement(SyncIcon),
		enabled: state =>
			selectIsSignedIn(state) &&
			!!selectUserInformation(state)?.isEmailVerified &&
			!selectIsSyncing(state),
		execute: dispatch => void dispatch(sync()),
	},
	"sync-with-anki": {
		id: "sync-with-anki",
		group: "App",
		label: "Sync with Anki",
		searchOnly: true,
		icon: createElement(AnkiIcon),
		// AnkiConnect only runs inside Anki desktop.
		enabled: state => !isMobile() && !selectIsAnkiSyncBusy(state),
		execute: dispatch => void dispatch(startAnkiSync()),
	},
	"open-settings": {
		id: "open-settings",
		group: "App",
		label: "Open settings",
		shortcut: OPEN_SETTINGS_SHORTCUT,
		icon: createElement(SettingsIcon),
		execute: dispatch => dispatch(openSettingsModal()),
	},
	"show-shortcuts": {
		id: "show-shortcuts",
		group: "App",
		label: "Show keyboard shortcuts",
		shortcut: SHOW_SHORTCUTS_SHORTCUT,
		icon: createElement(ShortcutsIcon),
		enabled: () => !isCoarsePointer(),
		execute: dispatch => dispatch(openShortcutsModal()),
	},
	"toggle-theme": {
		id: "toggle-theme",
		group: "App",
		label: state =>
			isCurrentlyDark(state)
				? "Switch to light theme"
				: "Switch to dark theme",
		searchOnly: true,
		icon: createElement(ThemeIcon),
		execute: (dispatch, getState) => {
			const next = isCurrentlyDark(getState()) ? "Light" : "Dark";
			void dispatch(
				saveSettings(buildUpdateSettingsRequest({ theme: next })),
			);
		},
	},
	"toggle-left-sidebar": {
		id: "toggle-left-sidebar",
		group: "App",
		label: "Toggle left sidebar",
		searchOnly: true,
		shortcut: TOGGLE_LEFT_SIDEBAR_SHORTCUT,
		icon: createElement(SidebarIcon),
		execute: () =>
			window.dispatchEvent(new Event(TOGGLE_LEFT_SIDEBAR_REQUESTED)),
	},
	"toggle-right-sidebar": {
		id: "toggle-right-sidebar",
		group: "App",
		label: "Toggle right sidebar",
		searchOnly: true,
		shortcut: TOGGLE_RIGHT_SIDEBAR_SHORTCUT,
		icon: createElement(SidebarIcon, { mirrored: true }),
		execute: () =>
			window.dispatchEvent(new Event(TOGGLE_RIGHT_SIDEBAR_REQUESTED)),
	},
	"disable-virtual-keyboard": {
		id: "disable-virtual-keyboard",
		group: "App",
		label: "Disable on-screen keyboard",
		icon: createElement(OnScreenKeyboardIcon),
		enabled: state =>
			isCoarsePointer() && !selectIsVirtualKeyboardSuppressed(state),
		execute: dispatch => dispatch(setVirtualKeyboardSuppressedAction(true)),
	},
	"enable-virtual-keyboard": {
		id: "enable-virtual-keyboard",
		group: "App",
		label: "Enable on-screen keyboard",
		icon: createElement(OnScreenKeyboardIcon),
		// Not gated on the pointer type: suppression outlives a restart, so it must stay reachable once
		// the device stops reporting a coarse pointer (a tablet in a keyboard case).
		enabled: state => selectIsVirtualKeyboardSuppressed(state),
		execute: dispatch =>
			dispatch(setVirtualKeyboardSuppressedAction(false)),
	},
};

function setMarkCommand(slot: MarkSlot, shortcut: string): Command {
	return {
		id: `set-mark-${slot}`,
		group: "Elements",
		label: `Set mark ${slot}`,
		searchOnly: true,
		shortcut,
		icon: createElement(MarkIcon),
		enabled: state => selectCurrentElement(state)?.type === "learningAsset",
		execute: dispatch =>
			dispatch(runReadingCommand({ type: "set-mark", slot })),
	};
}

function goToMarkCommand(slot: MarkSlot, shortcut: string): Command {
	return {
		id: `go-to-mark-${slot}`,
		group: "Elements",
		label: `Go to mark ${slot}`,
		searchOnly: true,
		shortcut,
		icon: createElement(GoToIcon),
		enabled: state => selectCurrentElement(state)?.type === "learningAsset",
		execute: dispatch =>
			dispatch(runReadingCommand({ type: "go-to-mark", slot })),
	};
}

function showLeftSidebarTab(tab: LeftSidebarTab) {
	window.dispatchEvent(
		new CustomEvent(SHOW_LEFT_SIDEBAR_TAB_REQUESTED, { detail: tab }),
	);
}

// React Router numbers its history entries; the first one has nothing behind it.
function canGoBack() {
	const state = window.history.state as { idx?: number } | null;
	return (state?.idx ?? 0) > 0;
}

/** Declaration order, most used first within each group, for consumers that list commands. */
export const commands: Command[] = Object.values(commandsById);
