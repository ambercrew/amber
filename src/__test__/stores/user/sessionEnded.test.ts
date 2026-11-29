import { cleanNotifications, notificationsStore } from "@mantine/notifications";
import { isSignedIn as isSignedInApi } from "../../../api/backend/api/authApi";
import { UserInformationDto } from "../../../api/backend/dto/userInformationDto";
import { setupStore } from "../../../stores/store";
import { endSessionIfRejected } from "../../../stores/user/sessionEnded";
import { loadUserState } from "../../../stores/user/userActions";
import {
	clearCachedUserInformation,
	saveCachedUserInformation,
} from "../../../stores/user/userInformationCache";
import { setUserInformation } from "../../../stores/user/userReducer";
import {
	selectIsSessionEnded,
	selectIsSignedIn,
	selectUserInformation,
} from "../../../stores/user/userSelectors";

vi.mock("../../../api/backend/api/authApi");

const USER = {
	username: "user",
	isEmailVerified: true,
} as UserInformationDto;

function signedInStore() {
	const store = setupStore();
	store.dispatch(setUserInformation(USER));
	return store;
}

beforeEach(() => {
	cleanNotifications();
});

describe("endSessionIfRejected", () => {
	it("Should mark the session ended, keeping the user's profile, when the backend dropped the tokens", async () => {
		// Arrange

		vi.mocked(isSignedInApi).mockResolvedValue(false);
		const store = signedInStore();

		// Act

		const ended = await store.dispatch(endSessionIfRejected());

		// Assert

		expect(ended).toBe(true);
		expect(selectIsSignedIn(store.getState())).toBe(false);
		expect(selectIsSessionEnded(store.getState())).toBe(true);
		expect(selectUserInformation(store.getState())).toEqual(USER);
		expect(notificationsStore.getState().notifications).toHaveLength(1);
	});

	it("Should keep the user signed in when the tokens are still stored", async () => {
		// Arrange

		vi.mocked(isSignedInApi).mockResolvedValue(true);
		const store = signedInStore();

		// Act

		const ended = await store.dispatch(endSessionIfRejected());

		// Assert

		expect(ended).toBe(false);
		expect(selectIsSignedIn(store.getState())).toBe(true);
		expect(selectIsSessionEnded(store.getState())).toBe(false);
		expect(notificationsStore.getState().notifications).toHaveLength(0);
	});

	it("Should notify once when several failed calls find the session ended", async () => {
		// Arrange

		vi.mocked(isSignedInApi).mockResolvedValue(false);
		const store = signedInStore();

		// Act

		await Promise.all([
			store.dispatch(endSessionIfRejected()),
			store.dispatch(endSessionIfRejected()),
		]);

		// Assert

		expect(notificationsStore.getState().notifications).toHaveLength(1);
	});
});

describe("loadUserState", () => {
	it("Should mark the session ended with the cached profile when no tokens are stored at start", async () => {
		// Arrange

		vi.mocked(isSignedInApi).mockResolvedValue(false);
		saveCachedUserInformation(USER);
		const store = setupStore();

		// Act

		await store.dispatch(loadUserState());

		// Assert

		expect(selectIsSessionEnded(store.getState())).toBe(true);
		expect(selectUserInformation(store.getState())).toEqual(USER);
		expect(notificationsStore.getState().notifications).toHaveLength(1);
	});

	it("Should stay signed out without a notice when no profile is cached", async () => {
		// Arrange

		vi.mocked(isSignedInApi).mockResolvedValue(false);
		clearCachedUserInformation();
		const store = setupStore();

		// Act

		await store.dispatch(loadUserState());

		// Assert

		expect(selectIsSessionEnded(store.getState())).toBe(false);
		expect(notificationsStore.getState().notifications).toHaveLength(0);
	});
});
