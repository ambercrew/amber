use sqlx::SqlitePool;

use crate::infrastructure::repositories::sqlite::sqlite_card_repository::{
    convert_cards_without_content, has_cards_without_content,
};
use crate::sync::bootstrap::register_sync_tables_on_pool;

/// Data changes that need Rust, run each time a database opens; each finds nothing left to do once done.
pub async fn run_data_migrations(pool: &SqlitePool) -> Result<(), sqlx::Error> {
    if !has_cards_without_content(pool).await? {
        return Ok(());
    }
    // A migration may have dropped the sync triggers (0020 does), and the conversion must be staged for sync.
    register_sync_tables_on_pool(pool)
        .await
        .map_err(|err| sqlx::Error::AnyDriverError(Box::new(err)))?;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    convert_cards_without_content(&mut tx).await?;
    tx.commit().await
}
