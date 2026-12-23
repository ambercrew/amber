import { SEARCH_RESULT_DEFAULTS } from "../../../../test-utils/searchResultDefaults";
import { notifications, Notifications } from "@mantine/notifications";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import BulkActionsBar from "../../../../../features/ElementsBrowser/components/BulkActions/BulkActionsBar";
import {
	changeElementPriorities,
	previewElementPriorities,
	setElementPriorities,
} from "../../../../../api/elements/api/elementsApi";
import { PRIORITY_CHANGED } from "../../../../../types/events/priorityChangedEvent";
import { setElementsStatus } from "../../../../../api/study/api/studyApi";
import { StudyProfileDto } from "../../../../../api/study/dto/studyProfileDto";
import { BibliographicalSourceResponseDto } from "../../../../../api/bibliographicalSources/dto/bibliographicalSourceDto";
import { SearchElementResultDto } from "../../../../../api/search/dto/searchElementResultDto";
import { ElementId } from "../../../../../types/elements/elementId";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";

vi.mock(import("../../../../../api/study/api/studyApi"));
vi.mock(import("../../../../../api/elements/api/elementsApi"));

const ELEMENT_ID: ElementId = { type: "learningAsset", id: "asset-1" };

const SELECTED_RESULT: SearchElementResultDto = {
	...ELEMENT_ID,
	name: "Asset one",
	priority: { position: 1, total: 1, percentile: 100 },
	due: null,
	tags: [],
	...SEARCH_RESULT_DEFAULTS,
};

const PROFILE: StudyProfileDto = {
	id: "profile-1",
	createdAt: "2026-01-01T00:00:00.000Z",
	modifiedAt: "2026-01-01T00:00:00.000Z",
	name: "Default profile",
	isDefault: true,
	desiredRetention: 0.9,
	fsrsParams: [],
	learningSteps: [],
	relearningSteps: [],
	learningAssetSchedule: {
		initialIntervalMultiplier: 1,
		initialIntervalDays: 1,
		minIntervalDays: 1,
	},
	extractSchedule: {
		initialIntervalMultiplier: 1,
		initialIntervalDays: 1,
		minIntervalDays: 1,
	},
	maximumIntervalDays: 36500,
	newCardsPerDay: 20,
	leechThreshold: 8,
	leechAction: "tagOnly",
	cardInitialIntervalDays: 1,
	buryNewSiblings: false,
	buryReviewSiblings: false,
	recallEnabled: true,
	recallHeadingLevel: 2,
	recallMinWords: 200,
	priorityInheritancePolicy: {
		placement: { type: "aboveParent" },
		ceilingPercentile: null,
	},
};

const SOURCE: BibliographicalSourceResponseDto = {
	id: "source-1",
	createdAt: "2026-01-01T00:00:00.000Z",
	modifiedAt: "2026-01-01T00:00:00.000Z",
	title: "Some book",
	authors: null,
	publicationDate: null,
	sourceType: "File",
	location: null,
	elementCount: 1,
};

interface RenderProps {
	selectedResults?: SearchElementResultDto[];
	resultCount?: number;
}

function render({
	selectedResults = [SELECTED_RESULT],
	resultCount = 3,
}: RenderProps = {}) {
	const onClearSelection = vi.fn();
	const onActionComplete = vi.fn();

	renderWithProviders(
		<>
			<Notifications />
			<BulkActionsBar
				selectedResults={selectedResults}
				resultCount={resultCount}
				searching={false}
				profiles={[PROFILE]}
				sources={[SOURCE]}
				onClearSelection={onClearSelection}
				onActionComplete={onActionComplete}
			/>
		</>,
	);

	return { onClearSelection, onActionComplete };
}

async function openActionsMenu(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Actions" }));
}

async function openSubmenu(name: string) {
	await userEvent.click(await screen.findByText(name));
}

