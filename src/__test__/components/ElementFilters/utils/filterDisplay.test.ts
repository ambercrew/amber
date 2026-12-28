import {
	describeFilter,
	formatFilter,
} from "../../../../components/ElementFilters/utils/filterDisplay";
import {
	BibliographicalSourceFilter,
	DateFilter,
	DescendantOfFilter,
	ElementFilter,
	ElementTypeFilter,
	NameFilter,
	PriorityFilter,
	StudyProfileFilter,
	StatusFilter,
	TagsFilter,
} from "../../../../api/savedQueries/dto/elementFilter";
import { BibliographicalSourceResponseDto } from "../../../../api/bibliographicalSources/dto/bibliographicalSourceDto";
import { StudyProfileDto } from "../../../../api/study/dto/studyProfileDto";

const sources: BibliographicalSourceResponseDto[] = [
	{
		id: "source-1",
		createdAt: "2024-01-01T00:00:00Z",
		modifiedAt: "2024-01-01T00:00:00Z",
		title: "Clean Code",
		authors: null,
		publicationDate: null,
		sourceType: "File",
		location: null,
		elementCount: 3,
	},
	{
		id: "source-2",
		createdAt: "2024-01-01T00:00:00Z",
		modifiedAt: "2024-01-01T00:00:00Z",
		title: "Refactoring",
		authors: null,
		publicationDate: null,
		sourceType: "File",
		location: null,
		elementCount: 1,
	},
];

const profiles: StudyProfileDto[] = [
	{
		id: "profile-1",
		createdAt: "2024-01-01T00:00:00Z",
		modifiedAt: "2024-01-01T00:00:00Z",
		name: "Default",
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
	},
];

