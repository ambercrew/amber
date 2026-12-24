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
});
