use std::sync::Arc;

use async_trait::async_trait;
use chrono::{Duration, Utc};
use injector_derive::ScopeInjectable;

use crate::common::event_manager::EventManager;
use crate::common::utils::day_boundary::start_of_today_utc;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::services::element_index_service::ElementIndexService;
use crate::elements::services::priority_service::PriorityService;
use crate::elements::value_objects::element_id::ElementId;
use crate::study::repositories::learning_asset_review_repository::LearningAssetReviewRepository;
use crate::trash::events::elements_deleted_event::{
    ELEMENTS_DELETED_EVENT, ElementsDeletedEventDto,
};
use crate::trash::events::elements_restored_event::{
    ELEMENTS_RESTORED_EVENT, ElementsRestoredEventDto,
};
use crate::trash::events::elements_trashed_event::{
    ELEMENTS_TRASHED_EVENT, ElementsTrashedEventDto,
};
use crate::trash::repositories::trash_repository::TrashRepository;
use crate::trash::services::trash_service::{TrashService, TrashServiceError};
use crate::trash::value_objects::trashed_element::TrashedElement;

#[derive(ScopeInjectable)]
pub struct DefaultTrashService {
    trash_repository: Arc<dyn TrashRepository>,
    meta_repository: Arc<dyn MetaRepository>,
    element_index_service: Arc<dyn ElementIndexService>,
    priority_service: Arc<dyn PriorityService>,
    learning_asset_review_repository: Arc<dyn LearningAssetReviewRepository>,
    event_manager: Arc<dyn EventManager>,
}

#[async_trait]
impl TrashService for DefaultTrashService {
    async fn trash_element(&self, id: ElementId) -> Result<(), TrashServiceError> {
        let trashed = self.trash_repository.trash(id, Utc::now()).await?;
        self.push_trashed(trashed).await;
        Ok(())
    }

    async fn trash_many(&self, ids: Vec<ElementId>) -> Result<(), TrashServiceError> {
        let mut trashed = Vec::new();
        for id in ids {
            trashed.extend(self.trash_repository.trash(id, Utc::now()).await?);
        }
        self.push_trashed(trashed).await;
        Ok(())
    }

    async fn restore_element(&self, id: ElementId) -> Result<(), TrashServiceError> {
        let restored_ids = self.trash_repository.restore(id).await?;
        if restored_ids.is_empty() {
            return Err(TrashServiceError::Deleted);
        }
        self.reassign_priorities(restored_ids.clone()).await?;
        // The time in the trash isn't lateness, which would lengthen the next interval by it.
        let uuids: Vec<_> = restored_ids.iter().map(|id| id.id()).collect();
        self.learning_asset_review_repository
            .move_overdue_to(&uuids, start_of_today_utc())
            .await?;

        // An ancestor deleted for good or still trashed would leave the element invisible,
        // so it goes back at the root instead.
        if !self.trash_repository.has_live_ancestry(id).await? {
            let position = self.element_index_service.get_new_last_index(None).await?;
            self.meta_repository.move_to(id, None, position).await?;
        }

        self.push_restored(restored_ids).await;
        Ok(())
    }

    async fn list_trash(&self) -> Result<Vec<TrashedElement>, TrashServiceError> {
        Ok(self.trash_repository.get_trashed_roots().await?)
    }

    async fn delete_permanently(&self, id: ElementId) -> Result<(), TrashServiceError> {
        if !self.trash_repository.is_trashed(id).await? {
            return Err(TrashServiceError::NotInTrash);
        }
        self.meta_repository.delete(id).await?;
        self.push_deleted(vec![id]).await;
        Ok(())
    }

    // Deleting a root cascades, so a root nested in another may be gone when its turn comes;
    // its delete is then a no-op.
    async fn empty_trash(&self) -> Result<(), TrashServiceError> {
        let roots: Vec<_> = self
            .trash_repository
            .get_trashed_roots()
            .await?
            .into_iter()
            .map(|root| root.element_id)
            .collect();
        for id in &roots {
            self.meta_repository.delete(*id).await?;
        }
        self.push_deleted(roots).await;
        Ok(())
    }

