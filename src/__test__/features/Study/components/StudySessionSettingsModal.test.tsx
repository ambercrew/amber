import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StudySessionSettingsModal from "../../../../features/Study/components/StudySessionSettingsModal";
import {
	countDueElements,
	getDueElements,
	getFuzzFactor,
	setFuzzFactor,
} from "../../../../api/study/api/studyApi";
import { listSavedQueries } from "../../../../api/savedQueries/api/savedQueriesApi";
import { openStudySessionSettingsModal } from "../../../../stores/app/appReducer";
import { sessionStarted } from "../../../../stores/study/studyReducer";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../api/study/api/studyApi"));
vi.mock(import("../../../../api/savedQueries/api/savedQueriesApi"));

const RUST_ID = "a5d1f0c4-6a8e-4c1e-9d55-0b7c1f5a2e10";

async function renderOpened() {
	const user = userEvent.setup();
	const result = renderWithProviders(<StudySessionSettingsModal />);
	result.store.dispatch(openStudySessionSettingsModal());
	await user.click(
		await screen.findByLabelText("Study scope", { selector: "input" }),
	);
	await user.click(await screen.findByRole("option", { name: "Rust cards" }));
	return { user, store: result.store };
}

describe("StudySessionSettingsModal", () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.mocked(getDueElements).mockReset();
		vi.mocked(getFuzzFactor).mockResolvedValue(10);
		vi.mocked(setFuzzFactor).mockResolvedValue(undefined);
		vi.mocked(countDueElements).mockResolvedValue(1234);
		vi.mocked(listSavedQueries).mockResolvedValue([
			{
				id: RUST_ID,
				createdAt: "2026-01-01T00:00:00Z",
				modifiedAt: "2026-01-01T00:00:00Z",
				name: "Rust cards",
				sort: null,
				columns: null,
			},
		]);
	});

	it("Should commit the chosen scope when apply is clicked", async () => {
		// Arrange

		const { user, store } = await renderOpened();

		// Act

		await user.click(screen.getByRole("button", { name: /^Apply/ }));

		// Assert

		await waitFor(() =>
			expect(store.getState().study.studyScope).toEqual({
				type: "savedQuery",
				savedQueryId: RUST_ID,
			}),
		);
	});

	it("Should study ahead by as many days as typed when apply is clicked", async () => {
		// Arrange

		const { user, store } = await renderOpened();
		const days = screen.getByRole("textbox", { name: "Days ahead" });
		await user.clear(days);
		await user.type(days, "30");

		// Act

		await user.click(screen.getByRole("button", { name: /^Apply/ }));

		// Assert

		await waitFor(() =>
			expect(store.getState().study.daysAhead).toEqual(30),
		);
	});

	it("Should show how many elements the settings hold when the scope or the days change", async () => {
		// Arrange

		const { user } = await renderOpened();
		const days = screen.getByRole("textbox", { name: "Days ahead" });

		// Act

		await user.clear(days);
		await user.type(days, "3");

		// Assert

		expect(await screen.findByText("Apply (1,234)")).toBeInTheDocument();
		await waitFor(() =>
			expect(countDueElements).toHaveBeenLastCalledWith({
				studyScope: { type: "savedQuery", savedQueryId: RUST_ID },
				daysAhead: 3,
			}),
		);
	});

	it("Should change a running session's queue when apply is clicked", async () => {
		// Arrange

		const item = (id: string) => ({
			elementId: { type: "card" as const, id },
			title: id,
		});
		vi.mocked(getDueElements).mockResolvedValue([item("1"), item("3")]);
		const { user, store } = await renderOpened();
		act(() => {
			store.dispatch(sessionStarted([item("1"), item("2")]));
		});

		// Act

		await user.click(screen.getByRole("button", { name: /^Apply/ }));

		// Assert

		await waitFor(() =>
			expect(store.getState().study.queue).toEqual([
				item("1"),
				item("3"),
			]),
		);
	});

	it("Should leave a running session's queue alone when nothing was changed", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store } = renderWithProviders(<StudySessionSettingsModal />);
		act(() => {
			store.dispatch(
				sessionStarted([
					{ elementId: { type: "card", id: "1" }, title: "1" },
				]),
			);
			store.dispatch(openStudySessionSettingsModal());
		});

		// Act

		await user.click(await screen.findByRole("button", { name: /^Apply/ }));

		// Assert

		await waitFor(() =>
			expect(store.getState().app.studySessionSettingsModalOpened).toBe(
				false,
			),
		);
		expect(getDueElements).not.toHaveBeenCalled();
	});

	it("Should leave the count out while it can't be counted when counting fails once", async () => {
		// Arrange

		vi.mocked(countDueElements).mockRejectedValue(new Error("Busy"));
		const { user } = await renderOpened();
		const whileFailing = screen.getByRole("button", {
			name: /^Apply/,
		}).textContent;
		vi.mocked(countDueElements).mockResolvedValue(12);

		// Act

		await user.type(
			screen.getByRole("textbox", { name: "Days ahead" }),
			"3",
		);

		// Assert

		expect(whileFailing).toBe("Apply");
		expect(
			await screen.findByRole("button", { name: "Apply (12)" }),
		).toBeEnabled();
	});

	it("Should save the defaults only once applied when reset is clicked", async () => {
		// Arrange

		vi.mocked(getFuzzFactor).mockResolvedValue(80);
		vi.mocked(setFuzzFactor).mockClear();
		const { user, store } = await renderOpened();
		const days = screen.getByRole("textbox", { name: "Days ahead" });
		await user.clear(days);
		await user.type(days, "3");
		const reset = screen.getByRole("button", { name: "Reset to defaults" });

		// Act

		await user.click(reset);
		const savedByReset = vi.mocked(setFuzzFactor).mock.calls.length;
		const daysShown = (days as HTMLInputElement).value;
		const isResetDisabled = (reset as HTMLButtonElement).disabled;
		await user.click(screen.getByRole("button", { name: /^Apply/ }));

		// Assert

		expect(savedByReset).toBe(0);
		expect(daysShown).toBe("0 days");
		expect(isResetDisabled).toBe(true);
		await waitFor(() =>
			expect(store.getState().app.studySessionSettingsModalOpened).toBe(
				false,
			),
		);
		expect(setFuzzFactor).toHaveBeenCalledWith(10);
		expect(store.getState().study.studyScope).toBeNull();
		expect(store.getState().study.daysAhead).toBeNull();
	});

	it("Should keep the previous scope when cancel is clicked", async () => {
		// Arrange

		const { user, store } = await renderOpened();

		// Act

		await user.click(screen.getByRole("button", { name: "Cancel" }));

		// Assert

		expect(store.getState().study.studyScope).toBeNull();
	});
});
