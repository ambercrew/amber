import { describe, expect, it } from "vitest";
import MessageDto from "../../../../api/aiIntegration/dto/messageDto";
import { buildDisplayMessages } from "../../../../features/Ai/utils/buildDisplayMessages";

function rejectedCard(
	id: string,
	front: string,
	rejectedAt?: string,
): MessageDto {
	return {
		id,
		createdDate: "2026-01-01T10:00:00Z",
		chatId: "chat-1",
		content: {
			type: "toolCall",
			value: {
				id: `call-${id}`,
				name: "create_card",
				arguments: { front, back: "A" },
				approval: {
					context: null,
					status: "rejected",
					rejectionReason: "Shorter",
					rejectedAt,
				},
			},
		},
		contextSnippets: [],
		pictures: [],
		approvalMarkdown: `<approval-field data-label="Front" data-name="front">${front}</approval-field>`,
	};
}

function prompt(id: string, value: string, createdDate: string): MessageDto {
	return {
		id,
		createdDate,
		chatId: "chat-1",
		content: { type: "human", value },
		contextSnippets: [],
		pictures: [],
	};
}

describe("linkRejectedCalls", () => {
	it("Should link each message to the call rejected with it when calls share a reason", () => {
		// Arrange

		const persisted = [
			rejectedCard("1", "First", "2026-01-01T10:05:00.700Z"),
			rejectedCard("2", "Second", "2026-01-01T10:01:00.700Z"),
			prompt("3", "Shorter", "2026-01-01T10:01:00Z"),
		];

		// Act

		const actual = buildDisplayMessages(persisted, "Shorter", null);

		// Assert

		expect(actual.slice(2).map(m => m.rejectedCall)).toEqual([
			{ messageId: "2", toolName: "create_card", text: "Second" },
			{ messageId: "1", toolName: "create_card", text: "First" },
		]);
	});

	it("Should link the message when the call was rejected before the time was saved", () => {
		// Arrange

		const persisted = [
			rejectedCard("1", "First"),
			prompt("2", "Shorter", "2026-01-01T10:01:00Z"),
		];

		// Act

		const actual = buildDisplayMessages(persisted, null, null);

		// Assert

		expect(actual[1].rejectedCall?.messageId).toBe("1");
	});

	it("Should link nothing when the message isn't the reason or repeats one already sent", () => {
		// Arrange

		const persisted = [
			rejectedCard("1", "First"),
			prompt("2", "Something else", "2026-01-01T10:01:00Z"),
			prompt("3", "Shorter", "2026-01-01T10:02:00Z"),
			prompt("4", "Shorter", "2026-01-01T10:03:00Z"),
		];

		// Act

		const actual = buildDisplayMessages(persisted, null, null);

		// Assert

		expect(actual.slice(1).map(m => m.rejectedCall?.messageId)).toEqual([
			undefined,
			"1",
			undefined,
		]);
	});
});
