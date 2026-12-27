# What each store asks for

Read in December 2026 from the pages linked. Lengths and sizes are in `scripts/check.mjs`. "The app needs" lists what a listing can't fix: check in the code whether it's there, and tell the user when it isn't.

- [Google Play](#google-play)
- [App Store and Mac App Store](#app-store-and-mac-app-store)
- [Microsoft Store](#microsoft-store)
- [Snap Store](#snap-store)
- [Flathub](#flathub)

## Google Play

[Listing](https://support.google.com/googleplay/android-developer/answer/9859152), [pictures](https://support.google.com/googleplay/android-developer/answer/9866151), [metadata policy](https://support.google.com/googleplay/android-developer/answer/9898842), [app content](https://support.google.com/googleplay/android-developer/answer/9859455)

- The icon fills the whole square, as Play rounds the corners.
- The feature graphic avoids pure white, black and dark gray, and store badges. Its alt text doesn't start with "image of".
- No emoji, all capitals or words such as "best", "new" or "#1" in the name, icon or developer name.

The app needs:

- **A way to report what the AI wrote, without leaving the app** ([policy](https://support.google.com/googleplay/android-developer/answer/13985936)). "Report an AI answer" in the chat's menu opens a GitHub issue in the browser, so it may not be enough.
- **A web page for deleting an account**, besides the button in the app ([rule](https://support.google.com/googleplay/android-developer/answer/13327111)). It's `docs/DELETE_ACCOUNT.md`: keep it in step with the app, the server and the privacy policy.
- The privacy policy linked inside the app too.
- For a personal developer account made after 13 November 2023: [a closed test](https://support.google.com/googleplay/android-developer/answer/14151465) with 12 testers for 14 days in a row before production. `publish.yml` uploads to `alpha`, which is closed testing.

## App Store and Mac App Store

[Screenshots](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/), [fields](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/), [review guidelines](https://developer.apple.com/app-store/review/guidelines/)

- Both share one name, subtitle and privacy policy when they're one app record. The description, keywords and screenshots are per platform.
- Keywords are separated by commas without spaces. Don't repeat words from the name or subtitle, which are searched anyway, or use other apps' names (2.3.7).
- Screenshots show the app in use (2.3.3), and can't be transparent.
- From April 2027 an app built with the iOS 27.1 SDK or later also needs iPhone Duo screenshots, for both of its displays. The page above has the sizes.
- "What's new" is only for updates. Leave the heading out for a first version.

The app needs:

- **An iOS project.** `src-tauri/gen/` has none, so the iPhone and iPad pictures show the frontend at that size, not a tested app. Take them again, and check them against a device, before submitting.
- **A Mac App Store build**, sandboxed and signed for the store. `publish.yml` only makes a notarized `.dmg`.
- **Another sign-in option beside Google** that can hide the user's email, such as Sign in with Apple (4.8).
- **Permission before text goes to an AI provider**, saying which one (5.1.2).
- Account deletion in the app (5.1.1), which it has.

## Microsoft Store

[Listing](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/add-and-edit-store-listing-info), [pictures](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/screenshots-and-images), [policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies)

- The name is one reserved in Partner Center, with nothing descriptive added (10.1.1).
- The description must say that the app uses live generative AI, and so must the submission (11.16).
- Search terms can't be prices or other products' names (10.1.3). Their length and word limits come from the MSI and web app pages, as the MSIX page doesn't give them.
- Every restricted capability in `src-tauri/gen/windows/bundle.config.json` needs a reason in the submission. `tauri-windows-bundle` always adds `runFullTrust`.
- "What's new" stays empty for a first submission.

The app needs:

- A way to report what the AI wrote (11.16), which it has: "Report an AI answer" in the chat's menu.
- The package name from Partner Center in `AppxManifest.xml.template`.
- No `broadFileSystemAccess`, removed as a full-trust app can already read the user's files, and a reviewer would ask why it's there.

## Snap Store

[Listing and pictures](https://forum.snapcraft.io/t/store-listing-and-branding/16397), the old copy of a page that has moved

- The title, summary and description come from `snapcraft.yaml`, and can be changed on the website. Change the file, or the two drift apart.
- The description takes simple Markdown. Pick up to two categories: Education and Productivity.
- Take the screenshots on Linux. The banner is only for being featured.

## Flathub

[Requirements](https://docs.flathub.org/docs/for-app-authors/requirements), [quality guidelines](https://docs.flathub.org/docs/for-app-authors/metainfo-guidelines/quality-guidelines)

**Its rules on AI bind you:**

- The manifest (`flatpak-builder.yaml`) must not contain anything AI wrote or helped write, and saying so doesn't excuse it. **Don't edit it.** Explain what's wrong and let the user write the change.
- Don't open the submission, or write its title, description, commit messages or replies.
- Anything AI wrote in the app or its packaging, the metainfo texts included, has to be disclosed. Remind the user before they submit.

To be featured, which isn't needed to be accepted:

- A summary of 10 to 25 characters, 35 at most, that doesn't use the app's name or words such as "app" or "tool".
- Screenshots of the real window on Linux with its shadow, at 1000 × 700 or smaller, with captions that don't end in a full stop. The mock can't draw the shadow, so these come from the real app.
- Picture links to a tag or commit rather than `main`, a light and a dark brand color, and notes for each release.
