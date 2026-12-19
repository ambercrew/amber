import { use, useEffect } from "react";
import { act, waitFor } from "@testing-library/react";
import type { LexicalEditor } from "lexical";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { NavigateFunction, useNavigate } from "react-router";
import AnchorsProvider from "../../../../../../features/ElementViewer/LearningAssetView/plugins/anchors/AnchorsProvider";
import AnchorsSplitPlugin from "../../../../../../features/ElementViewer/LearningAssetView/plugins/anchors/AnchorsSplitPlugin";
import {
	ReaderCore,
	ReaderCoreContext,
	SplitContext,
} from "../../../../../../features/ElementViewer/LearningAssetView/core/readerCoreContext";
import ElementEditor from "../../../../../../features/ElementViewer/components/ElementEditor";
import { htmlToLexicalJson } from "../../../../../../components/Editor/lexicalJsonConversion";
import { findLearningAssetAnchor } from "../../../../../../api/elements/api/elementsApi";
import {
	AnchorNavigator,
	AnchorNavigatorContext,
} from "../../../../../../components/Editor/plugins/AnchorPlugin/anchorNavigatorContext";
import { renderWithProviders } from "../../../../../test-utils/renderWithProviders";
import { ViewPosition } from "../../../../../../types/elements/viewPosition";
import { ReadingPosition } from "../../../../../../types/elements/readingPosition";

vi.mock(import("../../../../../../api/elements/api/elementsApi"));
// Names the landing's block, so a test can tell where it lands.
vi.mock(
	"../../../../../../features/ElementViewer/LearningAssetView/plugins/anchors/landOnAnchor",
	() => ({
		landOnAnchor: (_anchor: string, block: number) => `block ${block}`,
	}),
);
vi.mock(
	"../../../../../../features/ElementViewer/LearningAssetView/core/viewPosition",
	() => ({
		landOnViewPosition: ({ block, offset }: ViewPosition) =>
			`view ${block}+${offset}`,
	}),
);
vi.mock("../../../../../../managers/closeRequestedEventManager", () => ({
	defaultCloseRequestedEventManager: {
		addHandler: vi.fn(),
		removeHandler: vi.fn(),
	},
}));

const ANCHORED = htmlToLexicalJson(
	'<p>Intro</p><p>More</p><h2><amber-anchor data-anchor="methods">Methods</amber-anchor></h2>',
);
const PLAIN = htmlToLexicalJson("<p>Intro</p>");

interface Probe {
	navigator: AnchorNavigator | null;
	editor: LexicalEditor | null;
	routerNavigate: NavigateFunction | null;
}

// Hands the test the navigator, the editor a link would be clicked in and the router's history.
function ProbePlugin({ onProbe }: { onProbe: (probe: Probe) => void }) {
	const navigator = use(AnchorNavigatorContext);
	const [editor] = useLexicalComposerContext();
	const routerNavigate = useNavigate();
	useEffect(
		() => onProbe({ navigator, editor, routerNavigate }),
		[onProbe, navigator, editor, routerNavigate],
	);
	return null;
}

function renderProvider(
	content: string,
	{
		seq,
		isSplit = true,
		...options
	}: { seq: number; isSplit?: boolean } & Parameters<
		typeof renderWithProviders
	>[1],
) {
	const navigate = vi.fn();
	const getViewPosition = vi.fn<() => ViewPosition | null>(() => null);
	const core = {
		learningAssetId: "asset-1",
		navigate,
		getViewPosition,
	} as unknown as ReaderCore;
	let probe: Probe = { navigator: null, editor: null, routerNavigate: null };
	const onProbe = (next: Probe) => {
		probe = next;
	};
	renderWithProviders(
		<ReaderCoreContext value={core}>
			<AnchorsProvider>
				<ElementEditor
					initialContent={content}
					buttons={[]}
					onChange={async () => {}}>
					<SplitContext value={seq}>
						{isSplit && <AnchorsSplitPlugin />}
						<ProbePlugin onProbe={onProbe} />
					</SplitContext>
				</ElementEditor>
			</AnchorsProvider>
		</ReaderCoreContext>,
		options,
	);
	const goToAnchor = (anchor: string) =>
		probe.navigator!.goToAnchor(anchor, probe.editor!);
	const goInHistory = (delta: number) => void probe.routerNavigate!(delta);
	return { navigate, getViewPosition, goToAnchor, goInHistory };
}