describe("BulkActionsBar", () => {
	beforeEach(() => {
		vi.mocked(setElementsStatus).mockResolvedValue(1);
	});

	it("Should disable the Actions button when no elements are selected", () => {
		// Arrange, Act

		render({ selectedResults: [] });

		// Assert

		expect(screen.getByRole("button", { name: "Actions" })).toBeDisabled();
		expect(screen.getByText("3 results")).toBeInTheDocument();
	});

	it("Should enable the Actions button and show the selection count when elements are selected", () => {
		// Arrange, Act

		render();

		// Assert

		expect(
			screen.getByRole("button", { name: "Actions" }),
		).not.toBeDisabled();
		expect(screen.getByText("1 of 3 selected")).toBeInTheDocument();
	});

	it("Should use the singular label when there is one result and nothing is selected", () => {
		// Arrange, Act

		render({ selectedResults: [], resultCount: 1 });

		// Assert

		expect(screen.getByText("1 result")).toBeInTheDocument();
	});

	it("Should show the total with All when every result is selected", () => {
		// Arrange

		const selectedResults: SearchElementResultDto[] = [
			SELECTED_RESULT,
			{ ...SELECTED_RESULT, type: "extract", id: "extract-1" },
		];

		// Act

		render({ selectedResults, resultCount: 2 });

		// Assert

		expect(screen.getByText("All 2 selected")).toBeInTheDocument();
	});

	it("Should open the reset repetitions modal when Reset repetitions is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await openActionsMenu(user);
		await openSubmenu("Reschedule");
		await openSubmenu("Cards");
		fireEvent.click(await screen.findByText("Reset repetitions"));

		// Assert

		expect(
			await screen.findByRole("heading", {
				name: "Reset repetitions",
			}),
		).toBeInTheDocument();
	});

	it("Should open the set due date modal when Set due date is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await openActionsMenu(user);
		await openSubmenu("Reschedule");
		fireEvent.click(await screen.findByText("Set due date"));

		// Assert

		expect(
			await screen.findByRole("heading", { name: "Set due date" }),
		).toBeInTheDocument();
	});

	it("Should open the set study profile modal when Set study profile is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await openActionsMenu(user);
		await openSubmenu("Reschedule");
		fireEvent.click(await screen.findByText("Set study profile"));

		// Assert

		expect(
			await screen.findByRole("heading", { name: "Set study profile" }),
		).toBeInTheDocument();
	});

	it("Should open the add tag modal when Add tag is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await openActionsMenu(user);
		await openSubmenu("Tags");
		fireEvent.click(await screen.findByText("Add tag"));

		// Assert

		expect(
			await screen.findByRole("heading", { name: "Add tag" }),
		).toBeInTheDocument();
	});

	it("Should open the remove tag modal when Remove tag is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await openActionsMenu(user);
		await openSubmenu("Tags");
		fireEvent.click(await screen.findByText("Remove tag"));

		// Assert

		expect(
			await screen.findByRole("heading", { name: "Remove tag" }),
		).toBeInTheDocument();
	});

	it("Should open the set source modal when Set source is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await openActionsMenu(user);
		await user.click(await screen.findByText("Set source"));

		// Assert

		expect(
			await screen.findByRole("heading", { name: "Set source" }),
		).toBeInTheDocument();
	});

	it("Should open the delete elements modal when Delete elements is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await openActionsMenu(user);
		await user.click(await screen.findByText("Delete elements"));

		// Assert

		expect(
			await screen.findByRole("heading", { name: "Delete elements" }),
		).toBeInTheDocument();
	});

	it("Should say how many elements were skipped when Finished doesn't apply to all of them", async () => {
		// Arrange

		const cardId: ElementId = { type: "card", id: "card-1" };
		const show = vi.spyOn(notifications, "show");
		const user = userEvent.setup();
		render({
			selectedResults: [
				SELECTED_RESULT,
				{ ...SELECTED_RESULT, ...cardId },
			],
		});

		// Act

		await openActionsMenu(user);
		await openSubmenu("Reschedule");
		await openSubmenu("Set status");
		fireEvent.click(await screen.findByText("Finished"));

		// Assert

		await waitFor(() =>
			expect(show).toHaveBeenCalledWith({
				message:
					"Status set to finished for 1 of 2; 1 skipped (only learning assets and extracts can be finished)",
			}),
		);
	});

	it.each([
		["Active", "active"],
		["Suspended", "suspended"],
		["Finished", "finished"],
	])(
		"Should set the status and clear the selection when %s is clicked",
		async (label, status) => {
			// Arrange

			const user = userEvent.setup();
			const { onClearSelection, onActionComplete } = render();

			// Act

			await openActionsMenu(user);
			await openSubmenu("Reschedule");
			await openSubmenu("Set status");
			fireEvent.click(await screen.findByText(label));

			// Assert

			await waitFor(() =>
				expect(setElementsStatus).toHaveBeenCalledWith(
					[ELEMENT_ID],
					status,
				),
			);
			await waitFor(() => expect(onClearSelection).toHaveBeenCalled());
			expect(onActionComplete).toHaveBeenCalled();
		},
	);

	it("Should save the new priorities and put the old ones back when undone", async () => {
		// Arrange

		vi.mocked(previewElementPriorities).mockResolvedValue({
			type: "fits",
			first: [{ elementId: ELEMENT_ID, before: 80, after: 40 }],
			hidden: 0,
			last: [],
			before: { from: 80, to: 80 },
			after: { from: 40, to: 40 },
			changesAnything: true,
		});
		// Not where the search had it: another element was created meanwhile.
		vi.mocked(changeElementPriorities).mockResolvedValue([
			{ elementId: ELEMENT_ID, position: 82 },
		]);
		const onPriorityChanged = vi.fn();
		window.addEventListener(PRIORITY_CHANGED, onPriorityChanged);
		const user = userEvent.setup();
		const { onClearSelection } = render({
			selectedResults: [
				{
					...SELECTED_RESULT,
					priority: { position: 81, total: 101, percentile: 80 },
				},
			],
		});
		await openActionsMenu(user);
		await user.click(await screen.findByText("Set priority"));
		await user.click(await screen.findByText("Raise or lower"));

		// Act

		const apply = screen.getByRole("button", { name: "Apply" });
		await waitFor(() => expect(apply).toBeEnabled());
		await user.click(apply);
		await user.click(await screen.findByRole("button", { name: "Undo" }));

		// Assert

		expect(changeElementPriorities).toHaveBeenCalledExactlyOnceWith({
			elementIds: [ELEMENT_ID],
			change: { type: "raise", percent: 50 },
		});
		expect(setElementPriorities).toHaveBeenCalledExactlyOnceWith({
			placements: [{ elementId: ELEMENT_ID, position: 82 }],
		});
		expect(onClearSelection).toHaveBeenCalledOnce();
		await waitFor(() => expect(onPriorityChanged).toHaveBeenCalledTimes(2));
		window.removeEventListener(PRIORITY_CHANGED, onPriorityChanged);
	});
});
