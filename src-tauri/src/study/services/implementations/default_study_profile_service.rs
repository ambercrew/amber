use std::sync::Arc;

use async_trait::async_trait;
use chrono::Utc;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::event_manager::EventManager;
use crate::common::repository_error::RepositoryError;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::value_objects::element_id::ElementId;
use crate::study::entities::study_profile::{
    MAX_INTERVAL_MULTIPLIER, MAX_LEECH_THRESHOLD, MAX_MAXIMUM_INTERVAL_DAYS, MAX_NEW_CARDS_PER_DAY,
    MAX_RECALL_HEADING_LEVEL, MAX_RECALL_MIN_WORDS, StudyProfile,
};
use crate::study::events::element_due_changed_event::emit_element_due_changed;
use crate::study::events::study_profiles_changed_event::STUDY_PROFILES_CHANGED_EVENT;
use crate::study::repositories::study_profile_repository::StudyProfileRepository;
use crate::study::services::card_memory_state_service::CardMemoryStateService;
use crate::study::services::study_profile_service::{
    StudyProfileFields, StudyProfileService, StudyProfileServiceError,
};
use crate::study::value_objects::card_weights::CardScope;
use crate::study::value_objects::fsrs_version::FsrsVersion;

#[derive(ScopeInjectable)]
pub struct DefaultStudyProfileService {
    study_profile_repository: Arc<dyn StudyProfileRepository>,
    meta_repository: Arc<dyn MetaRepository>,
    card_memory_state_service: Arc<dyn CardMemoryStateService>,
    event_manager: Arc<dyn EventManager>,
}

#[async_trait]
impl StudyProfileService for DefaultStudyProfileService {
    async fn list_profiles(&self) -> Result<Vec<StudyProfile>, RepositoryError> {
        self.study_profile_repository.get_all().await
    }

    async fn create_profile(
        &self,
        fields: StudyProfileFields,
    ) -> Result<StudyProfile, StudyProfileServiceError> {
        validate_limits(&fields)?;
        let fsrs_params = validate_fsrs_params(fields.fsrs_params)?
            .unwrap_or_else(|| FsrsVersion::Fsrs7.default_params());
        let now = Utc::now();
        let profile = StudyProfile {
            id: Uuid::new_v4(),
            created_at: now,
            modified_at: now,
            name: fields.name,
            is_default: false,
            desired_retention: fields.desired_retention,
            fsrs_params: Some(fsrs_params),
            learning_steps: fields.learning_steps,
            relearning_steps: fields.relearning_steps,
            learning_asset_schedule: fields.learning_asset_schedule,
            extract_schedule: fields.extract_schedule,
            maximum_interval_days: fields.maximum_interval_days,
            new_cards_per_day: fields.new_cards_per_day,
            leech_threshold: fields.leech_threshold,
            leech_action: fields.leech_action,
            card_initial_interval_days: fields.card_initial_interval_days,
            bury_new_siblings: fields.bury_new_siblings,
            bury_review_siblings: fields.bury_review_siblings,
            priority_inheritance_policy: fields.priority_inheritance_policy,
            recall_enabled: fields.recall_enabled,
            recall_heading_level: fields.recall_heading_level,
            recall_min_words: fields.recall_min_words,
        };
        self.study_profile_repository.create(&profile).await?;
        self.emit_profiles_changed().await;
        Ok(profile)
    }

