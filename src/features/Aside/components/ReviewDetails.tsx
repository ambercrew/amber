import { Text } from "@mantine/core";
import { AnyElementDto } from "../../../api/elements/dto/anyElementDto";
import { ElementDetailsResponseDto } from "../../../api/elements/dto/elementDetailsDto";
import ResetRepetitionsButton from "../../Study/components/ResetRepetitionsButton";
import { formatDateTime } from "../../../utils/formatDate";
import InfoField from "./InfoField";
import InfoGroup from "./InfoGroup";

function dateTimeLabel(value: string | null): string {
	return value ? formatDateTime(value) : "—";
}

function formatNumber(value: number): string {
	return value.toFixed(2);
}

interface ReviewDetailsProps {
	element: AnyElementDto;
	details: ElementDetailsResponseDto | null;
}

function ReviewDetails({ element, details }: ReviewDetailsProps) {
	const elementId = element.data.meta.elementId;
	const cardReview = details?.cardReview ?? null;
	const learningAssetReview = details?.learningAssetReview ?? null;

	if (element.type === "learningAsset" || element.type === "extract") {
		return (
			<InfoGroup
				title="Statistics"
				storageKey="scheduling"
				defaultOpened={false}>
				<InfoField label="Interval (days)">
					<Text size="sm">
						{learningAssetReview
							? formatNumber(learningAssetReview.intervalDays)
							: "—"}
					</Text>
				</InfoField>
				<InfoField label="Last reviewed">
					<Text size="sm">
						{dateTimeLabel(
							learningAssetReview?.lastReviewed ?? null,
						)}
					</Text>
				</InfoField>
			</InfoGroup>
		);
	}

	if (element.type === "card") {
		return (
			<InfoGroup
				title="Statistics"
				storageKey="scheduling"
				defaultOpened={false}>
				<InfoField label="State">
					<Text size="sm" tt="capitalize">
						{cardReview?.state ?? "—"}
					</Text>
				</InfoField>
				<InfoField label="Last reviewed">
					<Text size="sm">
						{dateTimeLabel(cardReview?.lastReviewed ?? null)}
					</Text>
				</InfoField>
				<InfoField label="Interval (days)">
					<Text size="sm">{cardReview?.scheduledDays ?? "—"}</Text>
				</InfoField>
				<InfoField label="Reps">
					<Text size="sm">{cardReview?.reps ?? "—"}</Text>
				</InfoField>
				<InfoField label="Lapses">
					<Text size="sm">{cardReview?.lapses ?? "—"}</Text>
				</InfoField>
				<InfoField label="Stability">
					<Text size="sm">
						{cardReview ? formatNumber(cardReview.stability) : "—"}
					</Text>
				</InfoField>
				<InfoField label="Difficulty">
					<Text size="sm">
						{cardReview ? formatNumber(cardReview.difficulty) : "—"}
					</Text>
				</InfoField>
				<InfoField label="Learning step">
					<Text size="sm">{cardReview?.learningSteps ?? "—"}</Text>
				</InfoField>
				<ResetRepetitionsButton elementId={elementId} />
			</InfoGroup>
		);
	}

	return null;
}

export default ReviewDetails;
