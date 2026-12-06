use std::{path::Path, sync::Arc};

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use tokio::fs;

use crate::{
    common::utils::create_sqlite_pool::create_sqlite_pool_from_location,
    database::database_connection_manager::{
        DatabaseConnectionManager, DatabaseConnectionManagerError,
    },
    infrastructure::value_objects::{db_pool::DbPool, db_transaction::DbTransaction},
    settings::value_objects::database_location::DatabaseLocation,
    sync::bootstrap::register_sync_tables_on_pool,
};

#[derive(ScopeInjectable)]
pub struct SqliteDatabaseConnectionManager {
    pool: Arc<DbPool>,
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl DatabaseConnectionManager for SqliteDatabaseConnectionManager {
    async fn connect_to_database(
        &self,
        database_location: DatabaseLocation,
    ) -> Result<(), DatabaseConnectionManagerError> {
        let (new_pool, new_sync_clock) =
            match create_sqlite_pool_from_location(&database_location).await {
                Err(err) => {
                    return Err(DatabaseConnectionManagerError::ErrorChangingDatabase(err));
                }
                Ok(pool) => pool,
            };

        // Register the new database's tables for change tracking before any scope can reach it, so no
        // write races this one into SQLITE_BUSY and callers needn't remember.
        register_sync_tables_on_pool(&new_pool)
            .await
            .map_err(|err| DatabaseConnectionManagerError::ErrorChangingDatabase(Box::new(err)))?;

        // Commit this scope's transaction on the old pool and reopen it on the new one, as `save_changes` does,
        // so the old pool's connection is released and it can close before its file is moved or deleted.
        {
            let mut guard = self.tx.lock().await;
            let new_tx = new_pool.begin().await.map_err(|err| {
                DatabaseConnectionManagerError::ErrorChangingDatabase(Box::new(err))
            })?;
            let old_tx = std::mem::replace(&mut *guard, new_tx);
            drop(guard);

            old_tx.commit().await.map_err(|err| {
                DatabaseConnectionManagerError::ErrorChangingDatabase(Box::new(err))
            })?;
        }

        let old_pool = self
            .pool
            .set_pool(new_pool, database_location, new_sync_clock)
            .await;
        old_pool.close().await;

        Ok(())
    }

    async fn move_database_to(
        &self,
        new_database_location: DatabaseLocation,
    ) -> Result<(), DatabaseConnectionManagerError> {
        let old_location = self.pool.location().await.get_path().clone();

        self.copy_database_to(new_database_location.get_path())
            .await?;
        self.connect_to_database(new_database_location).await?;

        fs::remove_file(&old_location)
            .await
            .map_err(|err| DatabaseConnectionManagerError::Unknown(Box::new(err)))?;

        Ok(())
    }

    async fn copy_database_to(&self, path: &Path) -> Result<(), DatabaseConnectionManagerError> {
        let pool = self.pool.pool().await;

        if let Some(parent) = path.parent()
            && let Err(err) = fs::create_dir_all(parent).await
        {
            return Err(DatabaseConnectionManagerError::Unknown(Box::new(err)));
        }
        let path = path.to_string_lossy();

        let result = sqlx::query!("VACUUM main INTO $1", path)
            .execute(&*pool)
            .await;

        match result {
            Ok(_) => Ok(()),
            Err(err) => Err(DatabaseConnectionManagerError::Unknown(Box::new(err))),
        }
    }

    async fn disable_foreign_key_constraint_for_current_transaction(
        &self,
    ) -> Result<(), sqlx::Error> {
        log::info!("Disabling foreign key constraint");

        let mut tx = self.tx.lock().await;
        sqlx::query("PRAGMA defer_foreign_keys = ON")
            .execute(tx.as_mut())
            .await?;

        log::info!("Foreign key constraint has been disabled");

        Ok(())
    }

    async fn enable_foreign_key_constraint_for_current_transaction(
        &self,
    ) -> Result<(), sqlx::Error> {
        log::info!("Enabling foreign key constraint");

        let mut tx = self.tx.lock().await;
        sqlx::query("PRAGMA defer_foreign_keys = OFF")
            .execute(tx.as_mut())
            .await?;

        log::info!("Foreign key constraint has been enabled");

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;
    use crate::common::utils::create_sqlite_pool::create_sqlite_pool;
    use crate::database::database_connection_manager::DatabaseConnectionManager;
    use crate::test_utils::create_file_backed_test_injector;

    #[tokio::test]
    async fn connect_to_database_another_connection_writes_meanwhile_connects() {
        // Arrange

        let injector = create_file_backed_test_injector().await;
        let db_pool = injector.singleton::<DbPool>().unwrap();
        let path = db_pool.location().await.get_path().join("other.db");
        let (other_pool, _) = create_sqlite_pool(&format!("sqlite:///{}", path.to_string_lossy()))
            .await
            .unwrap();
        sqlx::query("CREATE TABLE t (id INTEGER)")
            .execute(&other_pool)
            .await
            .unwrap();
        let mut holder = other_pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
        sqlx::query("INSERT INTO t (id) VALUES (1)")
            .execute(&mut *holder)
            .await
            .unwrap();
        let scope = injector.start_scope();
        let manager = scope.resolve::<dyn DatabaseConnectionManager>().await;

        // Act

        let (actual, _) = tokio::join!(
            manager.connect_to_database(DatabaseLocation::new_unchecked(path.clone())),
            async {
                tokio::time::sleep(Duration::from_millis(200)).await;
                holder.commit().await.unwrap();
            }
        );

        // Assert

        assert_eq!(Ok(()), actual);
    }
}
