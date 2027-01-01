import {
	ArrowBendDownRightIcon,
	ArrowClockwiseIcon,
	ArrowCounterClockwiseIcon,
	ArrowLeftIcon,
	ArrowLineUpIcon,
	ArrowRightIcon,
	ArrowSquareInIcon,
	ArrowSquareOutIcon,
	ArrowUUpLeftIcon,
	ArrowDownIcon,
	ArrowUpIcon,
	ArrowsClockwiseIcon,
	ArrowsDownUpIcon,
	ArrowsHorizontalIcon,
	ArrowsInLineHorizontalIcon,
	ArrowsInLineVerticalIcon,
	ArrowsInSimpleIcon,
	ArrowsOutIcon,
	ArrowsOutLineHorizontalIcon,
	ArrowsOutLineVerticalIcon,
	BookOpenIcon,
	BookmarkSimpleIcon,
	FloppyDiskIcon,
	BooksIcon,
	BoundingBoxIcon,
	BracketsSquareIcon,
	BugIcon,
	CalendarBlankIcon,
	CalendarCheckIcon,
	CalendarDotsIcon,
	CalendarIcon,
	CardsIcon,
	CaretDownIcon,
	CaretLeftIcon,
	CaretRightIcon,
	CaretUpDownIcon,
	CaretUpIcon,
	ChatCircleTextIcon,
	CheckCircleIcon,
	CheckIcon,
	CheckSquareIcon,
	CircleHalfIcon,
	CircleIcon,
	ClockCounterClockwiseIcon,
	ClockUserIcon,
	CodeBlockIcon,
	ColumnsIcon,
	CommandIcon,
	CompassIcon,
	CopyIcon,
	CopySimpleIcon,
	CropIcon,
	CursorIcon,
	DatabaseIcon,
	DiscordLogoIcon,
	DotsThreeOutlineIcon,
	DotsThreeVerticalIcon,
	DownloadSimpleIcon,
	EnvelopeIcon,
	EraserIcon,
	ExclamationMarkIcon,
	FadersHorizontalIcon,
	FileDocIcon,
	FileHtmlIcon,
	FileIcon,
	FileMdIcon,
	FilePdfIcon,
	FileTextIcon,
	FlagIcon,
	FolderIcon,
	FolderOpenIcon,
	FunnelIcon,
	GearIcon,
	GitForkIcon,
	GithubLogoIcon,
	GlobeIcon,
	GoogleLogoIcon,
	GraduationCapIcon,
	HouseIcon,
	Icon,
	InfoIcon,
	KeyboardIcon,
	LightbulbIcon,
	LinkBreakIcon,
	LinkIcon,
	ListBulletsIcon,
	ListChecksIcon,
	ListMagnifyingGlassIcon,
	ListNumbersIcon,
	LockIcon,
	MagicWandIcon,
	MagnifyingGlassIcon,
	MagnifyingGlassMinusIcon,
	MagnifyingGlassPlusIcon,
	MinusIcon,
	MoonIcon,
	NotePencilIcon,
	OpenAiLogoIcon,
	PaletteIcon,
	PaperclipIcon,
	ParagraphIcon,
	PauseIcon,
	PencilLineIcon,
	PencilSimpleIcon,
	PlayIcon,
	PlusIcon,
	QuestionIcon,
	QueueIcon,
	QuotesIcon,
	RectangleIcon,
	ScissorsIcon,
	SelectionSlashIcon,
	ShieldCheckIcon,
	ShieldIcon,
	ShieldSlashIcon,
	SidebarSimpleIcon,
	SignInIcon,
	SignOutIcon,
	SlidersIcon,
	SparkleIcon,
	SplitVerticalIcon,
	SquareIcon,
	StackIcon,
	StackPlusIcon,
	StarIcon,
	StopIcon,
	TagIcon,
	TargetIcon,
	TextAaIcon,
	TextAlignLeftIcon,
	TextHOneIcon,
	TextHThreeIcon,
	TextHTwoIcon,
	TextTIcon,
	TimerIcon,
	TrashIcon,
	TreeStructureIcon,
	TreeViewIcon,
	TrendUpIcon,
	UploadSimpleIcon,
	UserCircleGearIcon,
	UserCircleIcon,
	UserIcon,
	UserPlusIcon,
	WarningCircleIcon,
	WarningIcon,
	XIcon,
} from "@phosphor-icons/react";
import { CardType } from "../types/elements/cardType";
import { ElementStatus } from "../types/study/elementStatus";

