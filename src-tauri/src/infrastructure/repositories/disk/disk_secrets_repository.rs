use std::{collections::HashMap, path::PathBuf};

use async_trait::async_trait;
use tokio::{fs, io::AsyncWriteExt, sync::Mutex};

use crate::{
    infrastructure::value_objects::app_data_directory::AppDataDirectory,
    secrets::repositories::secrets_repository::{SecretsRepository, SecretsRepositoryError},
};

#[cfg(not(debug_assertions))]
const SECRETS_FILE_NAME: &str = ".secrets";
#[cfg(debug_assertions)]
const SECRETS_FILE_NAME: &str = ".dev.secrets";

pub struct DiskSecretsRepository {
    path: PathBuf,
    /// Serializes reads and read-modify-writes: concurrent saves would drop each other's keys, and on
    /// Windows a rename over a file being read fails.
    lock: Mutex<()>,
}

impl DiskSecretsRepository {
    pub fn new(app_data_directory: &AppDataDirectory) -> Self {
        Self {
            path: app_data_directory.get_path().join(SECRETS_FILE_NAME),
            lock: Mutex::new(()),
        }
    }

    async fn read_all(&self) -> HashMap<String, String> {
        fs::read_to_string(&self.path)
            .await
            .ok()
            .and_then(|c| serde_json::from_str(&c).ok())
            .unwrap_or_default()
    }

    async fn write_all(&self, map: &HashMap<String, String>) -> Result<(), std::io::Error> {
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent).await?;
        }
        // Written and synced beside the file, then renamed over it, so a crash or power cut
        // mid-write leaves the old secrets rather than a truncated file that loses all of them.
        let temp_path = self.path.with_extension("tmp");
        let mut options = fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        // Only the user may read it. On Windows, the app data directory already sees to that.
        #[cfg(unix)]
        options.mode(0o600);
        let mut file = options.open(&temp_path).await?;
        file.write_all(serde_json::to_string(map).unwrap().as_bytes())
            .await?;
        file.sync_all().await?;
        drop(file);
        fs::rename(&temp_path, &self.path).await
    }
}

#[async_trait]
impl SecretsRepository for DiskSecretsRepository {
    async fn get_secret(&self, key: &str) -> Option<String> {
        let _guard = self.lock.lock().await;
        self.read_all().await.remove(key)
    }

    async fn set_secret(&self, key: &str, value: &str) -> Result<(), SecretsRepositoryError> {
        self.set_secrets(&[(key, value)]).await
    }

    async fn set_secrets(&self, entries: &[(&str, &str)]) -> Result<(), SecretsRepositoryError> {
        let _guard = self.lock.lock().await;
        let mut map = self.read_all().await;
        for (key, value) in entries {
            map.insert(key.to_string(), value.to_string());
        }
        self.write_all(&map)
            .await
            .map_err(|e| SecretsRepositoryError::CannotSave(Box::new(e)))
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use crate::test_utils::create_temp_directory;

    use super::*;

    #[tokio::test]
    async fn set_secret_new_key_persisted_to_disk() {
        // Arrange

        let dir = AppDataDirectory::new(create_temp_directory().await);
        let repo = DiskSecretsRepository::new(&dir);

        // Act

        repo.set_secret("my-key", "my-value").await.unwrap();

        // Assert

        let repo2 = DiskSecretsRepository::new(&dir);
        assert_eq!(
            repo2.get_secret("my-key").await.as_deref(),
            Some("my-value")
        );
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn set_secret_new_file_readable_by_its_owner_only() {
        use std::os::unix::fs::PermissionsExt;

        // Arrange

        let dir = AppDataDirectory::new(create_temp_directory().await);
        let repo = DiskSecretsRepository::new(&dir);

        // Act

        repo.set_secret("my-key", "my-value").await.unwrap();

        // Assert

        let mode = std::fs::metadata(&repo.path).unwrap().permissions().mode();
        assert_eq!(0o600, mode & 0o777);
    }

    #[tokio::test]
    async fn set_secret_overwrite_existing_key_returns_new_value() {
        // Arrange

        let dir = AppDataDirectory::new(create_temp_directory().await);
        let repo = DiskSecretsRepository::new(&dir);
        repo.set_secret("key", "old").await.unwrap();

        // Act

        repo.set_secret("key", "new").await.unwrap();

        // Assert

        assert_eq!(repo.get_secret("key").await.as_deref(), Some("new"));
    }

    #[tokio::test]
    async fn set_secrets_multiple_entries_all_persisted_to_disk() {
        // Arrange

        let dir = AppDataDirectory::new(create_temp_directory().await);
        let repo = DiskSecretsRepository::new(&dir);
        repo.set_secret("other", "kept").await.unwrap();

        // Act

        repo.set_secrets(&[("a", "1"), ("b", "2")]).await.unwrap();

        // Assert

        let repo2 = DiskSecretsRepository::new(&dir);
        assert_eq!(repo2.get_secret("a").await.as_deref(), Some("1"));
        assert_eq!(repo2.get_secret("b").await.as_deref(), Some("2"));
        assert_eq!(repo2.get_secret("other").await.as_deref(), Some("kept"));
    }

    #[tokio::test]
    async fn set_secrets_concurrent_saves_all_persisted_to_disk() {
        // Arrange

        let dir = AppDataDirectory::new(create_temp_directory().await);
        let repo = Arc::new(DiskSecretsRepository::new(&dir));

        // Act

        let saves = (0..20).map(|i| {
            let repo = repo.clone();
            tokio::spawn(async move { repo.set_secret(&format!("key-{i}"), "value").await })
        });
        for save in saves.collect::<Vec<_>>() {
            save.await.unwrap().unwrap();
        }

        // Assert

        let repo2 = DiskSecretsRepository::new(&dir);
        for i in 0..20 {
            assert_eq!(
                repo2.get_secret(&format!("key-{i}")).await.as_deref(),
                Some("value")
            );
        }
    }

    #[tokio::test]
    async fn get_secret_missing_key_returns_none() {
        // Arrange

        let dir = AppDataDirectory::new(create_temp_directory().await);
        let repo = DiskSecretsRepository::new(&dir);

        // Act

        let result = repo.get_secret("nonexistent").await;

        // Assert

        assert!(result.is_none());
    }
}
