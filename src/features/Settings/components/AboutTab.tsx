import { useEffect, useState } from "react";
import { Badge, Button, Group, Stack, Text } from "@mantine/core";
import {
	BugReportIcon,
	DiscordIcon,
	GithubIcon,
	WebsiteIcon,
} from "../../../config/icons";
import { NEW_ISSUE_URL } from "../../../config/constants";
import { openUrl } from "@tauri-apps/plugin-opener";
import { getAppVersion } from "../../../utils/tauriUtils";

const WEBSITE_URL = "https://amberapp.dev/";
const GITHUB_URL = "https://github.com/ambercrew/amber";
const DISCORD_URL = "https://discord.gg/krb7uWTQjt";

function AboutTab() {
	const [version, setVersion] = useState<string | null>(null);

	useEffect(() => {
		void getAppVersion().then(setVersion);
	}, []);

	return (
		<Stack gap="lg" pt="md">
			<Group gap="xs">
				<Text fw={500} size="sm">
					Version
				</Text>
				<Badge variant="light">{version ?? "…"}</Badge>
			</Group>

			<Stack gap="xs">
				<Text size="sm">Feedback</Text>
				<Button
					variant="default"
					leftSection={<BugReportIcon />}
					onClick={() => void openUrl(NEW_ISSUE_URL)}>
					Send feedback
				</Button>
			</Stack>

			<Stack gap="xs">
				<Text fw={500} size="sm">
					Community
				</Text>
				<Group gap="sm">
					<Button
						variant="default"
						leftSection={<WebsiteIcon />}
						onClick={() => void openUrl(WEBSITE_URL)}>
						Website
					</Button>
					<Button
						variant="default"
						leftSection={<DiscordIcon />}
						onClick={() => void openUrl(DISCORD_URL)}>
						Discord
					</Button>
					<Button
						variant="default"
						leftSection={<GithubIcon />}
						onClick={() => void openUrl(GITHUB_URL)}>
						GitHub
					</Button>
				</Group>
			</Stack>
		</Stack>
	);
}

export default AboutTab;
