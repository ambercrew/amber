use std::collections::{HashMap, HashSet};
use std::iter::successors;
use std::sync::Arc;

use async_trait::async_trait;
use fractional_index::FractionalIndex;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::elements::dto::move_element_dto::{
    DropPosition, MoveElementRequestDto, MoveElementResponseDto, MoveElementsBulkResponseDto,
};
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::services::element_index_service::ElementIndexService;
use crate::elements::services::element_move_error::ElementMoveError;
use crate::elements::services::element_move_service::ElementMoveService;
use crate::elements::value_objects::element_id::ElementId;

#[derive(ScopeInjectable)]
pub struct DefaultElementMoveService {
    meta_repository: Arc<dyn MetaRepository>,
    index_service: Arc<dyn ElementIndexService>,
}

#[async_trait]
impl ElementMoveService for DefaultElementMoveService {
    async fn move_element(
        &self,
        dto: MoveElementRequestDto,
    ) -> Result<MoveElementResponseDto, ElementMoveError> {
        match self.try_move_element(dto).await {
            Err(ElementMoveError::PositionExhausted) => {
                let target_id = dto.target_id.unwrap();
                let target = self.meta_repository.get_by_id(target_id.id()).await?;
                self.rebalance_children(target.parent).await?;
                let moved = self.try_move_element(dto).await?;
                Ok(MoveElementResponseDto {
                    rebalanced: true,
                    ..moved
                })
            }
            other => other,
        }
    }

    async fn move_many(
        &self,
        element_ids: &[ElementId],
        target: Option<ElementId>,
    ) -> Result<MoveElementsBulkResponseDto, ElementMoveError> {
        let parents: HashMap<Uuid, Option<Uuid>> = self
            .meta_repository
            .get_tree_entries()
            .await?
            .into_iter()
            .map(|entry| {
                (
                    entry.element_id.id(),
                    entry.parent.map(|parent| parent.id()),
                )
            })
            .collect();
        let target_uuid = target.map(|target| target.id());
        if target_uuid.is_some_and(|id| !parents.contains_key(&id)) {
            return Err(ElementMoveError::TargetMissing);
        }

        let holding_target: HashSet<Uuid> = target_uuid
            .into_iter()
            .chain(
                target_uuid
                    .into_iter()
                    .flat_map(|id| ancestors(&parents, id)),
            )
            .collect();
        let mut selected = HashSet::new();
        let (refused, movable): (Vec<ElementId>, Vec<ElementId>) = element_ids
            .iter()
            .filter(|id| parents.contains_key(&id.id()) && selected.insert(id.id()))
            .partition(|id| holding_target.contains(&id.id()));

        let mut position = self.index_service.get_new_last_index(target).await?;
        let mut moved = 0;
        for id in movable {
            let uuid = id.id();
            // Also inside a refused one, which would otherwise be emptied into the target.
            let inside_another =
                ancestors(&parents, uuid).any(|ancestor| selected.contains(&ancestor));
            if inside_another || parents[&uuid] == target_uuid {
                continue;
            }
            self.meta_repository
                .move_to(id, target, position.clone())
                .await?;
            position = FractionalIndex::new_after(&position);
            moved += 1;
        }
        Ok(MoveElementsBulkResponseDto {
            moved,
            refused: refused.len(),
        })
    }
}

/// The parent of `id`, its parent and so on, ending even if a sync left a loop.
fn ancestors(parents: &HashMap<Uuid, Option<Uuid>>, id: Uuid) -> impl Iterator<Item = Uuid> {
    let parent_of = |id: &Uuid| parents.get(id).copied().flatten();
    successors(parent_of(&id), parent_of).take(parents.len())
}

