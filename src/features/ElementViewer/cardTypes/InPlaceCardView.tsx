import { useRef, useState } from "react";
import { ActionIcon, CloseButton, Divider } from "@mantine/core";
import type { Icon } from "@phosphor-icons/react";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { AddIcon, CardBackIcon, CloseIcon } from "../../../config/icons";
import {
	ClozeContent,
	OcclusionContent,
} from "../../../types/elements/cardContent";
import { CardSide, CardSideEditor } from "../components/CardSide";
import { useEditorFindInPage } from "../hooks/useEditorFindInPage";
import { CARD_FIELD_LABELS } from "../../../utils/cardTypeOptions";
import { CardViewProps, shownEditorKeys } from "./cardViewProps";

interface InPlaceCardViewProps extends CardViewProps<
	ClozeContent | OcclusionContent
> {
	icon: Icon;
	/** The card's text, its `main` editor, hiding its answer while it's asked. */
	children: (
		findInPage: ReturnType<typeof useEditorFindInPage>,
	) => React.ReactNode;
}

/** One text answered in place, with an optional extra shown below it with the answer. */
export default function InPlaceCardView({
	icon,
	children,
	content,
	onChange,
	answerHidden,
	...editorProps
}: InPlaceCardViewProps) {
	const [hasExtra, setHasExtra] = useState(content.extra !== null);
	// One added while asked shows at once, as it was asked for, until the answer is shown.
	const [addedWhileAsked, setAddedWhileAsked] = useState(false);
	if (addedWhileAsked && !answerHidden) setAddedWhileAsked(false);
	const showsExtra = hasExtra && (!answerHidden || addedWhileAsked);
	// The extra's editor saves what's pending as it unmounts, which mustn't bring a removed extra back.
	const extraRemoved = useRef(false);
	const addExtra = () => {
		extraRemoved.current = false;
		setHasExtra(true);
		setAddedWhileAsked(answerHidden);
	};
	const removeExtra = () => {
		extraRemoved.current = true;
		setHasExtra(false);
		setAddedWhileAsked(false);
		void onChange({ extra: null });
	};
	const findInPage = useEditorFindInPage(shownEditorKeys(showsExtra));
	const labels = CARD_FIELD_LABELS[content.type];

	return (
		<>
			<CardSide
				icon={icon}
				label={labels.main}
				action={
					!hasExtra && (
						<AppTooltip
							label="Add extra, shown with the answer"
							touch>
							<ActionIcon
								variant="subtle"
								color="gray"
								size="sm"
								aria-label="Add extra, shown with the answer"
								onClick={addExtra}>
								<AddIcon size={14} />
							</ActionIcon>
						</AppTooltip>
					)
				}>
				{children(findInPage)}
			</CardSide>
			{showsExtra && (
				<>
					<Divider />
					<CardSide
						icon={CardBackIcon}
						label={labels.other}
						action={
							<AppTooltip label="Remove extra" touch>
								<CloseButton
									size="sm"
									icon={<CloseIcon size={14} />}
									aria-label="Remove extra"
									onClick={removeExtra}
								/>
							</AppTooltip>
						}>
						<CardSideEditor
							{...editorProps}
							editor="other"
							placeholder="Shown with the answer..."
							findInPage={findInPage}
							content={content.extra ?? ""}
							onChange={async extra => {
								if (!extraRemoved.current)
									await onChange({ extra });
							}}
						/>
					</CardSide>
				</>
			)}
		</>
	);
}
