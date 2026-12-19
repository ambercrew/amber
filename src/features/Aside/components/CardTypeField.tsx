import { useRef } from "react";
import { Group, Select, Stack, Text } from "@mantine/core";
import { setCardType } from "../../../api/elements/api/elementsApi";
import { CardResponseDto } from "../../../api/elements/dto/anyElementDto";
import { CARD_TYPE_ICONS, SelectedIcon } from "../../../config/icons";
import useApi from "../../../hooks/useApi";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { useFocusOnRequest } from "../../../hooks/useFocusRequest";
import { cardTypeChanged } from "../../../stores/elements/elementsReducer";
import { CardType } from "../../../types/elements/cardType";
import {
	CARD_TYPE_DESCRIPTIONS,
	cardTypeOptions,
} from "../../../utils/cardTypeOptions";
import { saveOpenEditors } from "../../ElementViewer/utils/saveOpenEditors";
import InfoField from "./InfoField";
import { useInfoGroupOpened } from "../hooks/useInfoGroupOpened";

interface CardTypeFieldProps {
	card: CardResponseDto;
	/** The `storageKey` of the group it's in, opened when the field is asked for. */
	groupKey: string;
}

/** Shows the card's type and changes it; a type the card can't take is greyed out with its reason. */
export default function CardTypeField({ card, groupKey }: CardTypeFieldProps) {
	const dispatch = useAppDispatch();
	const { callApi, errorMessage, clearErrorMessage, isSendingRequest } =
		useApi();
	const inputRef = useRef<HTMLInputElement>(null);
	const [, setGroupOpened] = useInfoGroupOpened(groupKey);
	const { type } = card.content;
	const cardId = card.meta.elementId.id;

	useFocusOnRequest("cardType", () => {
		setGroupOpened(true);
		// A collapsed group is only shown again, and so focusable, a frame after it's opened.
		requestAnimationFrame(() =>
			requestAnimationFrame(() => inputRef.current?.focus()),
		);
	});

	const Icon = CARD_TYPE_ICONS[type];

	const unavailableReason = (option: CardType) => {
		if (option === type) return null;
		if (type === "imageOcclusion")
			return "An image occlusion card keeps its type";
		return option === "imageOcclusion"
			? "Made by hiding parts of an image"
			: null;
	};

	const changeType = (newType: CardType) => {
		if (newType === type) return;
		clearErrorMessage();
		void callApi(async () => {
			await saveOpenEditors();
			const content = await setCardType({ id: cardId, type: newType });
			dispatch(cardTypeChanged({ cardId, content }));
		});
	};

	return (
		<InfoField label="Type">
			<Select
				ref={inputRef}
				size="sm"
				aria-label="Card type"
				allowDeselect={false}
				value={type}
				loading={isSendingRequest}
				error={errorMessage}
				leftSection={<Icon size={16} />}
				data={cardTypeOptions.map(option => ({
					...option,
					disabled: unavailableReason(option.value) !== null,
				}))}
				renderOption={({ option, checked }) => {
					const value = option.value as CardType;
					const OptionIcon = CARD_TYPE_ICONS[value];
					const reason = unavailableReason(value);
					return (
						<Group gap="xs" wrap="nowrap" flex={1}>
							<OptionIcon size={16} />
							<Stack gap={0} flex={1}>
								<Text size="sm">{option.label}</Text>
								<Text
									size="xs"
									c={reason ? undefined : "dimmed"}>
									{reason ?? CARD_TYPE_DESCRIPTIONS[value]}
								</Text>
							</Stack>
							{checked && <SelectedIcon size={14} />}
						</Group>
					);
				}}
				onChange={value => value && changeType(value as CardType)}
			/>
		</InfoField>
	);
}
