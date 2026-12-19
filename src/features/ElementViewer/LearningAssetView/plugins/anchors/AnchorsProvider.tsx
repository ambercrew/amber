import {
	PropsWithChildren,
	useEffect,
	useEffectEvent,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	NavigationType,
	useLocation,
	useNavigate,
	useNavigationType,
} from "react-router";
import { notifications } from "@mantine/notifications";
import type { LexicalEditor } from "lexical";
import { findLearningAssetAnchor } from "../../../../../api/elements/api/elementsApi";
import { AnchorNavigatorContext } from "../../../../../components/Editor/plugins/AnchorPlugin/anchorNavigatorContext";
import {
	$findAnchoredBlock,
	$topLevelIndexOf,
} from "../../../../../components/Editor/plugins/AnchorPlugin/anchorState";
import useApi from "../../../../../hooks/useApi";
import { ReadingPosition } from "../../../../../types/elements/readingPosition";
import useAppDispatch from "../../../../../hooks/useAppDispatch";
import useAppSelector from "../../../../../hooks/useAppSelector";
import { linkHistoryPositionSaved } from "../../../../../stores/linkHistory/linkHistoryReducer";
import { selectLinkHistoryPosition } from "../../../../../stores/linkHistory/linkHistorySelectors";
import { ViewPosition } from "../../../../../types/elements/viewPosition";
import { landOnViewPosition } from "../../core/viewPosition";
import { useReaderCore } from "../../core/readerCoreContext";
import { AnchorsContext } from "./anchorsContext";
import { landOnAnchor } from "./landOnAnchor";

/**
 * Follows an imported in-document link clicked in a split to its target, in whichever split holds it,
 * as a new history entry, so back and forward return to each spot as it was left.
 */
export default function AnchorsProvider({ children }: PropsWithChildren) {
	const { learningAssetId, navigate, getViewPosition } = useReaderCore();
	const [editors] = useState(() => new Map<number, LexicalEditor>());
	const location = useLocation();
	const navigationType = useNavigationType();
	const routerNavigate = useNavigate();
	const dispatch = useAppDispatch();
	// In Redux, so entries pushed before the asset was left still return to their spots after it reopens.
	const savedHere = useAppSelector(state =>
		selectLinkHistoryPosition(state, location.key),
	);
	const savePosition = (key: string, position: ViewPosition | null) => {
		if (position) dispatch(linkHistoryPositionSaved({ key, position }));
	};
	const shownKeyRef = useRef(location.key);
	const leftByLinkRef = useRef(false);
	// Bumped when the page changes or the view closes, so a lookup answering late doesn't jump.
	const lookupRef = useRef(0);
	useEffect(
		() => () => {
			lookupRef.current += 1;
		},
		[],
	);

	const onLocationChanged = useEffectEvent((key: string) => {
		const leftKey = shownKeyRef.current;
		if (leftKey === key) return;
		shownKeyRef.current = key;
		lookupRef.current += 1;
		// A followed link saved its spot before jumping; any other move hasn't scrolled yet.
		if (!leftByLinkRef.current) savePosition(leftKey, getViewPosition());
		leftByLinkRef.current = false;

		if (navigationType === NavigationType.Pop && savedHere)
			navigate(savedHere.split, landOnViewPosition(savedHere));
	});
	useEffect(() => onLocationChanged(location.key), [location.key]);
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	useEffect(() => {
		if (!errorMessage) return;
		notifications.show({
			message: `Couldn't follow the link. ${errorMessage}`,
			color: "red",
		});
		clearErrorMessage();
	}, [errorMessage, clearErrorMessage]);

	const goToAnchor = (anchor: string) => {
		const go = ({ split, block }: ReadingPosition) =>
			navigate(
				split,
				landOnAnchor(anchor, block, () => editors.get(split)),
			);

		const left = getViewPosition();
		const lookup = ++lookupRef.current;
		const follow = (position: ReadingPosition) => {
			if (lookup !== lookupRef.current) return;
			savePosition(location.key, left);
			leftByLinkRef.current = true;
			void routerNavigate({
				pathname: location.pathname,
				search: location.search,
			});
			go(position);
		};

		const mounted = findInMountedSplits(editors, anchor);
		if (mounted) {
			follow(mounted);
			return;
		}
		void callApi(() =>
			findLearningAssetAnchor({ learningAssetId, anchor }),
		).then(position => {
			if (position === undefined) return;
			// A mounted split's live editor outranks its stored, maybe stale, content.
			const target =
				position && editors.has(position.split)
					? findInMountedSplits(editors, anchor)
					: position;
			if (target) follow(target);
			else
				notifications.show({
					message: "This link's target isn't in this document.",
				});
		});
	};

	const value = useMemo(
		() => ({
			registerSplit: (seq: number, editor: LexicalEditor) => {
				editors.set(seq, editor);
				return () => {
					if (editors.get(seq) === editor) editors.delete(seq);
				};
			},
		}),
		[editors],
	);
	const navigator = {
		goToAnchor: (anchor: string, editor: LexicalEditor) => {
			if (![...editors.values()].includes(editor)) return false;
			goToAnchor(anchor);
			return true;
		},
	};

	return (
		<AnchorsContext value={value}>
			<AnchorNavigatorContext value={navigator}>
				{children}
			</AnchorNavigatorContext>
		</AnchorsContext>
	);
}

function findInMountedSplits(
	editors: Map<number, LexicalEditor>,
	anchor: string,
): ReadingPosition | null {
	const seqs = [...editors.keys()].sort((a, b) => a - b);
	for (const seq of seqs) {
		const block = editors.get(seq)?.read(() => {
			const node = $findAnchoredBlock(anchor);
			return node && $topLevelIndexOf(node);
		});
		if (block !== null && block !== undefined) return { split: seq, block };
	}
	return null;
}
