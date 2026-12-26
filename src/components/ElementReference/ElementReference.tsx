import { Anchor, Text } from "@mantine/core";
import { Link } from "react-router";
import useElementName from "../../hooks/useElementName";
import { paths } from "../../paths";
import { ElementId } from "../../types/elements/elementId";
import { blockNavigationState } from "../../types/elements/spotNavigationState";

interface ElementReferenceProps {
	elementId: ElementId;
	/** Block to open it at, counted from 0; only in a learning asset or extract with text. */
	block?: number;
}

/** An inline link to an element, labelled with its current name. */
function ElementReference({ elementId, block }: ElementReferenceProps) {
	const { name, errorMessage } = useElementName(elementId);

	if (errorMessage) {
		return (
			<Text span inherit c="dimmed" fs="italic">
				Missing element
			</Text>
		);
	}

	return (
		<Anchor
			component={Link}
			to={paths.element(elementId.type, elementId.id)}
			state={
				block === undefined ? undefined : blockNavigationState(block)
			}
			inherit>
			{name ?? "…"}
		</Anchor>
	);
}

export default ElementReference;
