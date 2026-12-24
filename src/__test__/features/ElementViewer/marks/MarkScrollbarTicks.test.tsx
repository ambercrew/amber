import { act, screen } from "@testing-library/react";
import MarkScrollbarTicks from "../../../../features/ElementViewer/marks/MarkScrollbarTicks";
import { MarksContext } from "../../../../features/ElementViewer/marks/marksContext";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

const nextFrame = () =>
	act(
		() =>
			new Promise<void>(resolve => {
				requestAnimationFrame(() => resolve());
			}),
	);

const READ_POINT = { split: 0, block: 1 };

describe("MarkScrollbarTicks", () => {
	it.each([
		{ hidden: true, shown: false },
		{ hidden: false, shown: true },
	])(
		"Should have the ticks measured and shown: $shown when hidden is $hidden",
		async ({ hidden, shown }) => {
			// Arrange

			const container = document.createElement("div");
			document.body.append(container);

			// Act

			renderWithProviders(
				<MarksContext
					value={{
						marks: [{ slot: 1, anchor: { split: 0, block: 2 } }],
						progressOf: () => 0.5,
					}}>
					<MarkScrollbarTicks
						container={container}
						trackTop="0px"
						trackBottom="0px"
						hidden={hidden}
						readPoint={{ split: 0, block: 1 }}
					/>
				</MarksContext>,
			);
			await nextFrame();

			// Assert

			const ticks = screen.getAllByRole("button", { hidden: true });
			expect(ticks).toHaveLength(2);
			expect(
				ticks.map(
					tick => getComputedStyle(tick).visibility !== "hidden",
				),
			).toEqual([shown, shown]);
			container.remove();
		},
	);

	it("Should show the ticks at their new places when they stop being hidden", async () => {
		// Arrange

		const container = document.createElement("div");
		document.body.append(container);
		const ticks = (hidden: boolean, progress: number) => (
			<MarksContext value={{ marks: [], progressOf: () => progress }}>
				<MarkScrollbarTicks
					container={container}
					trackTop="0px"
					trackBottom="0px"
					hidden={hidden}
					readPoint={READ_POINT}
				/>
			</MarksContext>
		);
		const { rerender } = renderWithProviders(ticks(true, 0.2));
		await nextFrame();
		const tick = screen.getByRole("button", { hidden: true });

		// Act

		rerender(ticks(false, 0.7));
		const shownBeforeMeasured = getComputedStyle(tick).visibility;
		await nextFrame();

		// Assert

		expect(shownBeforeMeasured).toBe("hidden");
		expect(getComputedStyle(tick).visibility).not.toBe("hidden");
		expect(tick.style.top).toContain("70%");
		container.remove();
	});
});
