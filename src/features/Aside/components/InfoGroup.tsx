import { useEffect } from "react";
import { Collapse, Group, Stack, Text, UnstyledButton } from "@mantine/core";
import DisclosureCaret from "../../../components/DisclosureCaret/DisclosureCaret";
import { FocusTarget } from "../../../hooks/useFocusRequest";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectPendingFocus } from "../../../stores/app/appSelectors";
import { useInfoGroupOpened } from "../hooks/useInfoGroupOpened";

interface InfoGroupProps {
	title: string;
	storageKey: string;
	defaultOpened?: boolean;
	/** The field in it that focus can be requested for, which opens it: a closed group's fields can't answer. */
	focusTarget?: FocusTarget;
	children: React.ReactNode;
}

function InfoGroup({
	title,
	storageKey,
	defaultOpened = true,
	focusTarget,
	children,
}: InfoGroupProps) {
	const [opened, setOpened] = useInfoGroupOpened(storageKey, defaultOpened);
	const pendingFocus = useAppSelector(selectPendingFocus);
	const requested = pendingFocus !== null && pendingFocus === focusTarget;

	useEffect(() => {
		if (requested) setOpened(true);
	}, [requested, setOpened]);

	return (
		<Stack gap="sm">
			<UnstyledButton onClick={() => setOpened(o => !o)}>
				<Group gap="xs">
					<DisclosureCaret opened={opened} size={14} />
					<Text size="sm" fw={600}>
						{title}
					</Text>
				</Group>
			</UnstyledButton>
			<Collapse expanded={opened}>
				<Stack gap="sm">{children}</Stack>
			</Collapse>
		</Stack>
	);
}

export default InfoGroup;