describe("AnchorsProvider", () => {
	afterEach(() => vi.clearAllMocks());

	it("Should go to the block in a mounted split without asking the backend when that split holds the anchor", async () => {
		// Arrange

		const { navigate, goToAnchor } = renderProvider(ANCHORED, { seq: 4 });

		// Act

		act(() => {
			goToAnchor("methods");
		});

		// Assert

		await waitFor(() =>
			expect(navigate).toHaveBeenCalledWith(4, "block 2"),
		);
		expect(findLearningAssetAnchor).not.toHaveBeenCalled();
	});

	it("Should go to the stored split's block when no mounted split holds the anchor", async () => {
		// Arrange

		vi.mocked(findLearningAssetAnchor).mockResolvedValue({
			split: 7,
			block: 3,
		});
		const { navigate, goToAnchor } = renderProvider(PLAIN, { seq: 1 });

		// Act

		act(() => {
			goToAnchor("fn:1");
		});

		// Assert

		await waitFor(() =>
			expect(navigate).toHaveBeenCalledWith(7, "block 3"),
		);
		expect(findLearningAssetAnchor).toHaveBeenCalledWith({
			learningAssetId: "asset-1",
			anchor: "fn:1",
		});
	});

	it("Should not move when the anchor isn't in the document", async () => {
		// Arrange

		vi.mocked(findLearningAssetAnchor).mockResolvedValue(null);
		const { navigate, goToAnchor } = renderProvider(PLAIN, { seq: 1 });

		// Act

		await act(async () => {
			goToAnchor("missing");
		});

		// Assert

		expect(findLearningAssetAnchor).toHaveBeenCalled();
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should not move when only the stored content of a mounted split still holds the anchor", async () => {
		// Arrange

		vi.mocked(findLearningAssetAnchor).mockResolvedValue({
			split: 2,
			block: 5,
		});
		const { navigate, goToAnchor } = renderProvider(PLAIN, { seq: 2 });

		// Act

		await act(async () => {
			goToAnchor("methods");
		});

		// Assert

		expect(findLearningAssetAnchor).toHaveBeenCalled();
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should leave the link to its own editor when it's clicked outside a split", () => {
		// Arrange

		const { navigate, goToAnchor } = renderProvider(ANCHORED, {
			seq: 4,
			isSplit: false,
		});

		// Act

		const handled = goToAnchor("methods");

		// Assert

		expect(handled).toBe(false);
		expect(navigate).not.toHaveBeenCalled();
		expect(findLearningAssetAnchor).not.toHaveBeenCalled();
	});

	it("Should return to where the link was followed from when going back", async () => {
		// Arrange

		const { navigate, getViewPosition, goToAnchor, goInHistory } =
			renderProvider(ANCHORED, { seq: 4 });
		getViewPosition.mockReturnValue({ split: 1, block: 7, offset: 12 });
		act(() => {
			goToAnchor("methods");
		});
		await waitFor(() =>
			expect(navigate).toHaveBeenCalledWith(4, "block 2"),
		);

		// Act

		act(() => goInHistory(-1));

		// Assert

		await waitFor(() =>
			expect(navigate).toHaveBeenLastCalledWith(1, "view 7+12"),
		);
	});

	it("Should return to the link's target when going forward again", async () => {
		// Arrange

		const { navigate, getViewPosition, goToAnchor, goInHistory } =
			renderProvider(ANCHORED, { seq: 4 });
		getViewPosition.mockReturnValue({ split: 1, block: 7, offset: 12 });
		act(() => {
			goToAnchor("methods");
		});
		getViewPosition.mockReturnValue({ split: 4, block: 2, offset: 3 });
		act(() => goInHistory(-1));
		await waitFor(() =>
			expect(navigate).toHaveBeenLastCalledWith(1, "view 7+12"),
		);

		// Act

		act(() => goInHistory(1));

		// Assert

		await waitFor(() =>
			expect(navigate).toHaveBeenLastCalledWith(4, "view 2+3"),
		);
	});

	it("Should not jump when the backend answers after the page changed", async () => {
		// Arrange

		let answer: (position: ReadingPosition) => void = () => {};
		vi.mocked(findLearningAssetAnchor).mockReturnValue(
			new Promise(resolve => (answer = resolve)),
		);
		const { navigate, goToAnchor, goInHistory } = renderProvider(PLAIN, {
			seq: 1,
			memoryRouterProps: {
				initialEntries: ["/a", "/b"],
				initialIndex: 1,
			},
		});
		act(() => {
			goToAnchor("fn:1");
		});
		act(() => goInHistory(-1));

		// Act

		await act(async () => answer({ split: 7, block: 3 }));

		// Assert

		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should return to an entry's saved spot when going back to it after the view reopened", async () => {
		// Arrange

		const saved = { split: 2, block: 5, offset: 8 };
		const { navigate, goInHistory } = renderProvider(PLAIN, {
			seq: 1,
			// The first entry's key is always "default".
			memoryRouterProps: {
				initialEntries: ["/a", "/a"],
				initialIndex: 1,
			},
			preloadedState: {
				linkHistory: { positions: { default: saved } },
			},
		});

		// Act

		act(() => goInHistory(-1));

		// Assert

		await waitFor(() =>
			expect(navigate).toHaveBeenCalledWith(2, "view 5+8"),
		);
	});
});
