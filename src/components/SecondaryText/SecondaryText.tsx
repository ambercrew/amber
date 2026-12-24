import { Center, Group, Loader, Text, VisuallyHidden } from "@mantine/core";
import { COMPACT_SPACING } from "../FloatingMenuBar/floatingMenuBarItems";
import AppTooltip from "../AppTooltip/AppTooltip";
import { useIsSmallScreen } from "../../hooks/useIsSmallScreen";

const LOADER_SIZE = 14;

export interface SecondaryTextProps {
	text: string;
	/** Shown instead on a small screen, with `text` in a tooltip. */
	shortText?: string;
	/** Shows a loader in the text's place, for when it's about to change. */
	loading?: boolean;
}

/** A dimmed detail after the title of a page or modal, like how many results it lists. */
export default function SecondaryText({
	text,
	shortText,
	loading = false,
}: SecondaryTextProps) {
	const isSmallScreen = useIsSmallScreen();
	const short = isSmallScreen && shortText !== undefined;
	return (
		<Group
			component="span"
			gap={COMPACT_SPACING}
			wrap="nowrap"
			c="dimmed"
			fw="normal"
			style={{ flexShrink: 0 }}>
			<span aria-hidden="true">·</span>
			<span style={{ position: "relative" }}>
				<AppTooltip label={text} disabled={!short} touch>
					{/* Only faded out, so nothing beside it moves. */}
					<Text
						component="span"
						inherit
						role="status"
						opacity={loading ? 0 : 1}>
						{short ? (
							<>
								<span aria-hidden="true">{shortText}</span>
								<VisuallyHidden component="span">
									{text}
								</VisuallyHidden>
							</>
						) : (
							text
						)}
					</Text>
				</AppTooltip>
				{loading && (
					<Center component="span" pos="absolute" inset={0}>
						<Loader size={LOADER_SIZE} aria-label="Loading" />
					</Center>
				)}
			</span>
		</Group>
	);
}