impl DefaultElementMoveService {
    async fn try_move_element(
        &self,
        dto: MoveElementRequestDto,
    ) -> Result<MoveElementResponseDto, ElementMoveError> {
        let new_position = match dto.position {
            DropPosition::Inside => self.index_service.get_new_last_index(dto.target_id).await?,
            DropPosition::Before => {
                self.index_service
                    .get_new_before_index(dto.target_id.unwrap().id())
                    .await?
            }
            DropPosition::After => {
                self.index_service
                    .get_new_after_index(dto.target_id.unwrap().id())
                    .await?
            }
        };

        let parent_id = match dto.position {
            DropPosition::Inside => dto.target_id,
            _ => {
                let parent_meta = self
                    .meta_repository
                    .get_by_id(dto.target_id.unwrap().id())
                    .await?;
                parent_meta.parent
            }
        };

        let position = new_position.to_string();
        self.meta_repository
            .move_to(dto.dragged_id, parent_id, new_position)
            .await?;
        Ok(MoveElementResponseDto {
            parent: parent_id,
            position,
            rebalanced: false,
        })
    }

    async fn rebalance_children(&self, parent: Option<ElementId>) -> Result<(), ElementMoveError> {
        let children = self.meta_repository.get_children_ordered(parent).await?;
        let mut pos = FractionalIndex::default();
        for child in children {
            self.meta_repository
                .move_to(child.element_id, child.parent, pos.clone())
                .await?;
            pos = FractionalIndex::new_after(&pos);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::name_source::NameSource;
    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};

    use crate::{
        elements::{
            entities::folder::Folder,
            repositories::{folder_repository::FolderRepository, meta_repository::MetaRepository},
            services::{
                element_index_service::ElementIndexService,
                element_move_service::ElementMoveService,
                implementations::default_element_index_service::DefaultElementIndexService,
            },
            value_objects::{element_id::ElementId, meta::Meta},
        },
        infrastructure::{
            repositories::sqlite::{
                sqlite_folder_repository::SqliteFolderRepository,
                sqlite_meta_repository::SqliteMetaRepository,
            },
            value_objects::db_transaction::DbTransaction,
        },
        test_utils::create_test_injector,
    };

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn ElementIndexService,
            DefaultElementIndexService
        );
        register_scope!(injector, dyn ElementMoveService, DefaultElementMoveService);
        injector
    }

    fn make_folder(parent: Option<ElementId>, position: FractionalIndex) -> Folder {
        Folder {
            meta: Meta {
                element_id: ElementId::Folder(Uuid::new_v4()),
                name: "test".into(),
                name_source: NameSource::Manual,
                suspended: false,
                parent,
                position,
                priority: FractionalIndex::default(),
                study_profile_id: None,
                bibliographical_source_id: None,
                derived_from: None,
                created_at: Utc::now(),
                modified_at: Utc::now(),
            },
        }
    }

    /// Reports no room between siblings once, then finds some, as after a rebalance.
    #[derive(Default)]
    struct ExhaustedOnceIndexService {
        exhausted: std::sync::atomic::AtomicBool,
    }

    #[async_trait]
    impl ElementIndexService for ExhaustedOnceIndexService {
        async fn get_new_last_index(
            &self,
            _parent: Option<ElementId>,
        ) -> Result<FractionalIndex, ElementMoveError> {
            Ok(FractionalIndex::default())
        }

        async fn get_new_before_index(
            &self,
            _id: Uuid,
        ) -> Result<FractionalIndex, ElementMoveError> {
            if self
                .exhausted
                .swap(true, std::sync::atomic::Ordering::SeqCst)
            {
                Ok(FractionalIndex::default())
            } else {
                Err(ElementMoveError::PositionExhausted)
            }
        }

        async fn get_new_after_index(
            &self,
            _id: Uuid,
        ) -> Result<FractionalIndex, ElementMoveError> {
            Ok(FractionalIndex::default())
        }
    }

    #[tokio::test]
    async fn move_element_positions_exhausted_reports_rebalanced() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let dragged = make_folder(None, FractionalIndex::default());
        let target = make_folder(
            None,
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let dragged_id = dragged.meta.element_id;
        let target_id = target.meta.element_id;
        folder_repo.create(dragged).await.unwrap();
        folder_repo.create(target).await.unwrap();
        let service = DefaultElementMoveService {
            meta_repository: scope.resolve::<dyn MetaRepository>().await,
            index_service: Arc::new(ExhaustedOnceIndexService::default()),
        };

        // Act

        let actual = service
            .move_element(MoveElementRequestDto {
                dragged_id,
                target_id: Some(target_id),
                position: DropPosition::Before,
            })
            .await
            .unwrap();

        // Assert

        assert!(actual.rebalanced);
    }

    #[tokio::test]
    async fn move_element_inside_returns_where_the_element_landed() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let service = scope.resolve::<dyn ElementMoveService>().await;

        let parent = make_folder(None, FractionalIndex::default());
        let child = make_folder(
            None,
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let parent_id = parent.meta.element_id;
        let child_id = child.meta.element_id;
        folder_repo.create(parent).await.unwrap();
        folder_repo.create(child).await.unwrap();

        // Act

        let actual = service
            .move_element(MoveElementRequestDto {
                dragged_id: child_id,
                target_id: Some(parent_id),
                position: DropPosition::Inside,
            })
            .await
            .unwrap();

        // Assert

        let stored = meta_repo.get_by_id(child_id.id()).await.unwrap();
        assert_eq!(Some(parent_id), actual.parent);
        assert_eq!(stored.position.to_string(), actual.position);
        assert!(!actual.rebalanced);
    }

    #[tokio::test]
    async fn move_element_inside_sets_element_as_child_of_target() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let service = scope.resolve::<dyn ElementMoveService>().await;

        let parent = make_folder(None, FractionalIndex::default());
        let child = make_folder(
            None,
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let parent_id = parent.meta.element_id;
        let child_id = child.meta.element_id;
        folder_repo.create(parent).await.unwrap();
        folder_repo.create(child).await.unwrap();

        // Act

        service
            .move_element(MoveElementRequestDto {
                dragged_id: child_id,
                target_id: Some(parent_id),
                position: DropPosition::Inside,
            })
            .await
            .unwrap();

        // Assert

        let result = meta_repo.get_by_id(child_id.id()).await.unwrap();
        assert_eq!(Some(parent_id), result.parent);
    }

    #[tokio::test]
    async fn move_element_before_places_element_before_target() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let service = scope.resolve::<dyn ElementMoveService>().await;

        let pos_a = FractionalIndex::default();
        let pos_b = FractionalIndex::new_after(&pos_a);
        let a = make_folder(None, pos_a);
        let b = make_folder(None, pos_b.clone());
        let a_id = a.meta.element_id;
        let b_id = b.meta.element_id;
        folder_repo.create(a).await.unwrap();
        folder_repo.create(b).await.unwrap();

        // Act — move A after B, then move it before B to verify Before works correctly
        service
            .move_element(MoveElementRequestDto {
                dragged_id: a_id,
                target_id: Some(b_id),
                position: DropPosition::After,
            })
            .await
            .unwrap();

        let c = make_folder(None, FractionalIndex::new_after(&pos_b));
        let c_id = c.meta.element_id;
        folder_repo.create(c).await.unwrap();

        service
            .move_element(MoveElementRequestDto {
                dragged_id: a_id,
                target_id: Some(c_id),
                position: DropPosition::Before,
            })
            .await
            .unwrap();

        // Assert — a is before c and after b
        let a_meta = meta_repo.get_by_id(a_id.id()).await.unwrap();
        let b_meta = meta_repo.get_by_id(b_id.id()).await.unwrap();
        let c_meta = meta_repo.get_by_id(c_id.id()).await.unwrap();
        assert!(a_meta.position > b_meta.position);
        assert!(a_meta.position < c_meta.position);
    }

    #[tokio::test]
    async fn move_element_after_places_element_after_target() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let service = scope.resolve::<dyn ElementMoveService>().await;

        let pos_a = FractionalIndex::default();
        let pos_b = FractionalIndex::new_after(&pos_a);
        let pos_c = FractionalIndex::new_after(&pos_b);
        let a = make_folder(None, pos_a.clone());
        let b = make_folder(None, pos_b);
        let c = make_folder(None, pos_c);
        let a_id = a.meta.element_id;
        let b_id = b.meta.element_id;
        let c_id = c.meta.element_id;
        folder_repo.create(a).await.unwrap();
        folder_repo.create(b).await.unwrap();
        folder_repo.create(c).await.unwrap();

        // Act — move C after A (should land between A and B)

        service
            .move_element(MoveElementRequestDto {
                dragged_id: c_id,
                target_id: Some(a_id),
                position: DropPosition::After,
            })
            .await
            .unwrap();

        // Assert

        let a_meta = meta_repo.get_by_id(a_id.id()).await.unwrap();
        let b_meta = meta_repo.get_by_id(b_id.id()).await.unwrap();
        let c_meta = meta_repo.get_by_id(c_id.id()).await.unwrap();
        assert!(c_meta.position > a_meta.position);
        assert!(c_meta.position < b_meta.position);
    }

    #[tokio::test]
    async fn move_element_before_changes_parent_to_target_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let service = scope.resolve::<dyn ElementMoveService>().await;

        let parent = make_folder(None, FractionalIndex::default());
        let parent_id = parent.meta.element_id;
        let target = make_folder(Some(parent_id), FractionalIndex::default());
        let target_id = target.meta.element_id;
        let dragged = make_folder(
            None,
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let dragged_id = dragged.meta.element_id;
        folder_repo.create(parent).await.unwrap();
        folder_repo.create(target).await.unwrap();
        folder_repo.create(dragged).await.unwrap();

        // Act — move dragged before target (which is inside parent)

        service
            .move_element(MoveElementRequestDto {
                dragged_id,
                target_id: Some(target_id),
                position: DropPosition::Before,
            })
            .await
            .unwrap();

        // Assert — dragged is now a child of parent

        let result = meta_repo.get_by_id(dragged_id.id()).await.unwrap();
        assert_eq!(Some(parent_id), result.parent);
        let target_meta = meta_repo.get_by_id(target_id.id()).await.unwrap();
        assert!(result.position < target_meta.position);
    }

    #[tokio::test]
    async fn move_element_rebalances_and_succeeds_when_positions_exhausted() {
        // Arrange — create two folders, then exhaust the space between them via direct SQL

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let service = scope.resolve::<dyn ElementMoveService>().await;
        let tx = scope.resolve::<DbTransaction>().await;

        let first = make_folder(None, FractionalIndex::default());
        let second = make_folder(
            None,
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let third = make_folder(
            None,
            FractionalIndex::new_after(&FractionalIndex::new_after(&FractionalIndex::default())),
        );
        let first_id = first.meta.element_id.id();
        let second_id = second.meta.element_id;
        let third_id = third.meta.element_id;
        folder_repo.create(first).await.unwrap();
        folder_repo.create(second).await.unwrap();
        folder_repo.create(third).await.unwrap();

        // Adjacent positions with no representable midpoint between them, so
        // `new_between` returns `None`.
        let adjacent_before = FractionalIndex::from_bytes(vec![127, 128]).unwrap();
        let adjacent_after = FractionalIndex::from_bytes(vec![128, 128]).unwrap();
        {
            let mut guard = tx.lock().await;
            let tx_ref = guard.as_mut();
            sqlx::query!(
                "UPDATE meta SET position = $1 WHERE element_id = $2",
                adjacent_before.as_bytes(),
                first_id.hyphenated()
            )
            .execute(&mut *tx_ref)
            .await
            .unwrap();
            sqlx::query!(
                "UPDATE meta SET position = $1 WHERE element_id = $2",
                adjacent_after.as_bytes(),
                second_id.id().hyphenated()
            )
            .execute(&mut *tx_ref)
            .await
            .unwrap();
        }

        // Act — move third before second; positions between first and second are exhausted,
        // so the service must rebalance then succeed

        service
            .move_element(MoveElementRequestDto {
                dragged_id: third_id,
                target_id: Some(second_id),
                position: DropPosition::Before,
            })
            .await
            .unwrap();

        // Assert — third ended up before second (parent unchanged: None)

        let third_meta = meta_repo.get_by_id(third_id.id()).await.unwrap();
        let second_meta = meta_repo.get_by_id(second_id.id()).await.unwrap();
        assert_eq!(None, third_meta.parent);
        assert!(third_meta.position < second_meta.position);
    }

    /// A folder per name, each at the top level or in the folder at that index.
    async fn create_folders(
        scope: &injector::injector_scope::InjectorScope<'_>,
        parents: &[Option<usize>],
    ) -> Vec<ElementId> {
        let repository = scope.resolve::<dyn FolderRepository>().await;
        let mut position = FractionalIndex::default();
        let mut ids: Vec<ElementId> = Vec::new();
        for parent in parents {
            let folder = make_folder(parent.map(|index| ids[index]), position.clone());
            ids.push(folder.meta.element_id);
            repository.create(folder).await.unwrap();
            position = FractionalIndex::new_after(&position);
        }
        ids
    }

    #[tokio::test]
    async fn move_many_nested_selection_keeps_inner_elements_where_they_are() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let ids = create_folders(&scope, &[None, None, Some(1), None]).await;
        let [target, outer, inner, other] = ids[..] else {
            unreachable!()
        };
        let service = scope.resolve::<dyn ElementMoveService>().await;

        // Act

        let actual = service
            .move_many(&[other, inner, outer], Some(target))
            .await
            .unwrap();

        // Assert

        let repository = scope.resolve::<dyn MetaRepository>().await;
        let children = repository.get_children_ordered(Some(target)).await.unwrap();
        let children: Vec<ElementId> = children.iter().map(|meta| meta.element_id).collect();
        assert_eq!(vec![other, outer], children);
        let inner = repository.get_by_id(inner.id()).await.unwrap();
        assert_eq!(Some(outer), inner.parent);
        let expected = MoveElementsBulkResponseDto {
            moved: 2,
            refused: 0,
        };
        assert_eq!(expected, actual);
    }

    #[tokio::test]
    async fn move_many_into_itself_or_a_descendant_is_refused() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let ids = create_folders(&scope, &[None, Some(0), None]).await;
        let [outer, target, other] = ids[..] else {
            unreachable!()
        };
        let service = scope.resolve::<dyn ElementMoveService>().await;

        // Act

        let actual = service
            .move_many(&[outer, target, other], Some(target))
            .await
            .unwrap();

        // Assert

        let repository = scope.resolve::<dyn MetaRepository>().await;
        let outer = repository.get_by_id(outer.id()).await.unwrap();
        assert_eq!(None, outer.parent);
        let expected = MoveElementsBulkResponseDto {
            moved: 1,
            refused: 2,
        };
        assert_eq!(expected, actual);
    }

    #[tokio::test]
    async fn move_many_inside_a_refused_element_keeps_its_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let ids = create_folders(&scope, &[None, Some(0), Some(0), Some(2)]).await;
        let [outer, target, sibling, nested] = ids[..] else {
            unreachable!()
        };
        let service = scope.resolve::<dyn ElementMoveService>().await;

        // Act

        let actual = service.move_many(&ids, Some(target)).await.unwrap();

        // Assert

        let repository = scope.resolve::<dyn MetaRepository>().await;
        let sibling_meta = repository.get_by_id(sibling.id()).await.unwrap();
        assert_eq!(Some(outer), sibling_meta.parent);
        let nested_meta = repository.get_by_id(nested.id()).await.unwrap();
        assert_eq!(Some(sibling), nested_meta.parent);
        let expected = MoveElementsBulkResponseDto {
            moved: 0,
            refused: 2,
        };
        assert_eq!(expected, actual);
    }

    #[tokio::test]
    async fn move_many_to_the_top_level_moves_only_those_not_there_yet() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let ids = create_folders(&scope, &[None, Some(0)]).await;
        let service = scope.resolve::<dyn ElementMoveService>().await;

        // Act

        let actual = service.move_many(&ids, None).await.unwrap();
        let inner_alone = service.move_many(&ids[1..], None).await.unwrap();

        // Assert

        assert_eq!(0, actual.moved);
        assert_eq!(1, inner_alone.moved);
    }

    #[tokio::test]
    async fn move_many_missing_target_returns_an_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let ids = create_folders(&scope, &[None]).await;
        let service = scope.resolve::<dyn ElementMoveService>().await;

        // Act

        let actual = service
            .move_many(&ids, Some(ElementId::Folder(Uuid::new_v4())))
            .await;

        // Assert

        assert!(matches!(actual, Err(ElementMoveError::TargetMissing)));
    }
}
