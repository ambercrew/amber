import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProfileForm from "../../../../../features/Study/components/ProfileForm/ProfileForm";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";
import {
	cloneStudyProfile,
	createStudyProfile,
	deleteStudyProfile,
	optimizeStudyProfileFsrsParams,
	setDefaultStudyProfile,
	updateStudyProfile,
} from "../../../../../api/study/api/studyProfileApi";
import { StudyProfileDto } from "../../../../../api/study/dto/studyProfileDto";
import { FSRS_DEFAULT_PARAMS } from "../../../../../features/Study/utils/fsrsVersion";

vi.mock(import("../../../../../api/study/api/studyProfileApi.ts"));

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
		fsrsParams: Array.from({ length: 21 }, (_, index) => index * 0.1),
		learningSteps: [],
		relearningSteps: [],
		initialIntervalMultiplier: 1.2,
		initialIntervalDays: 1,
		minIntervalDays: 1,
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
		...overrides,
	};
}

async function selectFsrsVersion(
	user: ReturnType<typeof userEvent.setup>,
	label: string,
) {
	await user.click(
		screen.getByLabelText("FSRS version", { selector: "input" }),
	);
	await user.click(await screen.findByRole("option", { name: label }));
}

/** Each group of fields lives behind its own tab, so reveal it before querying. */
async function openTab(name: string) {
	await userEvent.setup().click(screen.getByRole("tab", { name }));
	// The tab fades in a frame after switching; until then it isn't visible.
	await waitFor(() => {
		expect(screen.getByRole("tabpanel").firstElementChild).toBeVisible();
	});
}

const openCardsTab = () => openTab("Cards");
const openQueueTab = () => openTab("Queue");

