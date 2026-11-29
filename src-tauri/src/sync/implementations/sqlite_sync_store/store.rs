use std::collections::HashSet;
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;

use super::pending_buffer::PendingBuffer;
use super::schema_gate;
use super::{apply, inbox, push_pull, register};
use crate::generated_code::ChangeBatch;
use crate::infrastructure::value_objects::db_pool::DbPool;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::sync::errors::SyncError;
use crate::sync::hlc::Hlc;
use crate::sync::store::SyncStore;
use crate::sync::value_objects::fk_constraint::FkConstraint;
use crate::sync::value_objects::granularity::Granularity;

#[derive(ScopeInjectable)]
pub struct SqliteSyncStore {
    tx: Arc<DbTransaction>,
    pending: Arc<PendingBuffer>,
    /// Only for the HLC clock of the database behind this transaction, which
    /// merging remote cells has to advance past every HLC it observes.
    db_pool: Arc<DbPool>,
}

#[async_trait]
impl SyncStore for SqliteSyncStore {
    async fn register_table(
        &self,
        table: &str,
        granularity: Granularity,
        fk_constraints: &[FkConstraint],
    ) -> Result<(), SyncError> {
        let mut guard = self.tx.lock().await;
        register::register_table(guard.as_mut(), table, granularity, fk_constraints).await
    }

    async fn set_delete_guard(
        &self,
        table: &str,
        condition: Option<&str>,
    ) -> Result<(), SyncError> {
        let mut guard = self.tx.lock().await;
        register::set_delete_guard(guard.as_mut(), table, condition).await
    }

    async fn changes_since_last_push(&self) -> Result<ChangeBatch, SyncError> {
        let mut guard = self.tx.lock().await;
        push_pull::changes_since_last_push(guard.as_mut()).await
    }

    async fn mark_pushed(&self, up_to_hlc: &Hlc) -> Result<(), SyncError> {
        let mut guard = self.tx.lock().await;
        push_pull::mark_pushed(guard.as_mut(), up_to_hlc).await
    }

    async fn get_last_pulled_server_seq(&self) -> Result<Option<i64>, SyncError> {
        let mut guard = self.tx.lock().await;
        push_pull::get_last_pulled_server_seq(guard.as_mut()).await
    }

    async fn set_last_pulled_server_seq(&self, seq: i64) -> Result<(), SyncError> {
        let mut guard = self.tx.lock().await;
        push_pull::set_last_pulled_server_seq(guard.as_mut(), seq).await
    }

    async fn skip_pushed_server_seqs(&self, previous: i64, last: i64) -> Result<bool, SyncError> {
        let mut guard = self.tx.lock().await;
        push_pull::skip_pushed_server_seqs(guard.as_mut(), previous, last).await
    }

    async fn stage_remote(&self, batch: ChangeBatch) -> Result<(), SyncError> {
        let sync_clock = self.db_pool.sync_clock().await;
        let mut guard = self.tx.lock().await;
        inbox::stage(guard.as_mut(), &batch, sync_clock.get()).await
    }

    async fn take_staged(&self, limit: usize) -> Result<ChangeBatch, SyncError> {
        let mut guard = self.tx.lock().await;
        inbox::take(guard.as_mut(), limit).await
    }

    async fn has_staged(&self) -> Result<bool, SyncError> {
        let mut guard = self.tx.lock().await;
        inbox::has_staged(guard.as_mut()).await
    }

    async fn apply_remote(&self, batch: ChangeBatch, is_last_page: bool) -> Result<(), SyncError> {
        let sync_clock = self.db_pool.sync_clock().await;
        let mut guard = self.tx.lock().await;
        apply::apply_remote(
            guard.as_mut(),
            batch,
            is_last_page,
            &self.pending,
            sync_clock.get(),
        )
        .await
    }

    async fn record_local_schema_version(&self) -> Result<(), SyncError> {
        let mut guard = self.tx.lock().await;
        schema_gate::record_local_schema_version(guard.as_mut()).await
    }

    async fn is_row_deleted(&self, table: &str, primary_key: &str) -> Result<bool, SyncError> {
        let mut guard = self.tx.lock().await;
        apply::is_row_deleted(guard.as_mut(), table, primary_key).await
    }

    async fn deleted_rows(
        &self,
        table: &str,
        primary_keys: &[String],
    ) -> Result<HashSet<String>, SyncError> {
        let mut guard = self.tx.lock().await;
        apply::deleted_rows(guard.as_mut(), table, primary_keys).await
    }
}
