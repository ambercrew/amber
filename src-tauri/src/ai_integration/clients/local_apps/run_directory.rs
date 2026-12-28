use std::io;
use std::path::{Path, PathBuf};

use tokio::fs;
use uuid::Uuid;

/// An empty folder for the run, so it finds no project of the user's, holding what it's given in files.
pub struct RunDirectory(PathBuf);

impl RunDirectory {
    pub async fn create() -> io::Result<Self> {
        let path = std::env::temp_dir().join(format!("amber-ai-{}", Uuid::new_v4()));
        #[cfg_attr(not(unix), allow(unused_mut))]
        let mut builder = fs::DirBuilder::new();
        // It holds the prompt and the key to Amber's tools.
        #[cfg(unix)]
        builder.mode(0o700);
        builder.create(&path).await?;
        Ok(Self(path))
    }

    pub async fn write(&self, name: &str, content: &str) -> io::Result<PathBuf> {
        let path = self.0.join(name);
        fs::write(&path, content).await?;
        Ok(path)
    }

    pub fn path(&self) -> &Path {
        &self.0
    }

    pub fn errors_file(&self) -> PathBuf {
        self.0.join("errors.txt")
    }
}

impl Drop for RunDirectory {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