    async fn update_profile(
        &self,
        id: Uuid,
        fields: StudyProfileFields,
    ) -> Result<StudyProfile, StudyProfileServiceError> {
        validate_limits(&fields)?;
        let existing = self.study_profile_repository.get_by_id(id).await?;
        // What moves the due queue, so a change refreshes the preview and a running session.
        let existing_queue_settings = (
            existing.new_cards_per_day,
            existing.bury_new_siblings,
            existing.bury_review_siblings,
        );
        let fsrs_params =
            validate_fsrs_params(fields.fsrs_params)?.or_else(|| existing.fsrs_params.clone());
        // Only new weights can change memory states, so only they need the cards' weights read first.
        let weights_before = if fsrs_params != existing.fsrs_params {
            Some(
                self.card_memory_state_service
                    .card_weights(CardScope::All)
                    .await?,
            )
        } else {
            None
        };
        let profile = StudyProfile {
            desired_retention: fields.desired_retention,
            fsrs_params,
            learning_steps: fields.learning_steps,
            relearning_steps: fields.relearning_steps,
            learning_asset_schedule: fields.learning_asset_schedule,
            extract_schedule: fields.extract_schedule,
            maximum_interval_days: fields.maximum_interval_days,
            new_cards_per_day: fields.new_cards_per_day,
            leech_threshold: fields.leech_threshold,
            leech_action: fields.leech_action,
            card_initial_interval_days: fields.card_initial_interval_days,
            bury_new_siblings: fields.bury_new_siblings,
            bury_review_siblings: fields.bury_review_siblings,
            priority_inheritance_policy: fields.priority_inheritance_policy,
            recall_enabled: fields.recall_enabled,
            recall_heading_level: fields.recall_heading_level,
            recall_min_words: fields.recall_min_words,
            ..existing
        };
        self.study_profile_repository.update(&profile).await?;
        if let Some(weights_before) = weights_before {
            self.card_memory_state_service
                .rebuild_changed(weights_before)
                .await?;
        }
        self.emit_profiles_changed().await;
        let queue_settings = (
            profile.new_cards_per_day,
            profile.bury_new_siblings,
            profile.bury_review_siblings,
        );
        if queue_settings != existing_queue_settings {
            emit_element_due_changed(&self.event_manager).await;
        }
        Ok(profile)
    }

    async fn rename_profile(
        &self,
        id: Uuid,
        name: String,
    ) -> Result<StudyProfile, RepositoryError> {
        let existing = self.study_profile_repository.get_by_id(id).await?;
        let profile = StudyProfile { name, ..existing };
        self.study_profile_repository.update(&profile).await?;
        self.emit_profiles_changed().await;
        Ok(profile)
    }

    async fn delete_profile(&self, id: Uuid) -> Result<(), StudyProfileServiceError> {
        let weights_before = self
            .card_memory_state_service
            .card_weights(CardScope::All)
            .await?;
        self.study_profile_repository.delete(id).await?;
        // Its cards now use the default profile's weights.
        self.card_memory_state_service
            .rebuild_changed(weights_before)
            .await?;
        self.emit_profiles_changed().await;
        // Its cards now use the default profile's new card allowance.
        emit_element_due_changed(&self.event_manager).await;
        Ok(())
    }

    async fn clone_profile(&self, id: Uuid) -> Result<StudyProfile, RepositoryError> {
        let existing = self.study_profile_repository.get_by_id(id).await?;
        let now = Utc::now();
        let clone = StudyProfile {
            id: Uuid::new_v4(),
            created_at: now,
            modified_at: now,
            name: format!("{} (copy)", existing.name),
            is_default: false,
            ..existing
        };
        self.study_profile_repository.create(&clone).await?;
        self.emit_profiles_changed().await;
        Ok(clone)
    }

    async fn set_default_profile(
        &self,
        id: Uuid,
    ) -> Result<StudyProfile, StudyProfileServiceError> {
        let weights_before = self
            .card_memory_state_service
            .card_weights(CardScope::All)
            .await?;
        self.study_profile_repository.clear_default().await?;
        let profile = StudyProfile {
            is_default: true,
            ..self.study_profile_repository.get_by_id(id).await?
        };
        self.study_profile_repository.update(&profile).await?;
        self.card_memory_state_service
            .rebuild_changed(weights_before)
            .await?;
        self.emit_profiles_changed().await;
        emit_element_due_changed(&self.event_manager).await;
        Ok(profile)
    }

    async fn assign_profile(
        &self,
        element_id: ElementId,
        profile_id: Option<Uuid>,
    ) -> Result<(), StudyProfileServiceError> {
        let weights_before = self
            .card_memory_state_service
            .card_weights(CardScope::Under(vec![element_id.id()]))
            .await?;
        self.meta_repository
            .set_study_profile(element_id, profile_id)
            .await?;
        self.card_memory_state_service
            .rebuild_changed(weights_before)
            .await?;
        emit_element_due_changed(&self.event_manager).await;
        Ok(())
    }

    async fn assign_profile_many(
        &self,
        element_ids: Vec<ElementId>,
        profile_id: Option<Uuid>,
    ) -> Result<(), StudyProfileServiceError> {
        let scope = CardScope::Under(element_ids.iter().map(ElementId::id).collect());
        let weights_before = self.card_memory_state_service.card_weights(scope).await?;
        for element_id in element_ids {
            self.meta_repository
                .set_study_profile(element_id, profile_id)
                .await?;
        }
        self.card_memory_state_service
            .rebuild_changed(weights_before)
            .await?;
        emit_element_due_changed(&self.event_manager).await;
        Ok(())
    }
}