    async fn purge_expired(&self, retention_days: u32) -> Result<usize, TrashServiceError> {
        let cutoff = Utc::now() - Duration::days(retention_days.into());
        let expired = self
            .trash_repository
            .get_roots_trashed_before(cutoff)
            .await?;

        for id in &expired {
            log::info!("Purging trashed element {id:?} past the retention threshold.");
            self.meta_repository.delete(*id).await?;
        }

        let count = expired.len();
        self.push_deleted(expired).await;
        Ok(count)
    }
}

impl DefaultTrashService {
    async fn push_trashed(&self, element_ids: Vec<ElementId>) {
        if element_ids.is_empty() {
            return;
        }
        let body = serde_json::to_value(ElementsTrashedEventDto { element_ids })
            .expect("ElementsTrashedEventDto always serializes");
        self.event_manager.push(ELEMENTS_TRASHED_EVENT, body).await;
    }

    async fn push_restored(&self, element_ids: Vec<ElementId>) {
        let body = serde_json::to_value(ElementsRestoredEventDto { element_ids })
            .expect("ElementsRestoredEventDto always serializes");
        self.event_manager.push(ELEMENTS_RESTORED_EVENT, body).await;
    }

    async fn push_deleted(&self, element_ids: Vec<ElementId>) {
        if element_ids.is_empty() {
            return;
        }
        let body = serde_json::to_value(ElementsDeletedEventDto { element_ids })
            .expect("ElementsDeletedEventDto always serializes");
        self.event_manager.push(ELEMENTS_DELETED_EVENT, body).await;
    }

    /// A restored element's old priority may have been reclaimed by a live
    /// element while it was trashed, so it isn't safe to reuse as-is.
    async fn reassign_priorities(&self, ids: Vec<ElementId>) -> Result<(), TrashServiceError> {
        if ids.is_empty() {
            return Ok(());
        }

        let mut metas = Vec::with_capacity(ids.len());
        for id in ids {
            metas.push(self.meta_repository.get_by_id(id.id()).await?);
        }
        metas.sort_by(|a, b| a.priority.cmp(&b.priority));

        let old_priorities: Vec<_> = metas.iter().map(|meta| meta.priority.clone()).collect();
        let new_priorities = self
            .priority_service
            .get_priorities_for_restore(&old_priorities)
            .await?;

        for (meta, priority) in metas.into_iter().zip(new_priorities) {
            self.meta_repository
                .set_priority(meta.element_id, priority)
                .await?;
        }

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::name_source::NameSource;
    use chrono::Duration;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};
    use uuid::Uuid;

    use crate::{
        elements::{
            entities::{folder::Folder, learning_asset::LearningAsset},
            repositories::{
                folder_repository::FolderRepository,
                learning_asset_repository::LearningAssetRepository,
            },
            services::implementations::{
                default_element_index_service::DefaultElementIndexService,
                default_priority_service::DefaultPriorityService,
            },
            services::priority_service::PriorityService,
            value_objects::{
                learning_asset_content::LearningAssetContent, meta::Meta,
                reading_position::ReadingPosition,
            },
        },
        infrastructure::{
            repositories::sqlite::{
                sqlite_folder_repository::SqliteFolderRepository,
                sqlite_learning_asset_repository::SqliteLearningAssetRepository,
                sqlite_learning_asset_review_repository::SqliteLearningAssetReviewRepository,
                sqlite_meta_repository::SqliteMetaRepository,
                sqlite_trash_repository::SqliteTrashRepository,
            },
            value_objects::db_transaction::DbTransaction,
        },
        study::entities::learning_asset_review::LearningAssetReview,
        test_utils::create_test_injector,
    };

