import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
	Accordion,
	Button,
	ActionIcon,
	Group,
	Paper,
	Select,
	Stack,
	Text,
	Textarea,
	ThemeIcon,
} from "@mantine/core";
import { getHotkeyHandler, useClickOutside } from "@mantine/hooks";
import {
	ArrowCounterClockwiseIcon,
	ArrowRightIcon,
	CheckIcon,
	XIcon,
} from "@phosphor-icons/react";
import { RecallSectionDto } from "../../../../../api/recall/dto/recallSectionDto";
import AppTooltip from "../../../../../components/AppTooltip/AppTooltip";
import { RecallIcon } from "../../../../../config/icons";
import { SUBMIT_RECALL_SHORTCUT } from "../../../../../config/shortcuts";
import {
	RECALL_COLOR,
	RECALL_ICON_TINT,
	THEME_ICON_GLYPH_SIZE,
} from "./recallToneStyles";
import { useReaderCore, useSplit } from "../../core/readerCoreContext";
import { revealRange } from "../../core/revealRange";
import { useRecallCheckpointsContext } from "./recallCheckpointsContext";
import styles from "./RecallCheckpointCard.module.css";
import RecallFeedbackStep from "./RecallFeedbackStep";
import { showRecallRemovedNotification } from "./recallRemovedNotification";
import {
	cancelAttempt,
	currentAttempt,
	finishAttempt,
	isRecallWritten,
	MIN_RECALL_WORDS,
	RecallCheckpointState,
	setDraft,
	setStatus,
	startAttempt,
} from "./recallState";
import { feedbackSummary } from "./recallTones";
import { useRecallCheckpoint } from "./useRecallCheckpoint";

type Step = "recall" | "feedback";

const ATTEMPT_NAMES = ["First try", "Second try", "Third try"];
// Wide enough for "Second try" and the chevron, in characters so it follows the font size.
const ATTEMPT_SELECT_WIDTH = "15ch";

function attemptName(index: number): string {
	return ATTEMPT_NAMES[index] ?? `Try ${index + 1}`;
}