impl DefaultStudyProfileService {
    async fn emit_profiles_changed(&self) {
        self.event_manager
            .push(STUDY_PROFILES_CHANGED_EVENT, serde_json::Value::Null)
            .await;
    }
}

fn validate_fsrs_params(
    params: Option<Vec<f32>>,
) -> Result<Option<Vec<f32>>, StudyProfileServiceError> {
    match params {
        Some(params) if FsrsVersion::from_param_count(params.len()).is_none() => {
            Err(StudyProfileServiceError::InvalidFsrsParamCount {
                actual: params.len(),
            })
        }
        params => Ok(params),
    }
}

fn validate_limits(fields: &StudyProfileFields) -> Result<(), StudyProfileServiceError> {
    if !(1..=MAX_MAXIMUM_INTERVAL_DAYS).contains(&fields.maximum_interval_days) {
        return Err(StudyProfileServiceError::InvalidMaximumInterval {
            actual: fields.maximum_interval_days,
        });
    }
    // Bounded so adding it to today can't overflow chrono's date range.
    let interval_range = 0.0..=MAX_MAXIMUM_INTERVAL_DAYS as f32;
    for days in [
        fields.learning_asset_schedule.initial_interval_days,
        fields.extract_schedule.initial_interval_days,
        fields.card_initial_interval_days,
    ] {
        if !interval_range.contains(&days) {
            return Err(StudyProfileServiceError::InvalidInitialInterval { actual: days });
        }
    }
    for schedule in [fields.learning_asset_schedule, fields.extract_schedule] {
        if !interval_range.contains(&schedule.min_interval_days) {
            return Err(StudyProfileServiceError::InvalidMinInterval {
                actual: schedule.min_interval_days,
            });
        }
        if !(0.0..=MAX_INTERVAL_MULTIPLIER).contains(&schedule.initial_interval_multiplier) {
            return Err(StudyProfileServiceError::InvalidIntervalMultiplier {
                actual: schedule.initial_interval_multiplier,
            });
        }
    }
    if fields.new_cards_per_day > MAX_NEW_CARDS_PER_DAY {
        return Err(StudyProfileServiceError::InvalidNewCardsPerDay {
            actual: fields.new_cards_per_day,
        });
    }
    if fields.leech_threshold > MAX_LEECH_THRESHOLD {
        return Err(StudyProfileServiceError::InvalidLeechThreshold {
            actual: fields.leech_threshold,
        });
    }
    if !(1..=MAX_RECALL_HEADING_LEVEL).contains(&fields.recall_heading_level) {
        return Err(StudyProfileServiceError::InvalidRecallHeadingLevel {
            actual: fields.recall_heading_level,
        });
    }
    if fields.recall_min_words > MAX_RECALL_MIN_WORDS {
        return Err(StudyProfileServiceError::InvalidRecallMinWords {
            actual: fields.recall_min_words,
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::name_source::NameSource;
    use crate::study::value_objects::priority_inheritance_policy::PriorityInheritancePolicy;
    use crate::study::value_objects::reading_schedule::ReadingSchedule;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};

    use crate::{
        common::event_manager::{EventManager, MockEventManager},
        elements::value_objects::meta::Meta,
        infrastructure::repositories::sqlite::{
            sqlite_card_review_log_repository::SqliteCardReviewLogRepository,
            sqlite_card_review_repository::SqliteCardReviewRepository,
            sqlite_meta_repository::SqliteMetaRepository,
            sqlite_study_profile_repository::SqliteStudyProfileRepository,
        },
        study::{
            repositories::{
                card_review_log_repository::CardReviewLogRepository,
                card_review_repository::CardReviewRepository,
            },
            services::{
                implementations::{
                    default_card_memory_state_service::DefaultCardMemoryStateService,
                    default_profile_resolution_service::DefaultProfileResolutionService,
                },
                profile_resolution_service::ProfileResolutionService,
            },
        },
        test_utils::create_test_injector,
    };

    use super::*;
    use crate::study::entities::study_profile::DEFAULT_MAXIMUM_INTERVAL_DAYS;
    use crate::study::events::element_due_changed_event::ELEMENT_DUE_CHANGED_EVENT;

    fn permissive_event_manager() -> Arc<dyn EventManager> {
        let mut mock = MockEventManager::new();
        mock.expect_push().returning(|_, _| Box::pin(async {}));
        Arc::new(mock)
    }

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        injector.register_singleton::<dyn EventManager>(permissive_event_manager());
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn StudyProfileRepository,
            SqliteStudyProfileRepository
        );
        register_scope!(
            injector,
            dyn CardReviewRepository,
            SqliteCardReviewRepository
        );
        register_scope!(
            injector,
            dyn CardReviewLogRepository,
            SqliteCardReviewLogRepository
        );
        register_scope!(
            injector,
            dyn ProfileResolutionService,
            DefaultProfileResolutionService
        );
        register_scope!(
            injector,
            dyn CardMemoryStateService,
            DefaultCardMemoryStateService
        );
        register_scope!(
            injector,
            dyn StudyProfileService,
            DefaultStudyProfileService
        );
        injector
    }

    fn make_fields(name: &str) -> StudyProfileFields {
        StudyProfileFields {
            name: name.into(),
            desired_retention: 0.9,
            fsrs_params: None,
            learning_steps: None,
            relearning_steps: None,
            learning_asset_schedule: ReadingSchedule::LEARNING_ASSET_DEFAULT,
            extract_schedule: ReadingSchedule::EXTRACT_DEFAULT,
            maximum_interval_days: DEFAULT_MAXIMUM_INTERVAL_DAYS,
            new_cards_per_day: crate::study::entities::study_profile::DEFAULT_NEW_CARDS_PER_DAY,
            leech_threshold: crate::study::entities::study_profile::DEFAULT_LEECH_THRESHOLD,
            leech_action: crate::study::value_objects::leech_action::LeechAction::TagOnly,
            card_initial_interval_days: 1.0,
            bury_new_siblings: false,
            bury_review_siblings: false,
            recall_enabled: true,
            recall_heading_level: 2,
            recall_min_words: 200,
            priority_inheritance_policy: PriorityInheritancePolicy::default(),
        }
    }

    #[tokio::test]
    async fn create_profile_valid_fields_returns_non_default_profile() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;

        // Act

        let profile = service.create_profile(make_fields("Custom")).await.unwrap();

        // Assert

        assert_eq!("Custom", profile.name);
        assert!(!profile.is_default);
    }

    #[tokio::test]
    async fn update_profile_existing_profile_changes_fields_but_keeps_name() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();
        let fields = StudyProfileFields {
            new_cards_per_day: 7,
            ..make_fields("Stale")
        };

        // Act

        let updated = service.update_profile(profile.id, fields).await.unwrap();

        // Assert

        assert_eq!(7, updated.new_cards_per_day);
        assert_eq!("Custom", updated.name);
    }

    /// A service whose pushed event names are recorded.
    async fn recording_service(
        scope: &injector::injector_scope::InjectorScope<'_>,
    ) -> (
        DefaultStudyProfileService,
        Arc<std::sync::Mutex<Vec<String>>>,
    ) {
        let events = Arc::new(std::sync::Mutex::new(Vec::new()));
        let recorded = events.clone();
        let mut event_manager = MockEventManager::new();
        event_manager.expect_push().returning(move |name, _| {
            recorded.lock().unwrap().push(name.to_string());
            Box::pin(async {})
        });
        let service = DefaultStudyProfileService {
            study_profile_repository: scope.resolve::<dyn StudyProfileRepository>().await,
            meta_repository: scope.resolve::<dyn MetaRepository>().await,
            card_memory_state_service: scope.resolve::<dyn CardMemoryStateService>().await,
            event_manager: Arc::new(event_manager),
        };
        (service, events)
    }

    #[tokio::test]
    async fn update_profile_new_cards_per_day_changed_emits_due_changed() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let (service, events) = recording_service(&scope).await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();
        events.lock().unwrap().clear();
        let fields = StudyProfileFields {
            new_cards_per_day: profile.new_cards_per_day + 1,
            ..make_fields("Custom")
        };

        // Act

        service.update_profile(profile.id, fields).await.unwrap();

        // Assert

        assert!(
            events
                .lock()
                .unwrap()
                .iter()
                .any(|name| name == ELEMENT_DUE_CHANGED_EVENT)
        );
    }

    #[tokio::test]
    async fn update_profile_new_cards_per_day_unchanged_does_not_emit_due_changed() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let (service, events) = recording_service(&scope).await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();
        events.lock().unwrap().clear();
        let fields = StudyProfileFields {
            desired_retention: 0.85,
            ..make_fields("Custom")
        };

        // Act

        service.update_profile(profile.id, fields).await.unwrap();

        // Assert

        assert!(
            !events
                .lock()
                .unwrap()
                .iter()
                .any(|name| name == ELEMENT_DUE_CHANGED_EVENT)
        );
    }

    #[tokio::test]
    async fn rename_profile_existing_profile_changes_only_name() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let fields = StudyProfileFields {
            desired_retention: 0.85,
            new_cards_per_day: 7,
            ..make_fields("Custom")
        };
        let profile = service.create_profile(fields).await.unwrap();

        // Act

        service
            .rename_profile(profile.id, "Renamed".into())
            .await
            .unwrap();

        // Assert

        let stored = service
            .list_profiles()
            .await
            .unwrap()
            .into_iter()
            .find(|candidate| candidate.id == profile.id)
            .unwrap();
        assert_eq!("Renamed", stored.name);
        assert_eq!(0.85, stored.desired_retention);
        assert_eq!(7, stored.new_cards_per_day);
    }

    #[tokio::test]
    async fn update_profile_with_fsrs_params_replaces_weights() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();
        let weights: Vec<f32> = (0..FsrsVersion::Fsrs6.param_count())
            .map(|i| i as f32 * 0.1)
            .collect();
        let mut fields = make_fields("Custom");
        fields.fsrs_params = Some(weights.clone());

        // Act

        let updated = service.update_profile(profile.id, fields).await.unwrap();

        // Assert

        assert_eq!(Some(weights), updated.fsrs_params);
    }

    #[tokio::test]
    async fn update_profile_with_fsrs7_params_switches_to_fsrs7() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let mut fields = make_fields("Custom");
        fields.fsrs_params = Some(FsrsVersion::Fsrs6.default_params());
        let profile = service.create_profile(fields).await.unwrap();
        let mut fields = make_fields("Custom");
        fields.fsrs_params = Some(FsrsVersion::Fsrs7.default_params());

        // Act

        let updated = service.update_profile(profile.id, fields).await.unwrap();

        // Assert

        assert_eq!(
            Some(FsrsVersion::Fsrs7.default_params()),
            updated.fsrs_params
        );
    }

    #[tokio::test]
    async fn update_profile_with_wrong_fsrs_param_count_returns_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();
        let mut fields = make_fields("Custom");
        fields.fsrs_params = Some(vec![0.1, 0.2, 0.3]);

        // Act

        let result = service.update_profile(profile.id, fields).await;

        // Assert

        assert!(matches!(
            result,
            Err(StudyProfileServiceError::InvalidFsrsParamCount { actual: 3 })
        ));
    }

    #[tokio::test]
    async fn create_profile_zero_maximum_interval_returns_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let mut fields = make_fields("Custom");
        fields.maximum_interval_days = 0;

        // Act

        let result = service.create_profile(fields).await;

        // Assert

        assert!(matches!(
            result,
            Err(StudyProfileServiceError::InvalidMaximumInterval { actual: 0 })
        ));
    }

    #[tokio::test]
    async fn update_profile_maximum_interval_above_limit_returns_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();
        let mut fields = make_fields("Custom");
        fields.maximum_interval_days = MAX_MAXIMUM_INTERVAL_DAYS + 1;

        // Act

        let result = service.update_profile(profile.id, fields).await;

        // Assert

        assert!(matches!(
            result,
            Err(StudyProfileServiceError::InvalidMaximumInterval { .. })
        ));
    }

    #[tokio::test]
    async fn create_profile_card_initial_interval_above_limit_returns_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let mut fields = make_fields("Custom");
        fields.card_initial_interval_days = 1e8;

        // Act

        let result = service.create_profile(fields).await;

        // Assert

        assert!(matches!(
            result,
            Err(StudyProfileServiceError::InvalidInitialInterval { .. })
        ));
    }

    #[tokio::test]
    async fn update_profile_negative_initial_interval_returns_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();
        let mut fields = make_fields("Custom");
        fields.learning_asset_schedule.initial_interval_days = -1.0;

        // Act

        let result = service.update_profile(profile.id, fields).await;

        // Assert

        assert!(matches!(
            result,
            Err(StudyProfileServiceError::InvalidInitialInterval { .. })
        ));
    }

    #[tokio::test]
    async fn update_profile_negative_extract_initial_interval_returns_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();
        let mut fields = make_fields("Custom");
        fields.extract_schedule.initial_interval_days = -1.0;

        // Act

        let result = service.update_profile(profile.id, fields).await;

        // Assert

        assert!(matches!(
            result,
            Err(StudyProfileServiceError::InvalidInitialInterval { .. })
        ));
    }

    #[tokio::test]
    async fn create_profile_extract_min_interval_too_large_returns_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let mut fields = make_fields("Custom");
        fields.extract_schedule.min_interval_days = 1e9;

        // Act

        let result = service.create_profile(fields).await;

        // Assert

        assert!(matches!(
            result,
            Err(StudyProfileServiceError::InvalidMinInterval { .. })
        ));
    }

    #[tokio::test]
    async fn create_profile_interval_multiplier_too_large_returns_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let mut fields = make_fields("Custom");
        fields.learning_asset_schedule.initial_interval_multiplier = MAX_INTERVAL_MULTIPLIER + 1.0;

        // Act

        let result = service.create_profile(fields).await;

        // Assert

        assert!(matches!(
            result,
            Err(StudyProfileServiceError::InvalidIntervalMultiplier { .. })
        ));
    }

    #[tokio::test]
    async fn create_profile_nan_interval_multiplier_returns_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let mut fields = make_fields("Custom");
        fields.extract_schedule.initial_interval_multiplier = f32::NAN;

        // Act

        let result = service.create_profile(fields).await;

        // Assert

        assert!(matches!(
            result,
            Err(StudyProfileServiceError::InvalidIntervalMultiplier { .. })
        ));
    }

    #[tokio::test]
    async fn update_profile_without_fsrs_params_keeps_existing_weights() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();

        // Act

        let updated = service
            .update_profile(profile.id, make_fields("Renamed"))
            .await
            .unwrap();

        // Assert

        assert_eq!(profile.fsrs_params, updated.fsrs_params);
    }

    #[tokio::test]
    async fn delete_profile_existing_profile_removes_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();

        // Act

        service.delete_profile(profile.id).await.unwrap();
        let remaining = service.list_profiles().await.unwrap();

        // Assert

        assert!(!remaining.iter().any(|p| p.id == profile.id));
    }

    #[tokio::test]
    async fn clone_profile_existing_profile_creates_copy_with_new_id() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();

        // Act

        let clone = service.clone_profile(profile.id).await.unwrap();

        // Assert

        assert_ne!(profile.id, clone.id);
        assert_eq!("Custom (copy)", clone.name);
        assert!(!clone.is_default);
    }

    #[tokio::test]
    async fn set_default_profile_new_profile_clears_previous_default() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let first = service.create_profile(make_fields("First")).await.unwrap();
        let second = service.create_profile(make_fields("Second")).await.unwrap();
        service.set_default_profile(first.id).await.unwrap();

        // Act

        service.set_default_profile(second.id).await.unwrap();

        // Assert

        let profiles = service.list_profiles().await.unwrap();
        let first = profiles.iter().find(|p| p.id == first.id).unwrap();
        let second = profiles.iter().find(|p| p.id == second.id).unwrap();
        assert!(!first.is_default);
        assert!(second.is_default);
    }

    #[tokio::test]
    async fn assign_profile_element_sets_direct_profile() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();

        let folder_id = ElementId::Folder(Uuid::new_v4());
        meta_repo
            .create_meta(&Meta {
                element_id: folder_id,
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
            })
            .await
            .unwrap();

        // Act

        service
            .assign_profile(folder_id, Some(profile.id))
            .await
            .unwrap();

        // Assert

        let meta = meta_repo.get_by_id(folder_id.id()).await.unwrap();
        assert_eq!(Some(profile.id), meta.study_profile_id);
    }

    #[tokio::test]
    async fn assign_profile_many_multiple_elements_sets_profile_on_each() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let service = scope.resolve::<dyn StudyProfileService>().await;
        let profile = service.create_profile(make_fields("Custom")).await.unwrap();

        let make_folder = |id: ElementId| Meta {
            element_id: id,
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
        };
        let first_id = ElementId::Folder(Uuid::new_v4());
        let second_id = ElementId::Folder(Uuid::new_v4());
        meta_repo.create_meta(&make_folder(first_id)).await.unwrap();
        meta_repo
            .create_meta(&make_folder(second_id))
            .await
            .unwrap();

        // Act

        service
            .assign_profile_many(vec![first_id, second_id], Some(profile.id))
            .await
            .unwrap();

        // Assert

        let first_meta = meta_repo.get_by_id(first_id.id()).await.unwrap();
        let second_meta = meta_repo.get_by_id(second_id.id()).await.unwrap();
        assert_eq!(Some(profile.id), first_meta.study_profile_id);
        assert_eq!(Some(profile.id), second_meta.study_profile_id);
    }
}
