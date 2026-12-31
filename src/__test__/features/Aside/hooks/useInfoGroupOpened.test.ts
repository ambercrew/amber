import { renderHook } from "@testing-library/react";
import { useInfoGroupOpened } from "../../../../features/Aside/hooks/useInfoGroupOpened";

describe("useInfoGroupOpened", () => {
	it("Should be open from its first render when it was left open", () => {
		// Arrange

		window.localStorage.setItem(
			"element-info-panel.origin.opened",
			JSON.stringify(true),
		);
		const rendered: boolean[] = [];

		// Act

		renderHook(() => {
			const [opened] = useInfoGroupOpened("origin", false);
			rendered.push(opened);
		});

		// Assert

		expect(new Set(rendered)).toEqual(new Set([true]));
	});
});