function clip(text: string): string {
	return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

/** The step a reopened checkpoint starts on: the furthest one it got to that's shown. */
/** Feedback when the viewed try (the latest without `view`) has some to show, else the recall. */
function initialStep(
	state: RecallCheckpointState,
	aiAvailable: boolean,
	view: number | null = null,
): Step {
	const attempt =
		view === null ? currentAttempt(state) : state.attempts[view];
	return aiAvailable && attempt?.feedback ? "feedback" : "recall";
}

interface RecallCheckpointCardProps {
	section: RecallSectionDto;
}

/**
 * After a section: the reader writes down what they remember with the text hidden, then gets AI feedback
 * pointing at the passages to extract. One step is open at a time; earlier tries stay readable through the picker.
 */
export default function RecallCheckpointCard({
	section,
}: RecallCheckpointCardProps) {
	const checkpoint = useRecallCheckpoint(section);
	const { state, update, aiAvailable, pending } = checkpoint;
	const { viewedAttemptOf, setViewedAttempt } = useRecallCheckpointsContext();
	const { navigate, blurText } = useReaderCore();
	const seq = useSplit();

	const [writing, setWriting] = useState(false);
	// The picked try lives in the provider, so the gutter shows its gaps and a remounted card keeps it.
	const view = viewedAttemptOf(section.key);
	const [step, setStep] = useState<Step | null>(() =>
		initialStep(state, aiAvailable, view),
	);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	const last = state.attempts.length - 1;
	const current = state.attempts[last];
	// Leaving the card (or Esc) shows the text again and keeps the draft; buttons inside don't count.
	// Taps only: `touchstart`, the default, also starts a scroll.
	const cardRef = useClickOutside<HTMLElement>(() => {
		if (writing) stopWriting();
	}, ["mousedown", "click"]);
	// A sync can remove or skip the checkpoint mid-recall, leaving no card to stop writing from.
	if (writing && state.status !== "shown") setWriting(false);
	const openStep: Step | null = writing ? "recall" : step;
	// The text hides only while the reader writes, never on its own when a checkpoint reopens.
	const hidden = writing;
	const viewIndex = Math.min(view ?? last, last);
	const viewed = state.attempts[viewIndex];

	const itemRefs = useRef<Partial<Record<Step, HTMLDivElement | null>>>({});
	// Shows an opened step, from its title to the card's buttons, scrolling the least that does.
	const reveal = (of: Step) =>
		navigate(seq, (_root, scrollElement) => {
			const item = itemRefs.current[of];
			const card = cardRef.current;
			if (!item || !card || !scrollElement) return;
			revealRange(
				scrollElement,
				item.getBoundingClientRect().top,
				card.getBoundingClientRect().bottom,
			);
		});
	const revealEvent = useEffectEvent(reveal);

	// A step opened by the reader comes into view, again once it has expanded; one opened on mount doesn't.
	const shownStepRef = useRef(openStep);
	useEffect(() => {
		if (shownStepRef.current === openStep) return;
		shownStepRef.current = openStep;
		if (!openStep) return;
		const frame = requestAnimationFrame(() => revealEvent(openStep));
		return () => cancelAnimationFrame(frame);
	}, [openStep]);

	// Feedback that arrives while the card is still on screen comes into view; a reader who scrolled away stays.
	// Per try, so picking an earlier try that has feedback isn't an arrival.
	const hasFeedback = !!viewed.feedback;
	const shownFeedbackRef = useRef({ index: viewIndex, has: hasFeedback });
	useEffect(() => {
		const previous = shownFeedbackRef.current;
		const arrived =
			hasFeedback && previous.index === viewIndex && !previous.has;
		shownFeedbackRef.current = { index: viewIndex, has: hasFeedback };
		const card = cardRef.current?.getBoundingClientRect();
		if (!arrived || openStep !== "feedback" || !card) return;
		if (card.bottom > 0 && card.top < window.innerHeight)
			revealEvent("feedback");
	}, [hasFeedback, viewIndex, openStep, cardRef]);

	// Starting to write in view, and keeping it there as an on-screen keyboard opens.
	useEffect(() => {
		if (!writing) return;
		const frame = requestAnimationFrame(() => {
			// "Try again" starts writing from its button; a frame on, as the step's panel shows only then.
			const textarea = textareaRef.current;
			if (textarea && document.activeElement !== textarea)
				textarea.focus({ preventScroll: true });
			revealEvent("recall");
		});
		const viewport = window.visualViewport;
		const onResize = () => revealEvent("recall");
		viewport?.addEventListener("resize", onResize);
		return () => {
			cancelAnimationFrame(frame);
			viewport?.removeEventListener("resize", onResize);
		};
	}, [writing]);

	useEffect(() => {
		blurText(section.key, hidden);
	}, [blurText, section.key, hidden]);
	useEffect(
		() => () => blurText(section.key, false),
		[blurText, section.key],
	);

	/** Picks a try to show, `null` (or the latest's index) following the latest as tries are added. */
	function setView(attempt: number | null) {
		setViewedAttempt(section.key, attempt === last ? null : attempt);
	}

	function remove() {
		const previous = state.status;
		update(state => setStatus(state, "removed"));
		showRecallRemovedNotification(section.key, () =>
			update(state => setStatus(state, previous)),
		);
	}

	if (state.status === "removed") return null;

	if (state.status === "skipped")
		return (
			<Paper
				withBorder
				radius="md"
				px="md"
				py="xs"
				// Its margins space it from the text around it, in the room its slot leaves.
				my="xl"
				aria-label={`Recall checkpoint: ${section.heading}`}
				component="section"
				className={styles.card}>
				<Group justify="space-between" wrap="nowrap" gap="sm">
					<Group gap="xs" wrap="nowrap" miw={0}>
						<RecallIcon
							size="1em"
							color="var(--mantine-color-dimmed)"
							style={{ flexShrink: 0 }}
						/>
						<Text size="sm" c="dimmed" truncate>
							Recall skipped · since “{section.heading}”
						</Text>
					</Group>
					<Group gap="xs" wrap="nowrap">
						<Button
							size="compact-sm"
							variant="subtle"
							leftSection={
								<ArrowCounterClockwiseIcon size="1em" />
							}
							onClick={() =>
								update(state => setStatus(state, "shown"))
							}>
							Recall now
						</Button>
						<AppTooltip label="Remove this checkpoint">
							<ActionIcon
								variant="subtle"
								color="gray"
								aria-label="Remove this checkpoint"
								onClick={remove}>
								<XIcon size="50%" />
							</ActionIcon>
						</AppTooltip>
					</Group>
				</Group>
			</Paper>
		);

	function finish() {
		update(finishAttempt);
		setWriting(false);
		setView(null);
		setStep("recall");
	}

	function askFeedback() {
		if (!current.finished) update(finishAttempt);
		setWriting(false);
		setView(null);
		setStep("feedback");
		void checkpoint.askFeedback(last);
	}

	function retry() {
		update(startAttempt);
		setWriting(true);
		setView(null);
		setStep("recall");
	}

	function stopWriting() {
		setWriting(false);
		if (cardRef.current?.contains(document.activeElement))
			(document.activeElement as HTMLElement).blur();
	}

	function cancelCurrentAttempt() {
		update(cancelAttempt);
		setWriting(false);
		setView(null);
		setStep(initialStep(cancelAttempt(state), aiAvailable));
	}

	const hasDraft = isRecallWritten(current.text);
	// Too short a draft, even an empty one, shows its buttons disabled, saying why.
	const tooShort = `Write at least ${MIN_RECALL_WORDS} words first`;
	const canSendFeedback = current.finished || hasDraft;
	// The shortcut runs the forward button: feedback when the AI is on, else "I'm done".
	const submitsToAi = aiAvailable && !current.feedback;
	function submit() {
		if (viewed.finished || !hasDraft) return;
		if (submitsToAi) askFeedback();
		else finish();
	}
	const feedbackOpenable = !hidden && (!!viewed.feedback || pending);
	const recallSummary = writing
		? "Writing, text hidden"
		: !viewed.text.trim()
			? "Not started"
			: viewed.finished
				? `“${clip(viewed.text)}”`
				: "Draft saved";
	const feedbackSummaryText = writing
		? last > 0
			? "Hidden while you try again"
			: "After you're done"
		: pending && !viewed.feedback
			? "Checking…"
			: viewed.feedback
				? feedbackSummary(viewed.feedback)
				: viewed.finished
					? "Not asked yet"
					: "After you're done";
	const summaryOf = (of: Step, text: string) =>
		openStep === of ? null : (
			<Text size="sm" c="dimmed" truncate>
				{text}
			</Text>
		);

	const errorMessage = checkpoint.errorMessage ?? checkpoint.saveError;

	return (
		<Paper
			ref={cardRef}
			className={styles.card}
			withBorder
			radius="md"
			p="md"
			my="xl"
			aria-label={`Recall checkpoint: ${section.heading}`}
			component="section"
			style={{
				borderColor: hidden
					? "var(--mantine-primary-color-filled)"
					: undefined,
			}}
			// Keeps the editor's context menu from opening over the checkpoint.
			onContextMenu={event => event.stopPropagation()}>
			<Stack gap="sm">
				<Group justify="space-between" wrap="nowrap" gap="sm">
					<Group gap="sm" wrap="nowrap" miw={0}>
						<ThemeIcon
							variant="light"
							size="lg"
							radius="xl"
							color={RECALL_COLOR}
							style={RECALL_ICON_TINT}>
							<RecallIcon size={THEME_ICON_GLYPH_SIZE} />
						</ThemeIcon>
						<Stack gap={0} miw={0}>
							<Text fw={600}>
								What do you remember from what you just read?
							</Text>
							<Text size="xs" c="dimmed" truncate>
								Everything since “{section.heading}”, in your
								own words, in any order
							</Text>
						</Stack>
					</Group>
					<Group gap="xs" wrap="nowrap">
						{state.attempts.length > 1 && (
							<Select
								aria-label="Try"
								w={ATTEMPT_SELECT_WIDTH}
								allowDeselect={false}
								// Locked to the current try while the text is hidden, as earlier ones hold answers.
								disabled={hidden}
								value={String(viewIndex)}
								onChange={value =>
									value !== null && setView(Number(value))
								}
								data={state.attempts.map((_, index) => ({
									value: String(index),
									label: attemptName(index),
								}))}
							/>
						)}
						{state.attempts.length === 1 && !current.finished && (
							<Button
								size="sm"
								variant="subtle"
								color="gray"
								onClick={() => {
									setWriting(false);
									update(state =>
										setStatus(state, "skipped"),
									);
								}}>
								Skip
							</Button>
						)}
					</Group>
				</Group>

				<Accordion
					value={openStep}
					onChange={value => setStep(value as Step | null)}
					variant="contained"
					chevronPosition="right">
					<Accordion.Item
						value="recall"
						ref={element => {
							itemRefs.current.recall = element;
						}}>
						<Accordion.Control disabled={writing}>
							<Group gap="sm" wrap="nowrap" align="baseline">
								<Text fw={500} style={{ flexShrink: 0 }}>
									Your recall
								</Text>
								{summaryOf("recall", recallSummary)}
							</Group>
						</Accordion.Control>
						<Accordion.Panel
							onTransitionEnd={() =>
								openStep === "recall" && reveal("recall")
							}>
							<Textarea
								aria-label={`What you remember of ${section.heading}`}
								placeholder={
									last > 0
										? "Write it all again from memory, including what you missed."
										: "Click here and the text hides. Write down everything you remember."
								}
								autosize
								minRows={4}
								ref={textareaRef}
								value={viewed.text}
								// A finished try is kept as written, as its feedback was given on it.
								readOnly={viewed.finished}
								onFocus={() => {
									if (!viewed.finished) setWriting(true);
								}}
								onKeyDown={getHotkeyHandler([
									["Escape", stopWriting],
									[SUBMIT_RECALL_SHORTCUT, submit],
								])}
								onChange={event => {
									const text = event.currentTarget.value;
									update(
										state => setDraft(state, text),
										"soon",
									);
								}}
							/>
						</Accordion.Panel>
					</Accordion.Item>

					{aiAvailable && (
						<Accordion.Item
							value="feedback"
							ref={element => {
								itemRefs.current.feedback = element;
							}}>
							<Accordion.Control disabled={!feedbackOpenable}>
								<Group gap="sm" wrap="nowrap" align="baseline">
									<Text fw={500} style={{ flexShrink: 0 }}>
										AI feedback
									</Text>
									{summaryOf("feedback", feedbackSummaryText)}
								</Group>
							</Accordion.Control>
							<Accordion.Panel
								onTransitionEnd={() =>
									openStep === "feedback" &&
									reveal("feedback")
								}>
								<RecallFeedbackStep
									checkpoint={checkpoint}
									feedback={viewed.feedback}
								/>
							</Accordion.Panel>
						</Accordion.Item>
					)}
				</Accordion>

				{errorMessage && (
					<Text size="xs" c="red">
						{errorMessage}
					</Text>
				)}
				<Group justify="flex-end" gap="xs">
					{!current.finished && last > 0 && (
						<Button
							variant="subtle"
							color="gray"
							leftSection={<XIcon size="1em" />}
							onClick={cancelCurrentAttempt}>
							Cancel try
						</Button>
					)}
					{!viewed.finished && (
						<AppTooltip
							label={hasDraft ? "Finish this try" : tooShort}
							shortcut={
								hasDraft && !submitsToAi
									? SUBMIT_RECALL_SHORTCUT
									: undefined
							}>
							{/* data-disabled rather than disabled, so the tooltip still shows its reason */}
							<Button
								variant="default"
								leftSection={<CheckIcon size="1em" />}
								data-disabled={!hasDraft || undefined}
								aria-disabled={!hasDraft}
								onClick={() => hasDraft && finish()}>
								I&apos;m done
							</Button>
						</AppTooltip>
					)}
					{current.finished && !hidden && (
						<Button
							variant="default"
							leftSection={
								<ArrowCounterClockwiseIcon size="1em" />
							}
							onClick={retry}>
							Try again
						</Button>
					)}
					{aiAvailable && !current.feedback && (
						<AppTooltip
							label={
								current.finished
									? "Get AI feedback on this try"
									: hasDraft
										? "Finish this try and get AI feedback on it"
										: tooShort
							}
							shortcut={
								!current.finished && hasDraft
									? SUBMIT_RECALL_SHORTCUT
									: undefined
							}>
							<Button
								rightSection={<ArrowRightIcon size="1em" />}
								loading={pending}
								data-disabled={!canSendFeedback || undefined}
								aria-disabled={!canSendFeedback}
								onClick={() =>
									canSendFeedback && askFeedback()
								}>
								Next: AI feedback
							</Button>
						</AppTooltip>
					)}
				</Group>
			</Stack>
		</Paper>
	);
}
