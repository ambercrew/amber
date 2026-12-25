import {
	MouseEvent,
	useDeferredValue,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { Typography } from "@mantine/core";
import { isWebUrl } from "../../../components/Editor/plugins/LinkPlugin/isWebUrl";
import OpenLinkModal from "../../../components/OpenLinkModal/OpenLinkModal";
import ElementReference from "../../../components/ElementReference/ElementReference";
import {
	ELEMENT_REFERENCE_TAG,
	parseElementReference,
	parseReferencedBlock,
} from "../../../api/aiIntegration/dto/elementReference";
import { ElementId } from "../../../types/elements/elementId";
import { useCodeHighlighting } from "../hooks/useCodeHighlighting";
import { renderMarkdown } from "../utils/renderMarkdown";
import styles from "./AiMarkdown.module.css";

interface AiMarkdownProps {
	markdown: string;
	size?: "xs" | "sm";
}

interface Reference {
	node: Element;
	elementId: ElementId;
	block?: number;
}

/** Renders AI markdown, turning each `<element-ref>` tag into a link to its element. */
function AiMarkdown({ markdown, size = "sm" }: AiMarkdownProps) {
	// A reply can stream in faster than it renders, so the steps in between are skipped.
	const shown = useDeferredValue(markdown);
	const html = useMemo(() => renderMarkdown(shown), [shown]);
	const containerRef = useRef<HTMLDivElement>(null);
	const [references, setReferences] = useState<Reference[]>([]);
	const [pendingUrl, setPendingUrl] = useState<string | null>(null);
	useCodeHighlighting(containerRef, html);

	// The webview would leave the app for any link it followed, so none is.
	const openLink = (event: MouseEvent<HTMLElement>) => {
		if (!(event.target instanceof Element)) return;
		const href = event.target.closest("a")?.getAttribute("href");
		if (href == null) return;
		event.preventDefault();
		const url = href.startsWith("//") ? `https:${href}` : href;
		if (isWebUrl(url)) setPendingUrl(url);
	};

	// The tags only exist once React has written the HTML, so links are portalled into them after.
	useLayoutEffect(() => {
		const nodes =
			containerRef.current?.querySelectorAll(ELEMENT_REFERENCE_TAG) ?? [];
		const found = Array.from(nodes).flatMap(node => {
			const elementId = parseElementReference(node);
			return elementId
				? [{ node, elementId, block: parseReferencedBlock(node) }]
				: [];
		});
		// Most text has none, and a new empty list would render it again.
		setReferences(prev => (prev.length + found.length ? found : prev));
	}, [html]);

	return (
		<Typography fz={size} lh={size} className={styles.markdown}>
			{/* Only its links act on a click, and Enter on one clicks it too. */}
			{/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
			<div
				ref={containerRef}
				className={styles.content}
				onClick={openLink}
				dangerouslySetInnerHTML={{ __html: html }}
			/>
			{references.map(({ node, elementId, block }, index) =>
				createPortal(
					<ElementReference elementId={elementId} block={block} />,
					node,
					index,
				),
			)}
			<OpenLinkModal
				url={pendingUrl}
				onClose={() => setPendingUrl(null)}
			/>
		</Typography>
	);
}

export default AiMarkdown;