/** The app's icon vocabulary. A concept is named once here so it looks the
 * same in the sidebar, in page headings and anywhere else it appears. */
export const HomeIcon = HouseIcon;
export const BrowserIcon = ListMagnifyingGlassIcon;

export const FolderElementIcon = FolderIcon;
export const FolderOpenElementIcon = FolderOpenIcon;
export const LearningAssetElementIcon = FileTextIcon;
export const ExtractElementIcon = ScissorsIcon;
export const CardElementIcon = CardsIcon;
export const ImageOcclusionIcon = BoundingBoxIcon;

// Element properties, e.g. the fields a search can be filtered by.
export const NamePropertyIcon = TextAaIcon;
export const ContentPropertyIcon = TextAlignLeftIcon;
export const TagsPropertyIcon = TagIcon;
export const CreatedPropertyIcon = ClockCounterClockwiseIcon;
export const ModifiedPropertyIcon = PencilLineIcon;
export const ReviewedPropertyIcon = CalendarCheckIcon;
export const LastReviewedPropertyIcon = ClockUserIcon;
export const LapsesPropertyIcon = LinkBreakIcon;
export const ElementTypePropertyIcon = StackIcon;
export const DescendantOfPropertyIcon = TreeViewIcon;
export const StudyProfilePropertyIcon = FadersHorizontalIcon;
export const DuePropertyIcon = CalendarIcon;
export const PriorityPropertyIcon = TrendUpIcon;
export const StatusPropertyIcon = CircleHalfIcon;
export const BibliographicalSourcePropertyIcon = BookOpenIcon;

/** Each status an element can be set to, wherever it's offered as a choice. */
export const ELEMENT_STATUS_ICONS: Record<ElementStatus, Icon> = {
	active: PlayIcon,
	suspended: PauseIcon,
	finished: CheckSquareIcon,
};

// Read point and marks in a learning asset's reading view: a bookmark where you stopped, flags you plant.
export const ReadPointIcon = BookmarkSimpleIcon;
/** Recall checkpoints: the card after a section and its markers beside the text. */
export const RecallIcon = LightbulbIcon;
export const MarkIcon = FlagIcon;
/** Going to the read point or a mark; setting one uses its own icon. */
export const GoToIcon = ArrowRightIcon;
/** The header's quick settings, for the open page and the app. */
export const QuickSettingsIcon = DotsThreeOutlineIcon;

/** Anki desktop, wherever syncing with it is offered. */
export const AnkiIcon = StarIcon;

// Generic actions
export const AddIcon = PlusIcon;
export const RemoveIcon = MinusIcon;
export const IncreaseIcon = PlusIcon;
export const DecreaseIcon = MinusIcon;
export const EditIcon = PencilSimpleIcon;
export const DeleteIcon = TrashIcon;
export const CloseIcon = XIcon;
export const ConfirmIcon = CheckIcon;
export const SelectedIcon = CheckIcon;
export const CopiedIcon = CheckIcon;
/** A piece or snippet added a moment ago (Collect, AI context). */
export const AddedIcon = CheckIcon;
export const CopyTextIcon = CopyIcon;
export const DuplicateIcon = CopyIcon;
export const ResetIcon = ArrowCounterClockwiseIcon;
export const RestoreIcon = ArrowCounterClockwiseIcon;
export const RetryIcon = ArrowCounterClockwiseIcon;
export const SaveIcon = FloppyDiskIcon;
export const UndoIcon = ArrowCounterClockwiseIcon;
export const RedoIcon = ArrowClockwiseIcon;
export const ReloadIcon = ArrowClockwiseIcon;
export const MoreActionsIcon = DotsThreeVerticalIcon;
export const OpenIcon = ArrowSquareOutIcon;
export const MoveToFolderIcon = ArrowSquareInIcon;
export const ProceedIcon = ArrowRightIcon;
export const SearchIcon = MagnifyingGlassIcon;
export const MatchCaseIcon = TextAaIcon;
export const FilterIcon = FunnelIcon;
/** What can be done with every selected row. */
export const BulkActionsIcon = ListChecksIcon;
/** Which columns a table shows. */
export const ColumnsMenuIcon = ColumnsIcon;
export const UploadIcon = UploadSimpleIcon;
export const DownloadIcon = DownloadSimpleIcon;

