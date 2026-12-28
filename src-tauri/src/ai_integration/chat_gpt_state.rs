use tokio::sync::{Mutex, MutexGuard, Notify};

/// The ChatGPT account's sign-in, shared by everything using it.
#[derive(Default)]
pub struct ChatGptState {
    /// Lets one task at a time change the account, as a refresh token works only once.
    account_lock: Mutex<()>,
    sign_in_cancelled: Notify,
}

impl ChatGptState {
    pub(in crate::ai_integration) async fn lock_account(&self) -> MutexGuard<'_, ()> {
        self.account_lock.lock().await
    }

    /// Ends the sign-ins waiting for the browser.
    pub fn cancel_sign_in(&self) {
        self.sign_in_cancelled.notify_waiters();
    }

    pub(in crate::ai_integration) async fn sign_in_cancelled(&self) {
        self.sign_in_cancelled.notified().await;
    }
}
