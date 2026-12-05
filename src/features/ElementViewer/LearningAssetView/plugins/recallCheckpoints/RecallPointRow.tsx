import { ReactNode } from "react";
import { Anchor, Group, rem, Stack, Text, ThemeIcon } from "@mantine/core";
import { RecallRowTone } from "./recallTones";
import {
	accentVar,
	RECALL_TONE_STYLES,
	THEME_ICON_GLYPH_SIZE,
	toneIconTint,
} from "./recallToneStyles";

interface RecallPointRowProps {
	tone: RecallRowTone;
	label: string;
	text: ReactNode;
	quote?: string;
	/** Scrolls to the quote; left out while the text is hidden. */
	onShowInText?: () => void;
	showInTextLabel?: string;
	children?: ReactNode;
}

/** One line of feedback: whether it was right, what to know, and the passage it's based on. */
export default function RecallPointRow({
	tone,
	label,
	text,
	quote,
	onShowInText,
	showInTextLabel = "Show in text →",
	children,
}: RecallPointRowProps) {
	const { color, accent, icon } = RECALL_TONE_STYLES[tone];
	return (
		<Group gap="sm" align="flex-start" wrap="nowrap">
			<ThemeIcon
				// One line of its `sm` text high.
				size="sm"
				radius="xl"
				variant="light"
				color={color}
				style={toneIconTint(color)}>
				{icon(THEME_ICON_GLYPH_SIZE)}
			</ThemeIcon>
			<Stack gap="xs" miw={0} style={{ flex: 1 }}>
				<Text size="sm">
					<Text span fw={600} c={color} inherit>
						{label}
					</Text>{" "}
					{text}
				</Text>
				{quote && (
					// A tinted background with dimmed text read poorly in both themes; a tone bar keeps the text at full contrast.
					<Text
						size="sm"
						pl="sm"
						style={{
							// As wide as Mantine's own `Blockquote` bar.
							borderLeft: `${rem(3)} solid ${accentVar(accent)}`,
						}}>
						“{quote}”
					</Text>
				)}
				{onShowInText && (
					<Anchor
						component="button"
						type="button"
						size="sm"
						onClick={onShowInText}
						style={{ alignSelf: "flex-start" }}>
						{showInTextLabel}
					</Anchor>
				)}
				{children}
			</Stack>
		</Group>
	);
}
