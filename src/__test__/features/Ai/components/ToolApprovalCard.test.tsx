import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import ToolApprovalCard from "../../../../features/Ai/components/ToolApprovalCard";
import { resolveToolApproval } from "../../../../api/aiIntegration/api/aiApi";
import {
	ApprovalStatus,
	ToolCallContentDto,
} from "../../../../api/aiIntegration/dto/messageDto";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../api/aiIntegration/api/aiApi"));

const createCardCall = {
	id: "tc-1",
	name: "create_card",
	arguments: { front: "What is the capital of France?", back: "Paris" },
	approval: { context: null, status: "pending" as const },
};

const createCardMarkdown =
	'Rewrite it as:\n\n<approval-field data-label="Front" data-name="front">What is the capital of France?</approval-field>\n\n<approval-field data-label="Back" data-name="back">Paris</approval-field>\n\n<approval-field data-label="Extra">A note</approval-field>';

function resolvedMessage(status: ApprovalStatus) {
	return {
		id: "m-1",
		createdDate: "date",
		chatId: "chat-1",
		content: {
			type: "toolCall" as const,
			value: {
				...createCardCall,
				approval: { ...createCardCall.approval, status },
			},
		},
		contextSnippets: [],
		pictures: [],
		approvalResultMarkdown: "Created **the card**",
	};
}

function renderCard(
	status: ApprovalStatus,
	toolCall: ToolCallContentDto = createCardCall,
	onResolved = vi.fn(),
	resultMarkdown?: string,
) {
	renderWithProviders(
		<ToolApprovalCard
			messageId="m-1"
			toolCall={toolCall}
			status={status}
			markdown={createCardMarkdown}
			resultMarkdown={resultMarkdown}
			onResolved={onResolved}
		/>,
	);
	return onResolved;
}

function openMenuItem(name: string) {
	fireEvent.click(screen.getByRole("button", { name: "More actions" }));
	fireEvent.click(screen.getByRole("menuitem", { name }));
}

