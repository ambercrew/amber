import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getReviewedTodayCount } from "../../../../api/statistics/api/statisticsApi";
import { getDueElements } from "../../../../api/study/api/studyApi";

import { DueElementDto } from "../../../../api/study/dto/dueElementDto";
import studyReducer from "../../../../stores/study/studyReducer";
import StudyQueuePanel from "../../../../features/Sidebar/components/StudyQueuePanel";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../api/statistics/api/statisticsApi"));
vi.mock(import("../../../../api/study/api/studyApi"));

const QUEUE: DueElementDto[] = [
	{ elementId: { type: "card", id: "card-1" }, title: "Capital of Spain" },
	{ elementId: { type: "extract", id: "extract-1" }, title: "Key passage" },
	{ elementId: { type: "card", id: "card-2" }, title: "Capital of France" },
];

const SCOPED_STATE = {
	study: {
		...studyReducer(undefined, { type: "" }),
		studyScope: {
			type: "custom" as const,
			filters: [
				{
					id: "f1",
					field: "name" as const,
					operator: "contains" as const,
					value: "Rust",
				},
			],
		},
	},
};

describe("StudyQueuePanel", () => {
	beforeEach(() => {
		vi.mocked(getDueElements).mockResolvedValue(QUEUE);
		vi.mocked(getReviewedTodayCount).mockResolvedValue(1);
	});

	it("Should list every due element with its breakdown when elements are due", async () => {
		// Act

		renderWithProviders(<StudyQueuePanel />);

		// Assert

		expect(await screen.findByText("Key passage")).toBeInTheDocument();
		expect(screen.getByText("Capital of France")).toBeInTheDocument();
		const breakdown = ["learning assets", "extract", "cards"].map(
			name => screen.getByText(name).parentElement?.textContent,
		);
		expect(breakdown).toEqual([
			"0 learning assets",
			"1 extract",
			"2 cards",
		]);
	});

	it("Should show the share reviewed today when some are done", async () => {
		// Act

		renderWithProviders(<StudyQueuePanel />);

		// Assert

		expect(await screen.findByText("25%")).toBeInTheDocument();
	});

	it.each([
		["only what's due", undefined, "Share of today's reviews done"],
		[
			"elements studied ahead",
			"2030-01-01T00:00:00Z",
			"Share done, including what you study ahead",
		],
	])(
		"Should say what the share counts when the queue holds %s",
		async (_, aheadOf, expected) => {
			// Arrange

			vi.mocked(getDueElements).mockResolvedValue([
				{ ...QUEUE[0], aheadOf },
			]);
			const user = userEvent.setup();
			renderWithProviders(<StudyQueuePanel />);

			// Act

			await user.hover(await screen.findByText("50%"));

			// Assert

			expect(await screen.findByText(expected)).toBeInTheDocument();
		},
	);

	it("Should show no progress when nothing was reviewed today", async () => {
		// Arrange

		vi.mocked(getReviewedTodayCount).mockResolvedValue(0);

		// Act

		renderWithProviders(<StudyQueuePanel />);

		// Assert

		expect(await screen.findByText("0%")).toBeInTheDocument();
	});

	it("Should keep the latest progress when an older request resolves last", async () => {
		// Arrange

		let resolveOldest: (count: number) => void = () => {};
		vi.mocked(getReviewedTodayCount).mockReturnValueOnce(
			new Promise(resolve => {
				resolveOldest = resolve;
			}),
		);
		renderWithProviders(<StudyQueuePanel />);
		await screen.findByText("25%");

		// Act

		await act(async () => resolveOldest(9));

		// Assert

		expect(screen.getByText("25%")).toBeInTheDocument();
	});

	it("Should open the element when its row is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<StudyQueuePanel />);

		// Act

		await user.click(await screen.findByText("Key passage"));

		// Assert

		await waitFor(() =>
			expect(
				screen.getByTestId(LOCATION_DISPLAY_TEST_ID),
			).toHaveTextContent("/extract/extract-1"),
		);
	});

	it("Should say nothing is due when the queue is empty", async () => {
		// Arrange

		vi.mocked(getDueElements).mockResolvedValue([]);

		// Act

		renderWithProviders(<StudyQueuePanel />);

		// Assert

		expect(
			await screen.findByText("Nothing due right now."),
		).toBeInTheDocument();
	});

	it("Should name the scope when nothing in it is due", async () => {
		// Arrange

		vi.mocked(getDueElements).mockResolvedValue([]);

		// Act

		renderWithProviders(<StudyQueuePanel />, {
			preloadedState: SCOPED_STATE,
		});

		// Assert

		expect(
			await screen.findByText(
				"Nothing due in “Custom query: Name contains Rust”.",
			),
		).toBeInTheDocument();
	});

	it("Should name the scope in the settings button's tooltip when there is one", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<StudyQueuePanel />, {
			preloadedState: SCOPED_STATE,
		});
		await screen.findByText("Key passage");

		// Act

		await user.hover(
			screen.getByRole("button", {
				name: "Study session settings (Scoped to: Custom query: Name contains Rust)",
			}),
		);

		// Assert

		expect(
			await screen.findByText(
				"Scoped to: Custom query: Name contains Rust",
			),
		).toBeInTheDocument();
	});

	it("Should leave the settings button unmarked when there is no scope", async () => {
		// Arrange & Act

		renderWithProviders(<StudyQueuePanel />);
		await screen.findByText("Key passage");

		// Assert

		expect(
			screen.getByRole("button", { name: "Study session settings" }),
		).toBeInTheDocument();
	});

	it("Should open the session settings when nothing is due and the button is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(getDueElements).mockResolvedValue([]);
		const { store } = renderWithProviders(<StudyQueuePanel />);

		// Act

		await user.click(await screen.findByText("Study ahead"));

		// Assert

		expect(store.getState().app.studySessionSettingsModalOpened).toBe(true);
	});
});