    use super::*;
    use crate::test_utils::RecordingEventManager;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;

        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn LearningAssetReviewRepository,
            SqliteLearningAssetReviewRepository
        );
        register_scope!(injector, dyn TrashRepository, SqliteTrashRepository);
        register_scope!(
            injector,
            dyn ElementIndexService,
            DefaultElementIndexService
        );
        register_scope!(injector, dyn PriorityService, DefaultPriorityService);
        register_scope!(injector, dyn TrashService, DefaultTrashService);

        injector
    }

    fn make_meta(element_id: ElementId) -> Meta {
        Meta {
            element_id,
            name: "test".into(),
            name_source: NameSource::Manual,
            suspended: false,
            parent: None,
            position: FractionalIndex::default(),
            priority: FractionalIndex::default(),
            study_profile_id: None,
            bibliographical_source_id: None,
            derived_from: None,
            created_at: Utc::now(),
            modified_at: Utc::now(),
        }
    }

    fn make_folder(name: &str, parent: Option<ElementId>) -> Folder {
        Folder {
            meta: Meta {
                name: name.into(),
                parent,
                ..make_meta(ElementId::Folder(Uuid::new_v4()))
            },
        }
    }

    fn make_learning_asset(name: &str, parent: Option<ElementId>) -> LearningAsset {
        LearningAsset {
            r#type: Default::default(),
            interval_multiplier: 1.2,
            read_point: ReadingPosition::default(),
            meta: Meta {
                name: name.into(),
                parent,
                ..make_meta(ElementId::LearningAsset(Uuid::new_v4()))
            },
        }
    }

    #[tokio::test]
    async fn trash_element_folder_with_child_hides_whole_subtree_from_tree() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let learning_asset_repository = scope.resolve::<dyn LearningAssetRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        let learning_asset = make_learning_asset("Photosynthesis", Some(folder_id));
        folder_repository.create(folder).await.unwrap();
        learning_asset_repository
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();

        // Act

        service.trash_element(folder_id).await.unwrap();

        // Assert

        assert!(folder_repository.get_all().await.unwrap().is_empty());
        assert!(
            learning_asset_repository
                .get_all()
                .await
                .unwrap()
                .is_empty()
        );
    }

    #[tokio::test]
    async fn empty_trash_trashed_roots_pushed_deleted_event_with_those_roots() {
        // Arrange

        let mut injector = initialize_test_injector().await;
        let event_manager = Arc::new(RecordingEventManager::default());
        injector.register_singleton::<dyn EventManager>(event_manager.clone());
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        folder_repository.create(folder).await.unwrap();
        service.trash_element(folder_id).await.unwrap();

        // Act

        service.empty_trash().await.unwrap();

        // Assert

        let events = event_manager.events.lock().unwrap();
        assert_eq!(2, events.len());
        let (name, body) = &events[1];
        assert_eq!(ELEMENTS_DELETED_EVENT, name);
        let actual: Vec<ElementId> = serde_json::from_value(body["elementIds"].clone()).unwrap();
        assert_eq!(vec![folder_id], actual);
    }

    #[tokio::test]
    async fn restore_element_trashed_element_pushes_its_id_in_a_restored_event() {
        // Arrange

        let mut injector = initialize_test_injector().await;
        let event_manager = Arc::new(RecordingEventManager::default());
        injector.register_singleton::<dyn EventManager>(event_manager.clone());
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        service.trash_element(folder_id).await.unwrap();

        // Act

        service.restore_element(folder_id).await.unwrap();

        // Assert

        let events = event_manager.events.lock().unwrap();
        let (name, body) = events.last().unwrap();
        assert_eq!(ELEMENTS_RESTORED_EVENT, name);
        let actual: Vec<ElementId> = serde_json::from_value(body["elementIds"].clone()).unwrap();
        assert_eq!(vec![folder_id], actual);
    }

    #[tokio::test]
    async fn restore_element_overdue_asset_in_folder_makes_it_due_today() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let review_repository = scope.resolve::<dyn LearningAssetReviewRepository>().await;
        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        let learning_asset = make_learning_asset("Photosynthesis", Some(folder_id));
        let element_id = learning_asset.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        scope
            .resolve::<dyn LearningAssetRepository>()
            .await
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();
        review_repository
            .upsert(&LearningAssetReview {
                element_id,
                due: start_of_today_utc() - Duration::days(100),
                interval_days: 10.0,
                last_reviewed: Some(Utc::now() - Duration::days(110)),
                finished_at: None,
            })
            .await
            .unwrap();
        service.trash_element(folder_id).await.unwrap();

        // Act

        service.restore_element(folder_id).await.unwrap();

        // Assert

        let review = review_repository
            .get_by_element_id(element_id.id())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(start_of_today_utc(), review.due);
    }

    #[tokio::test]
    async fn restore_element_deleted_permanently_returns_deleted() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        service.trash_element(folder_id).await.unwrap();
        service.empty_trash().await.unwrap();

        // Act

        let actual = service.restore_element(folder_id).await;

        // Assert

        assert!(matches!(actual, Err(TrashServiceError::Deleted)));
    }

    #[tokio::test]
    async fn trash_element_any_element_pushes_its_id_in_one_trashed_event() {
        // Arrange

        let mut injector = initialize_test_injector().await;
        let event_manager = Arc::new(RecordingEventManager::default());
        injector.register_singleton::<dyn EventManager>(event_manager.clone());
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        folder_repository.create(folder).await.unwrap();

        // Act

        service.trash_element(folder_id).await.unwrap();

        // Assert

        let events = event_manager.events.lock().unwrap();
        assert_eq!(1, events.len());
        let (name, body) = &events[0];
        assert_eq!(ELEMENTS_TRASHED_EVENT, name);
        let actual: Vec<ElementId> = serde_json::from_value(body["elementIds"].clone()).unwrap();
        assert_eq!(vec![folder_id], actual);
    }

    #[tokio::test]
    async fn trash_element_child_was_trashed_first_keeps_that_child_out_of_the_parents_subtree() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        let learning_asset = make_learning_asset("Photosynthesis", Some(folder_id));
        let learning_asset_id = learning_asset.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        scope
            .resolve::<dyn LearningAssetRepository>()
            .await
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();

        service.trash_element(learning_asset_id).await.unwrap();

        // Act

        service.trash_element(folder_id).await.unwrap();

        // Assert — both are trash roots, and restoring the folder leaves the
        // learning_asset the user trashed separately in the trash.

        let trashed = service.list_trash().await.unwrap();
        assert_eq!(2, trashed.len());
        assert_eq!(
            0,
            trashed
                .iter()
                .find(|element| element.element_id == folder_id)
                .unwrap()
                .descendant_count
        );

        service.restore_element(folder_id).await.unwrap();

        let trashed = service.list_trash().await.unwrap();
        assert_eq!(1, trashed.len());
        assert_eq!(learning_asset_id, trashed[0].element_id);
    }

    #[tokio::test]
    async fn restore_element_descendant_is_a_trash_root_leaves_that_descendant_in_the_trash() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let trash_repository = scope.resolve::<dyn TrashRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        let learning_asset = make_learning_asset("Photosynthesis", Some(folder_id));
        let learning_asset_id = learning_asset.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        scope
            .resolve::<dyn LearningAssetRepository>()
            .await
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();

        service.trash_element(folder_id).await.unwrap();
        // Makes the learning asset a trash root of its own inside the trashed folder,
        // the way an incoming sync of a trash state can.
        trash_repository
            .trash(learning_asset_id, Utc::now())
            .await
            .unwrap();

        // Act

        service.restore_element(folder_id).await.unwrap();

        // Assert

        let trashed = service.list_trash().await.unwrap();
        assert_eq!(1, trashed.len());
        assert_eq!(learning_asset_id, trashed[0].element_id);
    }

    #[tokio::test]
    async fn restore_element_grandparent_is_trashed_moves_element_to_root() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let learning_asset_repository = scope.resolve::<dyn LearningAssetRepository>().await;

        let grandparent = make_folder("Science", None);
        let grandparent_id = grandparent.meta.element_id;
        let parent = make_folder("Biology", Some(grandparent_id));
        let parent_id = parent.meta.element_id;
        let learning_asset = make_learning_asset("Photosynthesis", Some(parent_id));
        let learning_asset_id = learning_asset.meta.element_id;

        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        folder_repository.create(grandparent).await.unwrap();
        folder_repository.create(parent).await.unwrap();
        learning_asset_repository
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();

        service.trash_element(learning_asset_id).await.unwrap();
        // Trashes only the grandparent's row, leaving the parent live, which `trash_element`'s cascade
        // can't do, to exercise the same ancestry check.
        let tx = scope.resolve::<DbTransaction>().await;
        {
            let mut guard = tx.lock().await;
            let tx_ref = guard.as_mut();
            sqlx::query!(
                "UPDATE meta SET trashed_at = datetime('now'), trashed_root = 1 WHERE element_id = $1",
                grandparent_id.id().hyphenated()
            )
            .execute(&mut *tx_ref)
            .await
            .unwrap();
        }

        // Act

        service.restore_element(learning_asset_id).await.unwrap();

        // Assert — the live parent is itself hidden behind the trashed
        // grandparent, so the learning asset cannot come back under it.

        let learning_assets = learning_asset_repository.get_all().await.unwrap();
        assert_eq!(1, learning_assets.len());
        assert_eq!(None, learning_assets[0].meta.parent);
    }

    #[tokio::test]
    async fn list_trash_trashed_folder_with_child_returns_only_the_root() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        let learning_asset = make_learning_asset("Photosynthesis", Some(folder_id));
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        scope
            .resolve::<dyn LearningAssetRepository>()
            .await
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();
        service.trash_element(folder_id).await.unwrap();

        // Act

        let actual = service.list_trash().await.unwrap();

        // Assert

        assert_eq!(1, actual.len());
        assert_eq!(folder_id, actual[0].element_id);
        assert_eq!("Science", actual[0].name);
        assert_eq!(1, actual[0].descendant_count);
    }

    #[tokio::test]
    async fn restore_element_trashed_subtree_brings_back_every_element() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let learning_asset_repository = scope.resolve::<dyn LearningAssetRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        let learning_asset = make_learning_asset("Photosynthesis", Some(folder_id));
        let learning_asset_id = learning_asset.meta.element_id;
        folder_repository.create(folder).await.unwrap();
        learning_asset_repository
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();
        service.trash_element(folder_id).await.unwrap();

        // Act

        service.restore_element(folder_id).await.unwrap();

        // Assert

        assert!(service.list_trash().await.unwrap().is_empty());
        let learning_assets = learning_asset_repository.get_all().await.unwrap();
        assert_eq!(1, learning_assets.len());
        assert_eq!(learning_asset_id, learning_assets[0].meta.element_id);
        assert_eq!(Some(folder_id), learning_assets[0].meta.parent);
    }

    #[tokio::test]
    async fn restore_element_old_priority_was_reclaimed_gets_a_priority_that_does_not_collide() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        let old_priority = folder.meta.priority.clone();
        folder_repository.create(folder).await.unwrap();
        service.trash_element(folder_id).await.unwrap();

        // While the folder is trashed, another element claims the priority it left, as an
        // unrelated insertion would.
        let other = make_folder("Reclaimed", None);
        let other_id = other.meta.element_id;
        folder_repository.create(other).await.unwrap();
        meta_repository
            .set_priority(other_id, old_priority)
            .await
            .unwrap();

        // Act

        service.restore_element(folder_id).await.unwrap();

        // Assert

        let restored = meta_repository.get_by_id(folder_id.id()).await.unwrap();
        let other_meta = meta_repository.get_by_id(other_id.id()).await.unwrap();
        assert_ne!(restored.priority, other_meta.priority);
    }

    #[tokio::test]
    async fn restore_element_subtree_keeps_relative_priority_order() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let learning_asset_repository = scope.resolve::<dyn LearningAssetRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        let learning_asset = make_learning_asset("Photosynthesis", Some(folder_id));
        let learning_asset_id = learning_asset.meta.element_id;
        folder_repository.create(folder).await.unwrap();
        learning_asset_repository
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();
        // Give the learning asset a higher priority (later in the queue) than its
        // parent folder before trashing them together.
        meta_repository
            .set_priority(
                learning_asset_id,
                FractionalIndex::new_after(&FractionalIndex::default()),
            )
            .await
            .unwrap();
        service.trash_element(folder_id).await.unwrap();

        // Act

        service.restore_element(folder_id).await.unwrap();

        // Assert — the folder still ranks ahead of the learning asset, and neither
        // was simply dumped at the front of the queue.

        let folder_meta = meta_repository.get_by_id(folder_id.id()).await.unwrap();
        let learning_asset_meta = meta_repository
            .get_by_id(learning_asset_id.id())
            .await
            .unwrap();
        assert!(folder_meta.priority < learning_asset_meta.priority);
    }

    #[tokio::test]
    async fn restore_element_parent_is_still_trashed_moves_element_to_root() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let trash_repository = scope.resolve::<dyn TrashRepository>().await;
        let learning_asset_repository = scope.resolve::<dyn LearningAssetRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        let learning_asset = make_learning_asset("Photosynthesis", Some(folder_id));
        let learning_asset_id = learning_asset.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        learning_asset_repository
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();

        service.trash_element(folder_id).await.unwrap();
        // Makes the learning asset a trash root of its own inside the trashed folder,
        // the way an incoming sync of a trash state can.
        trash_repository
            .trash(learning_asset_id, Utc::now())
            .await
            .unwrap();

        // Act

        service.restore_element(learning_asset_id).await.unwrap();

        // Assert

        let learning_assets = learning_asset_repository.get_all().await.unwrap();
        assert_eq!(1, learning_assets.len());
        assert_eq!(None, learning_assets[0].meta.parent);
    }

    #[tokio::test]
    async fn delete_permanently_element_is_not_in_the_trash_returns_not_in_trash() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();

        // Act

        let actual = service.delete_permanently(folder_id).await;

        // Assert

        assert!(matches!(actual, Err(TrashServiceError::NotInTrash)));
        assert!(meta_repository.exists(folder_id).await.unwrap());
    }

    #[tokio::test]
    async fn delete_permanently_descendant_of_a_trashed_root_deletes_the_descendant() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        let learning_asset = make_learning_asset("Photosynthesis", Some(folder_id));
        let learning_asset_id = learning_asset.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        scope
            .resolve::<dyn LearningAssetRepository>()
            .await
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();
        service.trash_element(folder_id).await.unwrap();

        // Act

        service.delete_permanently(learning_asset_id).await.unwrap();

        // Assert

        assert!(!meta_repository.exists(learning_asset_id).await.unwrap());
        assert!(meta_repository.exists(folder_id).await.unwrap());
    }

    #[tokio::test]
    async fn empty_trash_two_trashed_roots_deletes_both_permanently() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;

        let first = make_folder("First", None);
        let second = make_folder("Second", None);
        let first_id = first.meta.element_id;
        let second_id = second.meta.element_id;
        folder_repository.create(first).await.unwrap();
        folder_repository.create(second).await.unwrap();
        service.trash_element(first_id).await.unwrap();
        service.trash_element(second_id).await.unwrap();

        // Act

        service.empty_trash().await.unwrap();

        // Assert

        assert!(service.list_trash().await.unwrap().is_empty());
        assert!(!meta_repository.exists(first_id).await.unwrap());
        assert!(!meta_repository.exists(second_id).await.unwrap());
    }

    #[tokio::test]
    async fn purge_expired_element_trashed_within_retention_keeps_element() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        service.trash_element(folder_id).await.unwrap();

        // Act

        let actual = service.purge_expired(30).await.unwrap();

        // Assert

        assert_eq!(0, actual);
        assert_eq!(1, service.list_trash().await.unwrap().len());
    }

    #[tokio::test]
    async fn trash_many_two_folders_moves_both_to_trash() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;

        let first = make_folder("First", None);
        let second = make_folder("Second", None);
        let first_id = first.meta.element_id;
        let second_id = second.meta.element_id;
        folder_repository.create(first).await.unwrap();
        folder_repository.create(second).await.unwrap();

        // Act

        service.trash_many(vec![first_id, second_id]).await.unwrap();

        // Assert

        let trashed = service.list_trash().await.unwrap();
        assert_eq!(2, trashed.len());
    }

    #[tokio::test]
    async fn purge_expired_element_trashed_past_retention_deletes_element() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn TrashService>().await;
        let trash_repository = scope.resolve::<dyn TrashRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;

        let folder = make_folder("Science", None);
        let folder_id = folder.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        trash_repository
            .trash(folder_id, Utc::now() - Duration::days(31))
            .await
            .unwrap();

        // Act

        let actual = service.purge_expired(30).await.unwrap();

        // Assert

        assert_eq!(1, actual);
        assert!(!meta_repository.exists(folder_id).await.unwrap());
    }
}
