import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProfileActionsMenu from "../../../../features/Study/components/ProfileActionsMenu";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";
import {
	cloneStudyProfile,
	deleteStudyProfile,
	setDefaultStudyProfile,
} from "../../../../api/study/api/studyProfileApi";
import { StudyProfileDto } from "../../../../api/study/dto/studyProfileDto";

vi.mock(import("../../../../api/study/api/studyProfileApi.ts"));

const { openConfirmModal } = vi.hoisted(() => ({ openConfirmModal: vi.fn() }));
vi.mock(import("@mantine/modals"), async importOriginal => {
	const actual = await importOriginal();
	return { ...actual, modals: { ...actual.modals, openConfirmModal } };
});

function makeProfile(
	overrides: Partial<StudyProfileDto> = {},
): StudyProfileDto {
	return {
		id: "profile-1",
		createdAt: "2024-01-01T00:00:00Z",
		modifiedAt: "2024-01-01T00:00:00Z",
		name: "Custom",
		isDefault: false,
		desiredRetention: 0.9,
		fsrsParams: [],
		learningSteps: [],
		relearningSteps: [],
		learningAssetSchedule: {
			initialIntervalMultiplier: 1.2,
			initialIntervalDays: 0,
			minIntervalDays: 1,
		},
		extractSchedule: {
			initialIntervalMultiplier: 1.2,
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
		recallMinWords: 400,
		priorityInheritancePolicy: {
			placement: { type: "aboveParent" },
			ceilingPercentile: null,
		},
		...overrides,
	};
}

async function openMenu(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Profile actions" }));
	await screen.findByRole("menu");
}

describe("ProfileActionsMenu", () => {
	beforeEach(() => {
		openConfirmModal.mockReset();
	});

	it("Should disable the menu button when there's no saved profile", () => {
		// Arrange

		// Act

		renderWithProviders(
			<ProfileActionsMenu
				profile={null}
				onRename={vi.fn()}
				onChanged={vi.fn()}
			/>,
		);

		// Assert

		expect(
			screen.getByRole("button", { name: "Profile actions" }),
		).toBeDisabled();
	});

	it("Should offer only Rename and Clone when the profile is the default", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(
			<ProfileActionsMenu
				profile={makeProfile({ isDefault: true })}
				onRename={vi.fn()}
				onChanged={vi.fn()}
			/>,
		);

		// Act

		await openMenu(user);

		// Assert

		expect(screen.getByRole("menuitem", { name: "Rename" })).toBeVisible();
		expect(screen.getByRole("menuitem", { name: "Clone" })).toBeVisible();
		expect(
			screen.queryByRole("menuitem", { name: "Make default" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("menuitem", { name: "Delete" }),
		).not.toBeInTheDocument();
	});

	it("Should call onRename when Rename is clicked", async () => {
		// Arrange

		const onRename = vi.fn();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileActionsMenu
				profile={makeProfile()}
				onRename={onRename}
				onChanged={vi.fn()}
			/>,
		);
		await openMenu(user);

		// Act

		await user.click(screen.getByRole("menuitem", { name: "Rename" }));

		// Assert

		expect(onRename).toHaveBeenCalledTimes(1);
	});

	it("Should clone the profile and select the clone when Clone is clicked", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(cloneStudyProfile).mockResolvedValue(
			makeProfile({ id: "profile-2" }),
		);
		const onChanged = vi.fn();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileActionsMenu
				profile={profile}
				onRename={vi.fn()}
				onChanged={onChanged}
			/>,
		);
		await openMenu(user);

		// Act

		await user.click(screen.getByRole("menuitem", { name: "Clone" }));

		// Assert

		await waitFor(() => {
			expect(onChanged).toHaveBeenCalledWith("profile-2");
		});
		expect(cloneStudyProfile).toHaveBeenCalledWith(profile.id);
	});

	it("Should make the profile the default and call onChanged when Make default is clicked", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(setDefaultStudyProfile).mockResolvedValue(profile);
		const onChanged = vi.fn();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileActionsMenu
				profile={profile}
				onRename={vi.fn()}
				onChanged={onChanged}
			/>,
		);
		await openMenu(user);

		// Act

		await user.click(
			screen.getByRole("menuitem", { name: "Make default" }),
		);

		// Assert

		await waitFor(() => {
			expect(onChanged).toHaveBeenCalledTimes(1);
		});
		expect(setDefaultStudyProfile).toHaveBeenCalledWith(profile.id);
	});

	it("Should ask for confirmation and not delete when Delete is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(
			<ProfileActionsMenu
				profile={makeProfile()}
				onRename={vi.fn()}
				onChanged={vi.fn()}
			/>,
		);
		await openMenu(user);

		// Act

		await user.click(screen.getByRole("menuitem", { name: "Delete" }));

		// Assert

		expect(openConfirmModal).toHaveBeenCalledTimes(1);
		expect(deleteStudyProfile).not.toHaveBeenCalled();
	});

	it("Should delete the profile and call onChanged when the deletion is confirmed", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(deleteStudyProfile).mockResolvedValue(undefined);
		const onChanged = vi.fn();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileActionsMenu
				profile={profile}
				onRename={vi.fn()}
				onChanged={onChanged}
			/>,
		);
		await openMenu(user);
		await user.click(screen.getByRole("menuitem", { name: "Delete" }));
		const { onConfirm } = openConfirmModal.mock.calls[0][0] as {
			onConfirm: () => void;
		};

		// Act

		onConfirm();

		// Assert

		await waitFor(() => {
			expect(onChanged).toHaveBeenCalledTimes(1);
		});
		expect(deleteStudyProfile).toHaveBeenCalledWith(profile.id);
	});
});
