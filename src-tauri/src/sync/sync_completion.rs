use tokio::sync::watch;

/// Records that the startup sync has been attempted, failed or not, for work that only avoids it.
pub struct SyncCompletion {
    attempted: watch::Sender<bool>,
}

impl Default for SyncCompletion {
    fn default() -> Self {
        Self {
            attempted: watch::Sender::new(false),
        }
    }
}

impl SyncCompletion {
    pub fn mark_attempted(&self) {
        self.attempted.send_replace(true);
    }

    pub async fn wait_attempted(&self) {
        // The sender lives as long as `self`, so the channel can't close.
        let _ = self.attempted.subscribe().wait_for(|done| *done).await;
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    #[tokio::test]
    async fn wait_attempted_after_failed_attempt_returns() {
        // Arrange

        let completion = SyncCompletion::default();

        // Act

        completion.mark_attempted();

        // Assert

        tokio::time::timeout(Duration::from_secs(1), completion.wait_attempted())
            .await
            .expect("an attempt was marked");
    }
}