// Disclosure, menus and lists
export const DropdownIcon = CaretDownIcon;
export const DrillInIcon = CaretRightIcon;
export const DisclosureIcon = CaretRightIcon;
export const CollapsedIcon = CaretRightIcon;
export const ExpandedIcon = CaretDownIcon;
export const ExpandIcon = CaretDownIcon;
export const CollapseIcon = CaretUpIcon;
export const ExpandAllIcon = ArrowsOutLineVerticalIcon;
export const CollapseAllIcon = ArrowsInLineVerticalIcon;
export const MoveUpIcon = CaretUpIcon;
export const MoveDownIcon = CaretDownIcon;
export const PreviousMatchIcon = CaretUpIcon;
export const NextMatchIcon = CaretDownIcon;
export const PreviousYearIcon = CaretLeftIcon;
export const NextYearIcon = CaretRightIcon;
export const SortableIcon = CaretUpDownIcon;
export const SortAscendingIcon = CaretUpIcon;
export const SortDescendingIcon = CaretDownIcon;
/** The sort's direction where a dropdown's caret is beside it. */
export const SortedAscendingIcon = ArrowUpIcon;
export const SortedDescendingIcon = ArrowDownIcon;

// Feedback
export const InformationIcon = InfoIcon;
export const CautionIcon = WarningIcon;
export const ErrorIcon = WarningCircleIcon;
export const SuccessIcon = CheckCircleIcon;

// Title bar
export const MinimizeWindowIcon = MinusIcon;
export const MaximizeWindowIcon = SquareIcon;
export const RestoreWindowIcon = CopySimpleIcon;
export const CloseWindowIcon = XIcon;

// App shell and navigation
export const BackIcon = ArrowLeftIcon;
export const ForwardIcon = ArrowRightIcon;
export const SidebarIcon = SidebarSimpleIcon;
export const NavigatorIcon = CompassIcon;
export const NewElementIcon = PlusIcon;
export const RevealInTreeIcon = TreeStructureIcon;
export const StudyQueueIcon = QueueIcon;
export const TrashBinIcon = TrashIcon;
export const TableOfContentsIcon = ListBulletsIcon;
export const CommandsIcon = CommandIcon;
export const SettingsIcon = GearIcon;
export const ShortcutsIcon = KeyboardIcon;
export const OnScreenKeyboardIcon = KeyboardIcon;
export const ThemeIcon = MoonIcon;
export const SyncIcon = ArrowsClockwiseIcon;
export const ImportIcon = UploadSimpleIcon;
export const DropFilesIcon = ArrowsInSimpleIcon;
export const ZoomIcon = MagnifyingGlassIcon;
export const ZoomInIcon = MagnifyingGlassPlusIcon;
export const ZoomOutIcon = MagnifyingGlassMinusIcon;
export const LineWidthIcon = TextAlignLeftIcon;
export const NarrowLinesIcon = ArrowsInLineHorizontalIcon;
export const MediumLinesIcon = ArrowsHorizontalIcon;
export const WideLinesIcon = ArrowsOutLineHorizontalIcon;

// Settings and account
export const AppearanceIcon = PaletteIcon;
export const DataIcon = DatabaseIcon;
export const ChooseFolderIcon = FolderOpenIcon;
export const BugReportIcon = BugIcon;
export const WebsiteIcon = GlobeIcon;
export const DiscordIcon = DiscordLogoIcon;
export const GithubIcon = GithubLogoIcon;
export const AccountIcon = UserCircleIcon;
export const ManageAccountIcon = UserCircleGearIcon;
export const ProfileIcon = UserIcon;
export const PasswordIcon = LockIcon;
export const DangerZoneIcon = WarningIcon;
export const EmailIcon = EnvelopeIcon;
export const GoogleIcon = GoogleLogoIcon;
export const ChatGptIcon = OpenAiLogoIcon;
export const LogInIcon = SignInIcon;
export const LogOutIcon = SignOutIcon;
export const SignUpIcon = UserPlusIcon;

// Study
export const StudyModeIcon = GraduationCapIcon;
export const EditModeIcon = PencilSimpleIcon;
export const ExitStudySessionIcon = StopIcon;
export const ReturnToSessionIcon = ArrowUUpLeftIcon;
export const StudySessionSettingsIcon = SlidersIcon;
export const StudyProfilesIcon = FadersHorizontalIcon;
export const StudyScopeIcon = TargetIcon;
export const SetAsDefaultIcon = StarIcon;
export const OptimizeIcon = MagicWandIcon;
export const SetPriorityIcon = ArrowsDownUpIcon;
export const SetDueDateIcon = CalendarBlankIcon;
export const SpreadDueDatesIcon = CalendarDotsIcon;
export const RescheduleIcon = CalendarIcon;
export const StudyTimeIcon = TimerIcon;
export const CardFrontIcon = QuestionIcon;
export const CardBackIcon = CheckCircleIcon;

