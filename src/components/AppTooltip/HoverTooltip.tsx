import {
	cloneElement,
	PointerEvent,
	ReactElement,
	ReactNode,
	useState,
} from "react";
import { useTimeout } from "@mantine/hooks";
import AppTooltip, { AppTooltipProps, HOVER_OPEN_DELAY_MS } from "./AppTooltip";

interface HoverTargetProps {
	onPointerEnter?: (event: PointerEvent<HTMLElement>) => void;
	onPointerLeave?: (event: PointerEvent<HTMLElement>) => void;
}

interface HoverTooltipProps extends Pick<AppTooltipProps, "multiline" | "maw"> {
	/** A function is only called once the tooltip opens, for a label that takes work to make. */
	label: ReactNode | (() => ReactNode);
	/** One element that passes pointer handlers on to the DOM. */
	children: ReactElement<HoverTargetProps>;
}

/**
 * An `AppTooltip` for the rows of a long list, where one mounted per row makes scrolling slow: it's
 * only mounted once it opens. Never opens on touch.
 */
export default function HoverTooltip({
	label,
	children,
	...tooltipProps
}: HoverTooltipProps) {
	const [target, setTarget] = useState<HTMLElement | null>(null);
	const { start, clear } = useTimeout(
		(element: HTMLElement) => setTarget(element),
		HOVER_OPEN_DELAY_MS,
	);

	return (
		<>
			{cloneElement(children, {
				onPointerEnter: event => {
					if (event.pointerType !== "touch")
						start(event.currentTarget);
				},
				onPointerLeave: () => {
					clear();
					setTarget(null);
				},
			})}
			{target && (
				<AppTooltip
					{...tooltipProps}
					label={typeof label === "function" ? label() : label}
					target={target}
					defaultOpened
				/>
			)}
		</>
	);
}