describe("ProfileForm", () => {
	beforeEach(() => {
		openConfirmModal.mockReset();
	});

	it("Should offer Save when editing an existing profile", () => {
		// Arrange

		const profile = makeProfile({ name: "Custom" });

		// Act

		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);

		// Assert

		expect(screen.getByRole("button", { name: "Save" })).toBeVisible();
	});

	it("Should offer Create when profile is null", () => {
		// Arrange

		// Act

		renderWithProviders(
			<ProfileForm
				profile={null}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);

		// Assert

		expect(screen.getByRole("button", { name: "Create" })).toBeVisible();
	});

	it("Should prefill the default learning and relearning steps when profile is null", async () => {
		// Arrange

		// Act

		renderWithProviders(
			<ProfileForm
				profile={null}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Assert

		expect(
			screen.getByRole("textbox", { name: "Learning steps" }),
		).toHaveValue("1m 10m");
		expect(
			screen.getByRole("textbox", { name: "Relearning steps" }),
		).toHaveValue("10m");
	});

	it("Should not render Clone, Delete or Make default for a new profile", () => {
		// Arrange

		// Act

		renderWithProviders(
			<ProfileForm
				profile={null}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);

		// Assert

		expect(
			screen.queryByRole("button", { name: "Clone" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Delete" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Make default" }),
		).not.toBeInTheDocument();
	});

	it("Should not render Delete or Make default for the default profile", () => {
		// Arrange

		const profile = makeProfile({ isDefault: true });

		// Act

		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);

		// Assert

		expect(screen.getByRole("button", { name: "Clone" })).toBeVisible();
		expect(
			screen.queryByRole("button", { name: "Delete" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Make default" }),
		).not.toBeInTheDocument();
	});

	it("Should call updateStudyProfile and both callbacks when saving an existing profile", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(updateStudyProfile).mockResolvedValue(profile);
		const onSaved = vi.fn();
		const onSubmitted = vi.fn();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={onSaved}
				onSubmitted={onSubmitted}
			/>,
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		await waitFor(() => {
			expect(updateStudyProfile).toHaveBeenCalledWith(
				profile.id,
				expect.objectContaining({ name: profile.name }),
			);
		});
		expect(onSaved).toHaveBeenCalledTimes(1);
		expect(onSubmitted).toHaveBeenCalledTimes(1);
	});

	it("Should create the profile with the entered name when a new profile is submitted and named", async () => {
		// Arrange

		vi.mocked(createStudyProfile).mockResolvedValue(makeProfile());
		const onSaved = vi.fn();
		const onSubmitted = vi.fn();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={null}
				onSaved={onSaved}
				onSubmitted={onSubmitted}
			/>,
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Create" }));
		const dialog = await screen.findByRole("dialog", {
			name: "Name the new profile",
		});
		const nameInput = within(dialog).getByRole("textbox", {
			name: "Profile name",
		});
		await user.clear(nameInput);
		await user.type(nameInput, "Languages");
		await user.click(
			within(dialog).getByRole("button", { name: "Create" }),
		);

		// Assert

		await waitFor(() => {
			expect(createStudyProfile).toHaveBeenCalledWith(
				expect.objectContaining({ name: "Languages" }),
			);
		});
		expect(onSaved).toHaveBeenCalledTimes(1);
		expect(onSubmitted).toHaveBeenCalledTimes(1);
	});

	it("Should not create the profile when naming it is cancelled", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={null}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await user.click(screen.getByRole("button", { name: "Create" }));
		const dialog = await screen.findByRole("dialog", {
			name: "Name the new profile",
		});

		// Act

		await user.click(
			within(dialog).getByRole("button", { name: "Cancel" }),
		);

		// Assert

		expect(createStudyProfile).not.toHaveBeenCalled();
	});

	it("Should show a validation error and not submit when FSRS weights don't have exactly 21 values", async () => {
		// Arrange

		const profile = makeProfile();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();
		const weightsInput = screen.getByRole("textbox", {
			name: "FSRS weights",
		});

		// Act

		await user.clear(weightsInput);
		await user.type(weightsInput, "0.1, 0.2, 0.3");
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		expect(
			await screen.findByText("Enter exactly 21 comma-separated numbers"),
		).toBeVisible();
		expect(updateStudyProfile).not.toHaveBeenCalled();
	});

	it("Should replace the weights with FSRS-7's defaults when FSRS-7 is chosen", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={makeProfile()}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Act

		await selectFsrsVersion(user, "FSRS-7");

		// Assert

		expect(
			screen.getByRole("textbox", { name: "FSRS weights" }),
		).toHaveValue(FSRS_DEFAULT_PARAMS.fsrs7.join(", "));
	});

	it("Should restore the saved weights when switching back to the saved FSRS version", async () => {
		// Arrange

		const profile = makeProfile();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();
		await selectFsrsVersion(user, "FSRS-7");

		// Act

		await selectFsrsVersion(user, "FSRS-6");

		// Assert

		expect(
			screen.getByRole("textbox", { name: "FSRS weights" }),
		).toHaveValue(profile.fsrsParams.join(", "));
	});

	it("Should save FSRS-7 weights when FSRS-7 is chosen", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(updateStudyProfile).mockResolvedValue(makeProfile());
		renderWithProviders(
			<ProfileForm
				profile={makeProfile()}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();
		await selectFsrsVersion(user, "FSRS-7");

		// Act

		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		await waitFor(() => {
			expect(updateStudyProfile).toHaveBeenCalledWith(
				"profile-1",
				expect.objectContaining({
					fsrsParams: [...FSRS_DEFAULT_PARAMS.fsrs7],
				}),
			);
		});
		expect(
			vi.mocked(updateStudyProfile).mock.calls[0][1],
		).not.toHaveProperty("fsrsVersion");
	});

	it("Should start a new profile on FSRS-7 when creating one", async () => {
		// Arrange & Act

		renderWithProviders(
			<ProfileForm
				profile={null}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Assert

		expect(
			screen.getByLabelText("FSRS version", { selector: "input" }),
		).toHaveValue("FSRS-7");
		expect(
			screen.getByRole("textbox", { name: "FSRS weights" }),
		).toHaveValue(FSRS_DEFAULT_PARAMS.fsrs7.join(", "));
	});

	it("Should render an empty learning steps input when the profile has no steps", async () => {
		// Arrange

		const profile = makeProfile({ learningSteps: [] });

		// Act

		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Assert

		expect(
			screen.getByRole("textbox", { name: "Learning steps" }),
		).toHaveValue("");
	});

	it("Should render the learning steps separated by spaces when the profile has custom steps", async () => {
		// Arrange

		const profile = makeProfile({ learningSteps: ["5m", "15m"] });

		// Act

		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Assert

		expect(
			screen.getByRole("textbox", { name: "Learning steps" }),
		).toHaveValue("5m 15m");
	});

	it("Should submit the steps as a list when they are typed separated by spaces", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(updateStudyProfile).mockResolvedValue(profile);
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Act

		await user.type(
			screen.getByRole("textbox", { name: "Learning steps" }),
			"1m 10m 1d",
		);
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		await waitFor(() => {
			expect(updateStudyProfile).toHaveBeenCalledWith(
				profile.id,
				expect.objectContaining({
					learningSteps: ["1m", "10m", "1d"],
				}),
			);
		});
	});

	it("Should submit the card initial interval apart from the learning assets' one when it is edited on the Cards tab", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(updateStudyProfile).mockResolvedValue(profile);
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Act

		const input = screen.getByRole("textbox", {
			name: "Initial interval (days)",
		});
		await user.clear(input);
		await user.type(input, "4");
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		await waitFor(() => {
			expect(updateStudyProfile).toHaveBeenCalledWith(
				profile.id,
				expect.objectContaining({
					cardInitialIntervalDays: 4,
					buryNewSiblings: false,
					buryReviewSiblings: false,
					recallEnabled: true,
					recallHeadingLevel: 2,
					recallMinWords: 200,
					initialIntervalDays: profile.initialIntervalDays,
				}),
			);
		});
	});

	it("Should submit burying review siblings when its checkbox is checked on the Cards tab", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(updateStudyProfile).mockResolvedValue(profile);
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Act

		await user.click(
			screen.getByRole("checkbox", { name: "Bury review siblings" }),
		);
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		await waitFor(() => {
			expect(updateStudyProfile).toHaveBeenCalledWith(
				profile.id,
				expect.objectContaining({
					buryNewSiblings: false,
					buryReviewSiblings: true,
					recallEnabled: true,
					recallHeadingLevel: 2,
					recallMinWords: 200,
				}),
			);
		});
	});

	it("Should show a validation error and not submit when the card initial interval is cleared", async () => {
		// Arrange

		const profile = makeProfile();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Act

		await user.clear(
			screen.getByRole("textbox", { name: "Initial interval (days)" }),
		);
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		expect(
			await screen.findByText("Enter a number of days from 0 to 36500"),
		).toBeInTheDocument();
		expect(updateStudyProfile).not.toHaveBeenCalled();
	});

	it("Should not render a percentile input when the policy takes no percentile", async () => {
		// Arrange

		const profile = makeProfile({
			priorityInheritancePolicy: {
				placement: { type: "belowParent" },
				ceilingPercentile: null,
			},
		});

		// Act

		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openQueueTab();

		// Assert

		expect(
			screen.queryByRole("textbox", { name: "Percentile" }),
		).not.toBeInTheDocument();
	});

	it("Should render the policy's percentile when the profile has one", async () => {
		// Arrange

		const profile = makeProfile({
			priorityInheritancePolicy: {
				placement: { type: "fixedPercentile", percentile: 35 },
				ceilingPercentile: null,
			},
		});

		// Act

		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openQueueTab();

		// Assert

		expect(screen.getByRole("textbox", { name: "Percentile" })).toHaveValue(
			"35",
		);
	});

	it("Should submit the selected policy with its percentile when the policy is changed", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(updateStudyProfile).mockResolvedValue(profile);
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openQueueTab();

		// Act

		await user.click(
			screen.getByRole("combobox", {
				name: "Placement policy",
			}),
		);
		await user.click(
			await screen.findByRole("option", { name: "Offset from parent" }),
		);
		await user.type(
			screen.getByRole("textbox", { name: "Offset (percentile points)" }),
			"15",
		);
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		await waitFor(() => {
			expect(updateStudyProfile).toHaveBeenCalledWith(
				profile.id,
				expect.objectContaining({
					priorityInheritancePolicy: {
						placement: {
							type: "offsetFromParent",
							offsetPercentile: 15,
						},
						ceilingPercentile: null,
					},
				}),
			);
		});
	});

	it("Should not render the cap controls when the placement is a fixed percentile", async () => {
		// Arrange

		const profile = makeProfile({
			priorityInheritancePolicy: {
				placement: { type: "fixedPercentile", percentile: 35 },
				ceilingPercentile: null,
			},
		});

		// Act

		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openQueueTab();

		// Assert

		expect(
			screen.queryByRole("checkbox", { name: "Cap priority" }),
		).not.toBeInTheDocument();
	});

	it("Should render the ceiling when the profile is capped", async () => {
		// Arrange

		const profile = makeProfile({
			priorityInheritancePolicy: {
				placement: { type: "belowParent" },
				ceilingPercentile: 20,
			},
		});

		// Act

		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openQueueTab();

		// Assert

		expect(
			screen.getByRole("checkbox", { name: "Cap priority" }),
		).toBeChecked();
		expect(
			screen.getByRole("textbox", { name: "Ceiling (percentile)" }),
		).toHaveValue("20");
	});

	it("Should submit the ceiling alongside the placement when the cap is enabled", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(updateStudyProfile).mockResolvedValue(profile);
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openQueueTab();

		// Act

		await user.click(
			screen.getByRole("checkbox", { name: "Cap priority" }),
		);
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		await waitFor(() => {
			expect(updateStudyProfile).toHaveBeenCalledWith(
				profile.id,
				expect.objectContaining({
					priorityInheritancePolicy: {
						placement: { type: "aboveParent" },
						ceilingPercentile: 20,
					},
				}),
			);
		});
	});

	it("Should drop the ceiling when the cap is turned off", async () => {
		// Arrange

		const profile = makeProfile({
			priorityInheritancePolicy: {
				placement: { type: "belowParent" },
				ceilingPercentile: 20,
			},
		});
		vi.mocked(updateStudyProfile).mockResolvedValue(profile);
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openQueueTab();

		// Act

		await user.click(
			screen.getByRole("checkbox", { name: "Cap priority" }),
		);
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		await waitFor(() => {
			expect(updateStudyProfile).toHaveBeenCalledWith(
				profile.id,
				expect.objectContaining({
					priorityInheritancePolicy: {
						placement: { type: "belowParent" },
						ceilingPercentile: null,
					},
				}),
			);
		});
	});
	it("Should show a validation error when a step is not a number followed by a unit", async () => {
		// Arrange

		const profile = makeProfile();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Act

		await user.type(
			screen.getByRole("textbox", { name: "Learning steps" }),
			"1m bogus",
		);
		await user.click(screen.getByRole("button", { name: "Save" }));

		// Assert

		expect(
			await screen.findByText(
				"Each space-separated step must be a number followed by m, h or d (e.g. 1m 10m 1d)",
			),
		).toBeVisible();
		expect(updateStudyProfile).not.toHaveBeenCalled();
	});

	it("Should call cloneStudyProfile and only onSaved when Clone is clicked", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(cloneStudyProfile).mockResolvedValue(profile);
		const onSaved = vi.fn();
		const onSubmitted = vi.fn();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={onSaved}
				onSubmitted={onSubmitted}
			/>,
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Clone" }));

		// Assert

		await waitFor(() => {
			expect(cloneStudyProfile).toHaveBeenCalledWith(profile.id);
		});
		expect(onSaved).toHaveBeenCalledTimes(1);
		expect(onSubmitted).not.toHaveBeenCalled();
	});

	it("Should call setDefaultStudyProfile and onSaved when Make default is clicked", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(setDefaultStudyProfile).mockResolvedValue(profile);
		const onSaved = vi.fn();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={onSaved}
				onSubmitted={vi.fn()}
			/>,
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Make default" }));

		// Assert

		await waitFor(() => {
			expect(setDefaultStudyProfile).toHaveBeenCalledWith(profile.id);
		});
		expect(onSaved).toHaveBeenCalledTimes(1);
	});

	it("Should ask for confirmation before deleting a profile", async () => {
		// Arrange

		const profile = makeProfile();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Delete" }));

		// Assert

		expect(openConfirmModal).toHaveBeenCalledTimes(1);
		expect(deleteStudyProfile).not.toHaveBeenCalled();
	});

	it("Should call deleteStudyProfile and onSaved when the deletion is confirmed", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(deleteStudyProfile).mockResolvedValue(undefined);
		const onSaved = vi.fn();
		const user = userEvent.setup();
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={onSaved}
				onSubmitted={vi.fn()}
			/>,
		);
		await user.click(screen.getByRole("button", { name: "Delete" }));
		const { onConfirm } = openConfirmModal.mock.calls[0][0] as {
			onConfirm: () => void;
		};

		// Act

		onConfirm();

		// Assert

		await waitFor(() => {
			expect(deleteStudyProfile).toHaveBeenCalledWith(profile.id);
		});
		expect(onSaved).toHaveBeenCalledTimes(1);
	});

	it("Should fill the FSRS weights with the optimized ones when Optimize succeeds", async () => {
		// Arrange

		const profile = makeProfile({ relearningSteps: ["10m", "1h"] });
		vi.mocked(optimizeStudyProfileFsrsParams).mockResolvedValue({
			fsrsParams: Array.from({ length: 21 }, () => 0.123456),
			reviewCount: 500,
		});
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Act

		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Optimize" }));

		// Assert

		expect(
			await screen.findByText("Trained on 500 reviews. Save to apply."),
		).toBeVisible();
		expect(
			screen.getByRole("textbox", { name: "FSRS weights" }),
		).toHaveValue(Array.from({ length: 21 }, () => "0.1235").join(", "));
		expect(optimizeStudyProfileFsrsParams).toHaveBeenCalledWith(
			profile.id,
			"fsrs6",
			2,
		);
	});

	it("Should show the error inline when Optimize fails", async () => {
		// Arrange

		const profile = makeProfile();
		vi.mocked(optimizeStudyProfileFsrsParams).mockRejectedValue(
			"Not enough review history",
		);
		renderWithProviders(
			<ProfileForm
				profile={profile}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Act

		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Optimize" }));

		// Assert

		expect(
			await screen.findByText("Not enough review history"),
		).toBeVisible();
	});

	it("Should not offer Optimize when creating a new profile", async () => {
		// Arrange

		renderWithProviders(
			<ProfileForm
				profile={null}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);

		// Act

		await openCardsTab();

		// Assert

		expect(
			screen.queryByRole("button", { name: "Optimize" }),
		).not.toBeInTheDocument();
	});

	it("Should hide the trained notice when the optimized weights are edited by hand", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(optimizeStudyProfileFsrsParams).mockResolvedValue({
			fsrsParams: Array.from({ length: 21 }, () => 0.5),
			reviewCount: 500,
		});
		renderWithProviders(
			<ProfileForm
				profile={makeProfile()}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();
		await user.click(screen.getByRole("button", { name: "Optimize" }));
		await screen.findByText("Trained on 500 reviews. Save to apply.");

		// Act

		await user.type(
			screen.getByRole("textbox", { name: "FSRS weights" }),
			"1",
		);

		// Assert

		expect(
			screen.queryByText("Trained on 500 reviews. Save to apply."),
		).not.toBeInTheDocument();
	});

	it("Should lock the FSRS weights while Optimize is running", async () => {
		// Arrange

		vi.mocked(optimizeStudyProfileFsrsParams).mockReturnValue(
			new Promise(() => {}),
		);
		renderWithProviders(
			<ProfileForm
				profile={makeProfile()}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();

		// Act

		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Optimize" }));

		// Assert

		expect(
			screen.getByRole("textbox", { name: "FSRS weights" }),
		).toBeDisabled();
	});

	it("Should apply and announce the optimized weights when they arrive after switching tabs", async () => {
		// Arrange

		let resolveOptimization: (value: {
			fsrsParams: number[];
			reviewCount: number;
		}) => void = () => {};
		vi.mocked(optimizeStudyProfileFsrsParams).mockReturnValue(
			new Promise(resolve => {
				resolveOptimization = resolve;
			}),
		);
		renderWithProviders(
			<ProfileForm
				profile={makeProfile()}
				onSaved={vi.fn()}
				onSubmitted={vi.fn()}
			/>,
		);
		await openCardsTab();
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Optimize" }));
		await openQueueTab();

		// Act

		await act(async () => {
			resolveOptimization({
				fsrsParams: Array.from({ length: 21 }, () => 0.5),
				reviewCount: 500,
			});
		});
		await openCardsTab();

		// Assert

		expect(
			screen.getByText("Trained on 500 reviews. Save to apply."),
		).toBeVisible();
		expect(
			screen.getByRole("textbox", { name: "FSRS weights" }),
		).toHaveValue(Array.from({ length: 21 }, () => "0.5").join(", "));
	});
});
