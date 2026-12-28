import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";
import { BibliographicalSourceResponseDto } from "../../api/bibliographicalSources/dto/bibliographicalSourceDto";
import { StudyProfileDto } from "../../api/study/dto/studyProfileDto";
import NameFilterEditor from "./editors/NameFilterEditor";
import ContentFilterEditor from "./editors/ContentFilterEditor";
import TagsFilterEditor from "./editors/TagsFilterEditor";
import DateFilterEditor from "./editors/DateFilterEditor";
import BibliographicalSourceFilterEditor from "./editors/BibliographicalSourceFilterEditor";
import ElementTypeFilterEditor from "./editors/ElementTypeFilterEditor";
import CardTypeFilterEditor from "./editors/CardTypeFilterEditor";
import PriorityFilterEditor from "./editors/PriorityFilterEditor";
import LapsesFilterEditor from "./editors/LapsesFilterEditor";
import StudyProfileFilterEditor from "./editors/StudyProfileFilterEditor";
import DescendantOfFilterEditor from "./editors/DescendantOfFilterEditor";
import StatusFilterEditor from "./editors/StatusFilterEditor";

export default function FilterEditor({
	filter,
	sources,
	profiles,
	onChange,
}: {
	filter: ElementFilter;
	sources: BibliographicalSourceResponseDto[];
	profiles: StudyProfileDto[];
	onChange: (filter: ElementFilter) => void;
}) {
	switch (filter.field) {
		case "name":
			return <NameFilterEditor filter={filter} onChange={onChange} />;
		case "content":
			return <ContentFilterEditor filter={filter} onChange={onChange} />;
		case "tags":
			return <TagsFilterEditor filter={filter} onChange={onChange} />;
		case "dueDate":
		case "createdDate":
		case "modifiedDate":
		case "lastReviewedDate":
		case "reviewedDate":
			return <DateFilterEditor filter={filter} onChange={onChange} />;
		case "bibliographicalSource":
			return (
				<BibliographicalSourceFilterEditor
					filter={filter}
					sources={sources}
					onChange={onChange}
				/>
			);
		case "elementType":
			return (
				<ElementTypeFilterEditor filter={filter} onChange={onChange} />
			);
		case "cardType":
			return <CardTypeFilterEditor filter={filter} onChange={onChange} />;
		case "priority":
			return <PriorityFilterEditor filter={filter} onChange={onChange} />;
		case "lapses":
			return <LapsesFilterEditor filter={filter} onChange={onChange} />;
		case "studyProfile":
			return (
				<StudyProfileFilterEditor
					filter={filter}
					profiles={profiles}
					onChange={onChange}
				/>
			);
		case "descendantOf":
			return (
				<DescendantOfFilterEditor filter={filter} onChange={onChange} />
			);
		case "status":
			return <StatusFilterEditor filter={filter} onChange={onChange} />;
	}
}
