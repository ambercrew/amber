import { createElement } from "react";
import { notifications } from "@mantine/notifications";
import { isSignedIn as isSignedInApi } from "../../api/backend/api/authApi";
import { UserInformationDto } from "../../api/backend/dto/userInformationDto";
import SessionEndedMessage from "../../features/Auth/components/SessionEndedMessage";
import { openAuthModal } from "../app/appReducer";
import { AppDispatch, RootState } from "../store";
import { setSessionEnded } from "./userReducer";
import {
	selectIsSessionEnded,
	selectIsSignedIn,
	selectUserInformation,
} from "./userSelectors";

const SESSION_ENDED_NOTIFICATION_ID = "session-ended";

/** Hides the sign-in-again notice, e.g. once the user signed in. */
export function hideSessionEndedNotice() {
	notifications.hide(SESSION_ENDED_NOTIFICATION_ID);
}

/**
 * Marks the session ended, keeping `userInformation` to show whose it was, and asks the user to sign
 * in again, once however many callers find it ended. The settings profile, and so the database, stay.
 */
export function sessionEnded(userInformation: UserInformationDto | null) {
	return function (dispatch: AppDispatch, getState: () => RootState): void {
		if (selectIsSessionEnded(getState())) return;
		dispatch(setSessionEnded(userInformation));
		notifications.show({
			id: SESSION_ENDED_NOTIFICATION_ID,
			title: "Signed out",
			color: "yellow",
			autoClose: false,
			message: createElement(SessionEndedMessage, {
				onSignIn: () => {
					hideSessionEndedNotice();
					dispatch(openAuthModal("sign-in"));
				},
			}),
		});
	};
}

/**
 * After a failed backend call: when the backend ended the session, its tokens are gone, so the session
 * is marked ended. Resolves whether it ended.
 */
export function endSessionIfRejected() {
	return async function (
		dispatch: AppDispatch,
		getState: () => RootState,
	): Promise<boolean> {
		if (selectIsSessionEnded(getState())) return true;
		if (!selectIsSignedIn(getState())) return false;
		try {
			if (await isSignedInApi()) return false;
		} catch {
			return false;
		}

		dispatch(sessionEnded(selectUserInformation(getState())));
		return true;
	};
}
