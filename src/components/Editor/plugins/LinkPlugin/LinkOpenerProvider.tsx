import { ReactNode, use, useMemo, useState } from "react";
import type { LexicalEditor } from "lexical";
import { Text } from "@mantine/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { LinkOpenerContext } from "./linkOpenerContext";
import ConfirmModal from "../../../AppModal/ConfirmModal";
import { anchorOfLink, scrollToAnchor } from "../AnchorPlugin/anchorState";
import { AnchorNavigatorContext } from "../AnchorPlugin/anchorNavigatorContext";

/**
 * Owns the confirmation modal shown before a link leaves the app, so every way
 * of opening one (ctrl/cmd+click, the right-click menu) behaves identically.
 */
export function LinkOpenerProvider({ children }: { children: ReactNode }) {
	const [pendingUrl, setPendingUrl] = useState<string | null>(null);
	// A learning asset's split may link to another split, which only its view can reach.
	const navigator = use(AnchorNavigatorContext);
	const value = useMemo(
		() => ({
			openLink: (url: string, editor: LexicalEditor) => {
				const anchor = anchorOfLink(url);
				if (anchor === null) setPendingUrl(url);
				else if (!navigator?.goToAnchor(anchor, editor))
					scrollToAnchor(editor, anchor);
			},
		}),
		[navigator],
	);

	return (
		<LinkOpenerContext.Provider value={value}>
			{children}
			<ConfirmModal
				opened={pendingUrl !== null}
				title="Open link"
				confirmLabel="Open"
				onConfirm={() => {
					if (pendingUrl) void openUrl(pendingUrl);
				}}
				onClose={() => setPendingUrl(null)}>
				<Text style={{ overflowWrap: "break-word" }}>{pendingUrl}</Text>
			</ConfirmModal>
		</LinkOpenerContext.Provider>
	);
}