// Reading and making elements from a selection
export const ClozeIcon = BracketsSquareIcon;
export const CollectIcon = StackPlusIcon;
export const CreateCollectedExtractIcon = CheckIcon;
export const RemoveHighlightIcon = EraserIcon;
export const ClearReadPointIcon = EraserIcon;
export const CaptureAreaIcon = CropIcon;
/** Splitting a learning asset into parts, and joining a part with the one above it. */
export const SplitIntoPartsIcon = SplitVerticalIcon;
export const MergeUpIcon = ArrowLineUpIcon;
export const SeparateIcon = ArrowCounterClockwiseIcon;
export const RecalledIcon = CheckIcon;
export const PartlyRecalledIcon = ExclamationMarkIcon;
export const MissedIcon = XIcon;

// Editor
export const ParagraphFormatIcon = ParagraphIcon;
export const Heading1FormatIcon = TextHOneIcon;
export const Heading2FormatIcon = TextHTwoIcon;
export const Heading3FormatIcon = TextHThreeIcon;
export const BulletListFormatIcon = ListBulletsIcon;
export const NumberedListFormatIcon = ListNumbersIcon;
export const QuoteFormatIcon = QuotesIcon;
export const HorizontalRuleIcon = MinusIcon;
export const CodeFormatIcon = CodeBlockIcon;
export const HyperlinkIcon = LinkIcon;
export const RemoveLinkIcon = LinkBreakIcon;
export const FollowLinkIcon = ArrowBendDownRightIcon;
export const ViewImageIcon = ArrowsOutIcon;

// Import formats
export const GenericFileIcon = FileIcon;
export const PdfFileIcon = FilePdfIcon;
export const EpubFileIcon = BookOpenIcon;
export const DocxFileIcon = FileDocIcon;
export const MarkdownFileIcon = FileMdIcon;
export const HtmlFileIcon = FileHtmlIcon;
export const TextFileIcon = FileTextIcon;
export const AnkiPackageFileIcon = CardsIcon;
export const PastedTextIcon = TextAlignLeftIcon;

// AI chat
export const SendMessageIcon = ArrowUpIcon;
export const StopGeneratingIcon = StopIcon;
export const LatestMessagesIcon = ArrowDownIcon;
export const SnippetIcon = QuotesIcon;
export const ApproveIcon = CheckIcon;
export const AskForChangesIcon = ChatCircleTextIcon;
export const ApprovalPendingIcon = ShieldIcon;
export const ApprovedIcon = ShieldCheckIcon;
export const RejectedIcon = ShieldSlashIcon;

// Image occlusion editor
export const SelectToolIcon = CursorIcon;
export const RectangleToolIcon = RectangleIcon;
export const EllipseToolIcon = CircleIcon;
export const TextToolIcon = TextTIcon;
export const GroupIcon = BoundingBoxIcon;
export const UngroupIcon = SelectionSlashIcon;

// AI
/** The AI itself: its panel, its settings and what's handed to it. */
export const AiIcon = SparkleIcon;
export const AskAiIcon = ChatCircleTextIcon;
export const AiCardsIcon = MagicWandIcon;
export const AiDocumentIcon = PaperclipIcon;
export const AiPromptLibraryIcon = BooksIcon;
export const NewAiPromptIcon = NotePencilIcon;
export const BranchAiChatIcon = GitForkIcon;

/** Beside a card's type in the card view. */
export const CARD_TYPE_ICONS: Record<CardType, Icon> = {
	basic: CardElementIcon,
	cloze: ClozeIcon,
	imageOcclusion: ImageOcclusionIcon,
};

/** What each AI tool call shows in the chat, keyed by the tool's name. */
export const AI_TOOL_ICONS: Record<string, Icon> = {
	search_documents: AiDocumentIcon,
	create_card: CardElementIcon,
	create_cloze_card: ClozeIcon,
	update_card: NotePencilIcon,
	update_cloze_card: NotePencilIcon,
	clear_leech: EraserIcon,
	finish_extract: ELEMENT_STATUS_ICONS.finished,
	search_open_element: SearchIcon,
	search_library: SearchIcon,
	read_element: BookOpenIcon,
};
