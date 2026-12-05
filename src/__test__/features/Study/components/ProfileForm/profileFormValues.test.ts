import { initialValues } from "../../../../../features/Study/components/ProfileForm/profileFormValues";
import { FSRS_DEFAULT_PARAMS } from "../../../../../features/Study/utils/fsrsVersion";

describe("initialValues", () => {
	it("Should use the default learning and relearning steps when there's no profile", () => {
		// Arrange

		// Act

		const actual = initialValues(null);

		// Assert

		expect(actual.learningSteps).toBe("1m 10m");
		expect(actual.relearningSteps).toBe("10m");
	});

	it("Should start on FSRS-7 with its default weights when there's no profile", () => {
		// Arrange

		// Act

		const actual = initialValues(null);

		// Assert

		expect(actual.fsrsVersion).toBe("fsrs7");
		expect(actual.fsrsParams).toBe(FSRS_DEFAULT_PARAMS.fsrs7.join(", "));
	});

	it("Should start learning assets at 0 days and extracts at 1 day when there's no profile", () => {
		// Arrange

		// Act

		const actual = initialValues(null);

		// Assert

		expect(actual.learningAssetSchedule.initialIntervalDays).toBe(0);
		expect(actual.extractSchedule.initialIntervalDays).toBe(1);
	});
});
