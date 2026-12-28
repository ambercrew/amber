use std::io;
use std::path::Path;
use std::time::Duration;

use tokio::process::{Child, Command};
use tokio::time::timeout;

use crate::ai_integration::clients::local_apps::run_directory::RunDirectory;

const CLEANUP_TIMEOUT: Duration = Duration::from_secs(20);

/// An app's process and its folder, which are ended and removed together once this is dropped.
pub struct Run {
    /// These are taken out only when dropped.
    process: Option<Child>,
    directory: Option<RunDirectory>,
    cleanup: Option<Command>,
}

impl Run {
    pub fn new(process: Child, directory: RunDirectory) -> Self {
        Self {
            process: Some(process),
            directory: Some(directory),
            cleanup: None,
        }
    }

    /// Runs `command` once the process has ended, to remove what it leaves behind.
    pub fn clean_up_with(&mut self, command: Command) {
        self.cleanup = Some(command);
    }

    /// What the process wrote to its errors file.
    pub async fn read_errors(&self) -> String {
        match &self.directory {
            Some(directory) => read_lossy(&directory.errors_file()).await,
            None => String::new(),
        }
    }

    #[cfg(test)]
    pub fn directory(&self) -> &Path {
        self.directory.as_ref().unwrap().path()
    }
}

impl Drop for Run {
    fn drop(&mut self) {
        let (Some(process), Some(directory)) = (self.process.take(), self.directory.take()) else {
            return;
        };
        let cleanup = self.cleanup.take();
        // Without a runtime the app is closing, and `kill_on_drop` ends the process.
        if let Ok(runtime) = tokio::runtime::Handle::try_current() {
            runtime.spawn(async move {
                end(process).await;
                if let Some(command) = cleanup {
                    clean_up(command).await;
                }
                // Only now, as Windows keeps a folder that a running process is in.
                drop(directory);
            });
        }
    }
}

async fn end(mut process: Child) {
    // An npm install is a script that starts the real program, which outlives the script being killed.
    #[cfg(windows)]
    if let Some(id) = process.id() {
        let _ = Command::new("taskkill")
            .args(["/T", "/F", "/PID", &id.to_string()])
            .creation_flags(0x0800_0000)
            .output()
            .await;
    }
    if let Err(error) = process.kill().await {
        log::warn!("Couldn't stop an AI app: {error}");
    }
}

async fn clean_up(mut command: Command) {
    let failure = match timeout(CLEANUP_TIMEOUT, command.kill_on_drop(true).output()).await {
        Ok(Ok(output)) if output.status.success() => return,
        Ok(Ok(output)) => String::from_utf8_lossy(&output.stderr).into_owned(),
        Ok(Err(error)) => error.to_string(),
        Err(_) => io::Error::from(io::ErrorKind::TimedOut).to_string(),
    };
    log::warn!("Couldn't clean up after an AI app: {failure}");
}

async fn read_lossy(path: &Path) -> String {
    let bytes = tokio::fs::read(path).await.unwrap_or_default();
    String::from_utf8_lossy(&bytes).into_owned()
}
