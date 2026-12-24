import { Box } from "@mantine/core";
import { ClozeSyntaxPlugin } from "../../../components/Editor/plugins/ClozePlugin/ClozeSyntaxPlugin";
import { toPlainSyntax } from "../../../components/Editor/plugins/ClozePlugin/ClozePartNode";
import { ANSWER_HIDDEN_ATTRIBUTE } from "../../../components/Editor/plugins/ClozePlugin/ClozeTokenNode";
import { ClozeIcon } from "../../../config/icons";
import { ClozeContent } from "../../../types/elements/cardContent";
import { CardSideEditor } from "../components/CardSide";
import { CardViewProps } from "./cardViewProps";
import InPlaceCardView from "./InPlaceCardView";

/** One text written with `{{answer::hint}}`, asked with each cloze a unit showing its hint, and
 * answered by showing them in place. */
export default function ClozeCardView(props: CardViewProps<ClozeContent>) {
	const { content, onChange, answerHidden, ...editorProps } = props;

	return (
		<InPlaceCardView {...props} icon={ClozeIcon}>
			{findInPage => (
				<>
					<Box
						{...{
							[ANSWER_HIDDEN_ATTRIBUTE]:
								answerHidden || undefined,
						}}>
						<CardSideEditor
							{...editorProps}
							editor="main"
							placeholder="Write text, and wrap what to hide in {{ }}..."
							findInPage={findInPage}
							content={content.text}
							onChange={text =>
								onChange({ text: toPlainSyntax(text) })
							}>
							<ClozeSyntaxPlugin answerHidden={answerHidden} />
						</CardSideEditor>
					</Box>
				</>
			)}
		</InPlaceCardView>
	);
}
