/** A tool's name as the chat shows it, e.g. "create card". */
export function readableToolName(toolName: string) {
	return toolName.replace(/_/g, " ");
}