describe("describeFilter", () => {
	it("Should describe contains operator with value when name filter has a value", () => {
		// Arrange

		const filter: NameFilter = {
			id: "1",
			field: "name",
			operator: "contains",
			value: "physics",
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({
			operatorLabel: "contains",
			valueLabel: "physics",
		});
	});

	it("Should describe name filter with placeholder when value is empty", () => {
		// Arrange

		const filter: NameFilter = {
			id: "1",
			field: "name",
			operator: "equals",
			value: "",
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({ operatorLabel: "equals", valueLabel: "…" });
	});

	it("Should describe startsWith and endsWith operators when name filter uses them", () => {
		// Arrange

		const startsWithFilter: NameFilter = {
			id: "1",
			field: "name",
			operator: "startsWith",
			value: "chap",
		};
		const endsWithFilter: NameFilter = {
			id: "2",
			field: "name",
			operator: "endsWith",
			value: "ter",
		};

		// Act

		const startsWithActual = describeFilter(
			startsWithFilter,
			sources,
			profiles,
		);
		const endsWithActual = describeFilter(
			endsWithFilter,
			sources,
			profiles,
		);

		// Assert

		expect(startsWithActual.operatorLabel).toBe("starts with");
		expect(endsWithActual.operatorLabel).toBe("ends with");
	});

	it("Should describe isAnyOf tags filter when tags are set", () => {
		// Arrange

		const filter: TagsFilter = {
			id: "1",
			field: "tags",
			operator: "isAnyOf",
			tags: ["math", "physics"],
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({
			operatorLabel: "is any of",
			valueLabel: "math, physics",
		});
	});

	it("Should describe isAllOf tags filter when tags are set", () => {
		// Arrange

		const filter: TagsFilter = {
			id: "1",
			field: "tags",
			operator: "isAllOf",
			tags: ["math"],
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual.operatorLabel).toBe("is all of");
	});

	it("Should describe isNoneOf tags filter with placeholder when tags are empty", () => {
		// Arrange

		const filter: TagsFilter = {
			id: "1",
			field: "tags",
			operator: "isNoneOf",
			tags: [],
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({
			operatorLabel: "is none of",
			valueLabel: "…",
		});
	});

	it("Should describe today operator when dueDate filter uses today", () => {
		// Arrange

		const filter: DateFilter = {
			id: "1",
			field: "dueDate",
			operator: "today",
			days: null,
			from: null,
			to: null,
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({ operatorLabel: "today", valueLabel: "" });
	});

	it("Should describe withinDays operator when createdDate filter uses withinDays", () => {
		// Arrange

		const filter: DateFilter = {
			id: "1",
			field: "createdDate",
			operator: "withinDays",
			days: 7,
			from: null,
			to: null,
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({ operatorLabel: "within", valueLabel: "7d" });
	});

	it("Should default days to 0 when withinDays filter has no days set", () => {
		// Arrange

		const filter: DateFilter = {
			id: "1",
			field: "createdDate",
			operator: "withinDays",
			days: null,
			from: null,
			to: null,
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual.valueLabel).toBe("0d");
	});

	it("Should describe before operator with formatted date when from is set", () => {
		// Arrange

		const filter: DateFilter = {
			id: "1",
			field: "dueDate",
			operator: "before",
			days: null,
			from: "2024-03-15T00:00:00Z",
			to: null,
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({
			operatorLabel: "before",
			valueLabel: new Date("2024-03-15T00:00:00Z").toLocaleDateString(
				undefined,
				{ dateStyle: "medium" },
			),
		});
	});

	it("Should describe after operator with placeholder when from is null", () => {
		// Arrange

		const filter: DateFilter = {
			id: "1",
			field: "createdDate",
			operator: "after",
			days: null,
			from: null,
			to: null,
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({ operatorLabel: "after", valueLabel: "…" });
	});

	it("Should describe between operator with formatted date range when from and to are set", () => {
		// Arrange

		const filter: DateFilter = {
			id: "1",
			field: "dueDate",
			operator: "between",
			days: null,
			from: "2024-03-01T00:00:00Z",
			to: "2024-03-10T00:00:00Z",
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		const fromLabel = new Date("2024-03-01T00:00:00Z").toLocaleDateString(
			undefined,
			{ dateStyle: "medium" },
		);
		const toLabel = new Date("2024-03-10T00:00:00Z").toLocaleDateString(
			undefined,
			{ dateStyle: "medium" },
		);
		expect(actual).toEqual({
			operatorLabel: "between",
			valueLabel: `${fromLabel} – ${toLabel}`,
		});
	});

	it("Should describe bibliographicalSource filter with matched source titles", () => {
		// Arrange

		const filter: BibliographicalSourceFilter = {
			id: "1",
			field: "bibliographicalSource",
			operator: "isAnyOf",
			sourceIds: ["source-2"],
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({
			operatorLabel: "is any of",
			valueLabel: "Refactoring",
		});
	});

	it("Should describe bibliographicalSource filter with placeholder when no sources match", () => {
		// Arrange

		const filter: BibliographicalSourceFilter = {
			id: "1",
			field: "bibliographicalSource",
			operator: "isNoneOf",
			sourceIds: ["unknown-source"],
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({
			operatorLabel: "is none of",
			valueLabel: "…",
		});
	});

	it("Should describe studyProfile filter with matched profile names", () => {
		// Arrange

		const filter: StudyProfileFilter = {
			id: "1",
			field: "studyProfile",
			operator: "isAnyOf",
			profileIds: ["profile-1"],
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({
			operatorLabel: "is any of",
			valueLabel: "Default",
		});
	});

	it("Should describe elementType filter with matched type labels", () => {
		// Arrange

		const filter: ElementTypeFilter = {
			id: "1",
			field: "elementType",
			operator: "isAnyOf",
			types: ["card", "folder"],
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({
			operatorLabel: "is any of",
			valueLabel: "Folder, Card",
		});
	});

	it("Should describe priority filter with min and max percentiles", () => {
		// Arrange

		const filter: PriorityFilter = {
			id: "1",
			field: "priority",
			operator: "between",
			min: 70,
			max: 100,
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({
			operatorLabel: "",
			valueLabel: "70.00–100.00%",
		});
	});

	it("Should describe the ancestor by name when a descendantOf filter has an ancestor", () => {
		// Arrange

		const filter: DescendantOfFilter = {
			id: "1",
			field: "descendantOf",
			operator: "isNot",
			ancestor: { type: "folder", id: "folder-1" },
		};

		// Act

		const actual = describeFilter(filter, sources, profiles, {
			name: "Physics",
			errorMessage: null,
		});

		// Assert

		expect(actual).toEqual({
			fieldLabel: "Not descendant of",
			operatorLabel: "",
			valueLabel: "Physics",
		});
	});

	it("Should list the status labels when given a status filter", () => {
		// Arrange

		const filter: StatusFilter = {
			id: "1",
			field: "status",
			operator: "isNoneOf",
			statuses: ["suspended", "finished"],
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual).toEqual({
			operatorLabel: "is none of",
			valueLabel: "Suspended, Finished",
		});
	});

	it("Should say the ancestor is not set when a descendantOf filter has no ancestor", () => {
		// Arrange

		const filter: DescendantOfFilter = {
			id: "1",
			field: "descendantOf",
			operator: "is",
			ancestor: null,
		};

		// Act

		const actual = describeFilter(filter, sources, profiles);

		// Assert

		expect(actual.valueLabel).toBe("not set");
	});

	it("Should say the ancestor failed to load when fetching its name errored", () => {
		// Arrange

		const filter: DescendantOfFilter = {
			id: "1",
			field: "descendantOf",
			operator: "is",
			ancestor: { type: "folder", id: "folder-1" },
		};

		// Act

		const actual = describeFilter(filter, sources, profiles, {
			name: null,
			errorMessage: "Database locked",
		});

		// Assert

		expect(actual.valueLabel).toBe("failed to load");
	});

	it.each<[string, ElementFilter]>([
		[
			"Name does not contain draft",
			{
				id: "1",
				field: "name",
				operator: "doesNotContain",
				value: "draft",
			},
		],
		[
			"Name outside 40.00–60.00%",
			{
				id: "1",
				field: "priority",
				operator: "outside",
				min: 40,
				max: 60,
			},
		],
		[
			"Name outside 1 – 3",
			{ id: "1", field: "lapses", operator: "outside", min: 1, max: 3 },
		],
		[
			"Name below 2",
			{
				id: "1",
				field: "lapses",
				operator: "outside",
				min: 2,
				max: null,
			},
		],
		[
			"Name is not set",
			{
				id: "1",
				field: "dueDate",
				operator: "never",
				days: null,
				from: null,
				to: null,
			},
		],
	])("Should read as %s when the filter excludes", (expected, filter) => {
		// Arrange, Act

		const actual = formatFilter(filter, "Name", [], []);

		// Assert

		expect(actual).toBe(expected);
	});
});

describe("describeFilter with relative dates", () => {
	it.each<[Partial<DateFilter>, string]>([
		[{ operator: "overdue" }, "Overdue"],
		[{ operator: "todayOrOverdue" }, "Due today or overdue"],
		[{ operator: "moreThanDaysAgo", days: 90 }, "Due more than 90d ago"],
	])(
		"Should read as a sentence when the filter is %o",
		(changes, expected) => {
			// Arrange

			const filter: DateFilter = {
				id: "1",
				field: "dueDate",
				operator: "today",
				days: null,
				from: null,
				to: null,
				...changes,
			};

			// Act

			const actual = formatFilter(filter, "Due", sources, profiles);

			// Assert

			expect(actual).toBe(expected);
		},
	);
});
