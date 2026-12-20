use std::sync::Arc;
use std::time::Duration;

use injector::injector::Injector;

use crate::assets::services::asset_service::AssetService;
use crate::common::utils::deferred_interval::deferred_interval;
use crate::infrastructure::extensions::unit_of_work::UnitOfWorkExt;
use crate::sync::sync_lock::SyncLock;
use crate::sync::utils::unapplied_changes::has_unapplied_remote_changes;

const TIME_BETWEEN_ASSET_MAINTENANCE_IN_MINUTES: u64 = 12 * 60;

/// Periodically sweeps unreferenced assets.
pub fn spawn_asset_maintenance_task(injector: Arc<Injector>) {
    tokio::spawn(async move {
        let sync_lock = injector.start_scope().resolve::<SyncLock>().await;
        let mut interval = deferred_interval(
            &injector,
            Duration::from_mins(TIME_BETWEEN_ASSET_MAINTENANCE_IN_MINUTES),
        )
        .await;

        loop {
            interval.tick().await;
            sweep_unreferenced_assets(&injector, &sync_lock).await;
        }
    });
}

async fn sweep_unreferenced_assets(injector: &Injector, sync_lock: &SyncLock) {
    let _guard = sync_lock.0.lock().await;
    let scope = injector.start_scope();
    if has_unapplied_remote_changes(&scope).await {
        log::info!("Skipping the asset sweep until a sync applies the changes it left staged.");
        return;
    }
    match scope
        .resolve::<dyn AssetService>()
        .await
        .sweep_unreferenced()
        .await
    {
        Ok(0) => {}
        Ok(deleted) => log::info!("Deleted {deleted} unreferenced asset(s)."),
        Err(err) => {
            log::error!("An error happened when sweeping assets {:?}", err);
            return;
        }
    }

    if let Err(err) = scope.save_changes().await {
        log::error!("An error happened when saving the asset sweep {:?}", err);
    }
}
