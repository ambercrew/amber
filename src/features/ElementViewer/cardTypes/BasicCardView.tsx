import { Divider, Text } from "@mantine/core";
import { CardBackIcon, CardFrontIcon } from "../../../config/icons";
import { BasicContent } from "../../../types/elements/cardContent";
import { CARD_FIELD_LABELS } from "../../../utils/cardTypeOptions";
import { CardSide, CardSideEditor } from "../components/CardSide";
import { useEditorFindInPage } from "../hooks/useEditorFindInPage";
import { CardViewProps, shownEditorKeys } from "./cardViewProps";

const LABELS = CARD_FIELD_LABELS.basic;

/** A question, with its answer below it. */
export default function BasicCardView({
	content,
	onChange,
	answerHidden,
	...editorProps
}: CardViewProps<BasicContent>) {
	const findInPage = useEditorFindInPage(shownEditorKeys(!answerHidden));

	return (
		<>
			<CardSide icon={CardFrontIcon} label={LABELS.main}>
				<CardSideEditor
					{...editorProps}
					editor="main"
					placeholder="Question..."
					findInPage={findInPage}
					content={content.front}
					onChange={front => onChange({ front })}
				/>
			</CardSide>
			<Divider />
			<CardSide icon={CardBackIcon} label={LABELS.other}>
				{answerHidden ? (
					<Text size="md" c="dimmed" fs="italic">
						Try to recall the answer, then reveal it here.
					</Text>
				) : (
					<CardSideEditor
						{...editorProps}
						editor="other"
						placeholder="Answer..."
						findInPage={findInPage}
						content={content.back}
						onChange={back => onChange({ back })}
					/>
				)}
			</CardSide>
		</>
	);
}