describe("ToolApprovalCard", () => {
	beforeEach(() => vi.resetAllMocks());

	it("Should show the markdown the tool wrote for the call when pending", () => {
		// Arrange

		// Act

		renderCard("pending");

		// Assert

		expect(screen.getByText("Create a card?")).toBeInTheDocument();
		expect(
			screen.getByText("What is the capital of France?"),
		).toBeInTheDocument();
		expect(screen.getByText("Paris")).toBeInTheDocument();
	});

	it("Should show the tool's result markdown when the approved call ran", () => {
		// Arrange

		// Act

		renderCard("approved", createCardCall, vi.fn(), "Created **the card**");

		// Assert

		expect(screen.getByText("the card").tagName).toBe("STRONG");
	});

	it("Should resolve the call and report its new status when Approve is clicked", async () => {
		// Arrange

		vi.mocked(resolveToolApproval).mockResolvedValue(
			resolvedMessage("approved"),
		);
		const onResolved = renderCard("pending");

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Approve" }));

		// Assert

		await waitFor(() =>
			expect(onResolved).toHaveBeenCalledWith("m-1", {
				status: "approved",
				resultMarkdown: "Created **the card**",
			}),
		);
		expect(resolveToolApproval).toHaveBeenCalledWith({
			messageId: "m-1",
			decision: { type: "approve" },
		});
	});

	it("Should offer only to undo when the call was rejected", () => {
		// Arrange

		// Act

		renderCard("rejected");

		// Assert

		expect(screen.getByText("Rejected")).toBeInTheDocument();
		expect(
			screen.getAllByRole("button").map(button => button.ariaLabel),
		).toEqual(["Undo rejection"]);
	});

	it("Should offer nothing to press when the call was approved", () => {
		// Arrange

		// Act

		renderCard("approved");

		// Assert

		expect(screen.getByText("Approved")).toBeInTheDocument();
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
	});

	it("Should have the call await approval again when its rejection is undone", async () => {
		// Arrange

		vi.mocked(resolveToolApproval).mockResolvedValue(
			resolvedMessage("pending"),
		);
		const onResolved = renderCard("rejected");

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Undo rejection" }));

		// Assert

		await waitFor(() =>
			expect(onResolved).toHaveBeenCalledWith(
				"m-1",
				expect.objectContaining({ status: "pending" }),
			),
		);
		expect(resolveToolApproval).toHaveBeenCalledWith({
			messageId: "m-1",
			decision: { type: "undoRejection" },
		});
	});

	it("Should only grey its buttons out when a decision takes long", async () => {
		// Arrange

		vi.useFakeTimers();
		onTestFinished(() => void vi.useRealTimers());
		vi.mocked(resolveToolApproval).mockReturnValue(
			new Promise(() => undefined),
		);
		renderCard("pending");
		const more = screen.getByRole("button", { name: "More actions" });
		const reject = screen.getByRole("button", { name: "Reject" });

		// Act

		fireEvent.click(reject);
		fireEvent.click(reject);
		const disabledAtOnce = more.matches(":disabled");
		await act(() => vi.advanceTimersByTimeAsync(1000));

		// Assert

		expect(disabledAtOnce).toBe(false);
		expect(more).toBeDisabled();
		expect(reject).toBeDisabled();
		expect(resolveToolApproval).toHaveBeenCalledOnce();
	});

	it("Should approve with the edited arguments when a field was changed", async () => {
		// Arrange

		vi.mocked(resolveToolApproval).mockResolvedValue(
			resolvedMessage("approved"),
		);
		renderCard("pending");

		// Act

		openMenuItem("Edit");
		fireEvent.change(screen.getByLabelText("Back"), {
			target: { value: "Paris, since 987" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Approve edited" }));

		// Assert

		await waitFor(() =>
			expect(resolveToolApproval).toHaveBeenCalledWith({
				messageId: "m-1",
				decision: {
					type: "approve",
					arguments: {
						front: "What is the capital of France?",
						back: "Paris, since 987",
					},
				},
			}),
		);
	});

	it("Should only swap the texts for fields when Edit is clicked", () => {
		// Arrange

		renderCard("pending");

		// Act

		openMenuItem("Edit");

		// Assert

		for (const text of ["Rewrite it as:", "Front", "Back", "A note"])
			expect(screen.getByText(text)).toBeInTheDocument();
		expect(screen.getAllByRole("textbox")).toHaveLength(2);
		expect(screen.getByLabelText("Front")).toHaveValue(
			"What is the capital of France?",
		);
		expect(screen.getByLabelText("Back")).toHaveValue("Paris");
	});

	it("Should keep what was edited when approving it fails", async () => {
		// Arrange

		vi.mocked(resolveToolApproval).mockRejectedValue("Needs text");
		renderCard("pending");

		// Act

		openMenuItem("Edit");
		fireEvent.change(screen.getByLabelText("Back"), {
			target: { value: "" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Approve edited" }));

		// Assert

		expect(await screen.findByText("Needs text")).toBeInTheDocument();
		expect(screen.getByLabelText("Back")).toHaveValue("");
	});

	it("Should not offer editing when the call has no text", () => {
		// Arrange

		// Act

		renderWithProviders(
			<ToolApprovalCard
				messageId="m-1"
				toolCall={{ ...createCardCall, arguments: {} }}
				status="pending"
				markdown="Finish it"
			/>,
		);

		// Assert

		expect(
			screen.queryByRole("button", { name: "More actions" }),
		).not.toBeInTheDocument();
	});

	it("Should reject and send the reason with the call's element when asked for changes", async () => {
		// Arrange

		const element = { type: "extract", id: "extract-1" } as const;
		vi.mocked(resolveToolApproval).mockResolvedValue({
			...resolvedMessage("rejected"),
			approvalOpenElement: element,
		});
		const onAskForChanges = vi.fn();
		renderWithProviders(
			<ToolApprovalCard
				messageId="m-1"
				toolCall={createCardCall}
				status="pending"
				markdown={createCardMarkdown}
				onAskForChanges={onAskForChanges}
			/>,
		);

		// Act

		openMenuItem("Reject and say what to change");
		fireEvent.change(screen.getByLabelText("What should change?"), {
			target: { value: " Make it shorter " },
		});
		fireEvent.click(
			screen.getByRole("button", { name: "Reject and send" }),
		);

		// Assert

		await waitFor(() =>
			expect(onAskForChanges).toHaveBeenCalledWith(
				"Make it shorter",
				element,
			),
		);
		expect(resolveToolApproval).toHaveBeenCalledWith({
			messageId: "m-1",
			decision: { type: "reject", reason: "Make it shorter" },
		});
	});

	it("Should show the error inline when resolving fails", async () => {
		// Arrange

		vi.mocked(resolveToolApproval).mockRejectedValue("Failed to run");
		const onResolved = renderCard("pending");

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Reject" }));

		// Assert

		expect(await screen.findByText("Failed to run")).toBeInTheDocument();
		expect(onResolved).not.toHaveBeenCalled();
	});

	it.each([
		["approved", "Approved"],
		["rejected", "Rejected"],
	] as const)(
		"Should show a status badge instead of the buttons when %s",
		(status, label) => {
			// Arrange

			// Act

			renderCard(status);

			// Assert

			expect(screen.getByText(label)).toBeInTheDocument();
			expect(screen.getByText("Paris")).toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: "Approve" }),
			).not.toBeInTheDocument();
		},
	);

	it("Should approve the edit when Enter is pressed, but not with Shift", async () => {
		// Arrange

		vi.mocked(resolveToolApproval).mockResolvedValue(
			resolvedMessage("approved"),
		);
		renderCard("pending");
		openMenuItem("Edit");
		const back = screen.getByLabelText("Back");
		fireEvent.change(back, { target: { value: "Lyon" } });

		// Act

		fireEvent.keyDown(back, { key: "Enter", shiftKey: true });
		const callsAfterShift =
			vi.mocked(resolveToolApproval).mock.calls.length;
		fireEvent.keyDown(back, { key: "Enter" });

		// Assert

		expect(callsAfterShift).toBe(0);
		await waitFor(() =>
			expect(resolveToolApproval).toHaveBeenCalledExactlyOnceWith({
				messageId: "m-1",
				decision: {
					type: "approve",
					arguments: {
						front: "What is the capital of France?",
						back: "Lyon",
					},
				},
			}),
		);
	});

	it("Should reject on Enter only once there's a reason when asked for changes", async () => {
		// Arrange

		vi.mocked(resolveToolApproval).mockResolvedValue(
			resolvedMessage("rejected"),
		);
		renderWithProviders(
			<ToolApprovalCard
				messageId="m-1"
				toolCall={createCardCall}
				status="pending"
				markdown={createCardMarkdown}
				onAskForChanges={vi.fn()}
			/>,
		);
		openMenuItem("Reject and say what to change");
		const reason = screen.getByLabelText("What should change?");

		// Act

		fireEvent.keyDown(reason, { key: "Enter" });
		const callsWhenBlank = vi.mocked(resolveToolApproval).mock.calls.length;
		fireEvent.change(reason, { target: { value: "Shorter" } });
		fireEvent.keyDown(reason, { key: "Enter" });

		// Assert

		expect(callsWhenBlank).toBe(0);
		await waitFor(() =>
			expect(resolveToolApproval).toHaveBeenCalledExactlyOnceWith({
				messageId: "m-1",
				decision: { type: "reject", reason: "Shorter" },
			}),
		);
	});
});
