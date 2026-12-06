use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use fsrs::{FSRS, FSRSItem, MemoryState};
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::event_manager::EventManager;
use crate::study::entities::card_review::CardReview;
use crate::study::entities::card_review_log::CardReviewLog;
use crate::study::events::card_memory_states_changed_event::CARD_MEMORY_STATES_CHANGED_EVENT;
use crate::study::repositories::card_review_log_repository::CardReviewLogRepository;
use crate::study::repositories::card_review_repository::CardReviewRepository;
use crate::study::repositories::study_profile_repository::StudyProfileRepository;
use crate::study::services::card_memory_state_service::{
    CardMemoryStateError, CardMemoryStateService,
};
use crate::study::services::profile_resolution_service::ProfileResolutionService;
use crate::study::utils::fsrs_reviews::to_fsrs_reviews;
use crate::study::value_objects::card_state::CardState;
use crate::study::value_objects::card_weights::{CardScope, CardWeights};
use crate::study::value_objects::fsrs_version::FsrsVersion;

/// Retention assumed for a card's reviews that left no log, as Anki's default historical retention.
const HISTORICAL_RETENTION: f32 = 0.9;
/// SM-2's starting ease, which FSRS-6 maps to a difficulty when a card has no log to replay.
const DEFAULT_EASE: f32 = 2.5;
/// Below this relative change a rebuilt state is kept as stored, so float noise writes nothing.
const TOLERANCE: f32 = 1e-4;

#[derive(ScopeInjectable)]
pub struct DefaultCardMemoryStateService {
    card_review_repository: Arc<dyn CardReviewRepository>,
    card_review_log_repository: Arc<dyn CardReviewLogRepository>,
    study_profile_repository: Arc<dyn StudyProfileRepository>,
    profile_resolution_service: Arc<dyn ProfileResolutionService>,
    event_manager: Arc<dyn EventManager>,
}

#[async_trait]
impl CardMemoryStateService for DefaultCardMemoryStateService {
    async fn card_weights(&self, scope: CardScope) -> Result<CardWeights, CardMemoryStateError> {
        let reviews = self.reviewed_cards(&scope).await?;
        self.weights_of(scope, &reviews).await
    }

    async fn rebuild_changed(&self, before: CardWeights) -> Result<usize, CardMemoryStateError> {
        let reviews = self.reviewed_cards(&before.scope).await?;
        let after = self.weights_of(before.scope.clone(), &reviews).await?;
        let changed: HashSet<Uuid> = after.changed_since(&before).into_iter().collect();
        if changed.is_empty() {
            return Ok(0);
        }
        let card_ids: Vec<Uuid> = changed.iter().copied().collect();
        let histories = histories(
            self.card_review_log_repository
                .get_card_histories_of(&card_ids)
                .await?,
            &self.card_review_repository.get_reset_times().await?,
        );
        let mut models: HashMap<Uuid, Option<(FsrsVersion, FSRS)>> = HashMap::new();

        let mut rebuilt = 0;
        for review in reviews {
            if !changed.contains(&review.card_id) {
                continue;
            }
            let Some((&profile_id, weights)) = after
                .profiles
                .get(&review.card_id)
                .and_then(|id| Some((id, after.weights.get(id)?)))
            else {
                continue;
            };
            let Some((version, fsrs)) = models.entry(profile_id).or_insert_with(|| model(weights))
            else {
                continue;
            };
            let logs = histories
                .get(&review.card_id)
                .map_or(&[][..], Vec::as_slice);
            let state = match memory_state(fsrs, *version, &review, logs) {
                Ok(state) => state,
                Err(error) => {
                    log::warn!("Kept card {}'s memory state: {error}", review.card_id);
                    continue;
                }
            };
            if !differs(&review, &state) {
                continue;
            }
            let review = CardReview {
                stability: state.stability,
                stability_fast: state.stability_fast,
                difficulty: state.difficulty,
                ..review
            };
            self.card_review_repository.upsert(&review).await?;
            rebuilt += 1;
        }
        log::info!(
            "Rebuilt {rebuilt} of {} cards' memory states for their new weights",
            changed.len()
        );
        if rebuilt > 0 {
            self.event_manager
                .push(CARD_MEMORY_STATES_CHANGED_EVENT, serde_json::Value::Null)
                .await;
        }
        Ok(rebuilt)
    }
}

impl DefaultCardMemoryStateService {
    /// New cards have no memory state to rebuild.
    async fn reviewed_cards(
        &self,
        scope: &CardScope,
    ) -> Result<Vec<CardReview>, CardMemoryStateError> {
        let reviews = match scope {
            CardScope::All => self.card_review_repository.get_all().await?,
            CardScope::Under(element_ids) => {
                self.card_review_repository.get_under(element_ids).await?
            }
        };
        Ok(reviews
            .into_iter()
            .filter(|review| review.state != CardState::New)
            .collect())
    }

    async fn weights_of(
        &self,
        scope: CardScope,
        reviews: &[CardReview],
    ) -> Result<CardWeights, CardMemoryStateError> {
        if reviews.is_empty() {
            return Ok(CardWeights {
                scope,
                ..CardWeights::default()
            });
        }
        let card_ids: Vec<Uuid> = reviews.iter().map(|review| review.card_id).collect();
        let profiles = self
            .profile_resolution_service
            .resolve_profile_ids(&card_ids)
            .await?;
        let weights = self
            .study_profile_repository
            .get_all()
            .await?
            .into_iter()
            .map(|profile| {
                let weights = profile
                    .fsrs_params
                    .unwrap_or_else(|| FsrsVersion::Fsrs6.default_params());
                (profile.id, weights)
            })
            .collect();
        Ok(CardWeights {
            scope,
            profiles,
            weights,
        })
    }
}

fn model(weights: &[f32]) -> Option<(FsrsVersion, FSRS)> {
    let version = FsrsVersion::from_param_count(weights.len())?;
    match FSRS::new(weights) {
        Ok(fsrs) => Some((version, fsrs)),
        Err(error) => {
            log::warn!("Kept the memory states of cards with invalid weights: {error}");
            None
        }
    }
}

/// Each card's logs since it was last reset, as earlier ones belong to the card it was before.
fn histories(
    logs: Vec<CardReviewLog>,
    reset_times: &HashMap<Uuid, DateTime<Utc>>,
) -> HashMap<Uuid, Vec<CardReviewLog>> {
    let mut histories: HashMap<Uuid, Vec<CardReviewLog>> = HashMap::new();
    for log in logs {
        let Some(card_id) = log.card_id else {
            continue;
        };
        if reset_times
            .get(&card_id)
            .is_some_and(|reset| log.reviewed_at <= *reset)
        {
            continue;
        }
        histories.entry(card_id).or_default().push(log);
    }
    histories
}

/// Replays `logs`; a card without any is approximated from its interval, as Anki does.
fn memory_state(
    fsrs: &FSRS,
    version: FsrsVersion,
    review: &CardReview,
    logs: &[CardReviewLog],
) -> Result<MemoryState, fsrs::FSRSError> {
    if logs.is_empty() {
        let interval = review.scheduled_days.max(1) as f32;
        return fsrs.memory_state_from_sm2(DEFAULT_EASE, interval, HISTORICAL_RETENTION);
    }
    let reviews = to_fsrs_reviews(logs, version);
    fsrs.memory_state(FSRSItem { reviews }, None)
}

fn differs(review: &CardReview, state: &MemoryState) -> bool {
    let changed = |stored: f32, rebuilt: f32| {
        (stored - rebuilt).abs() > TOLERANCE * stored.abs().max(rebuilt.abs()).max(1.0)
    };
    changed(review.stability, state.stability)
        || changed(review.stability_fast, state.stability_fast)
        || changed(review.difficulty, state.difficulty)
}

#[cfg(test)]
mod tests {
    use crate::study::value_objects::reading_schedule::ReadingSchedule;
    use chrono::Duration;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, injector_scope::InjectorScope, register_scope};

    use crate::elements::entities::card::Card;
    use crate::elements::repositories::card_repository::CardRepository;
    use crate::elements::repositories::meta_repository::MetaRepository;
    use crate::elements::value_objects::element_id::ElementId;
    use crate::elements::value_objects::meta::Meta;
    use crate::elements::value_objects::name_source::NameSource;
    use crate::infrastructure::repositories::sqlite::{
        sqlite_card_repository::SqliteCardRepository,
        sqlite_card_review_log_repository::SqliteCardReviewLogRepository,
        sqlite_card_review_repository::SqliteCardReviewRepository,
        sqlite_meta_repository::SqliteMetaRepository,
        sqlite_study_profile_repository::SqliteStudyProfileRepository,
    };
    use crate::study::entities::study_profile::{
        DEFAULT_LEECH_THRESHOLD, DEFAULT_MAXIMUM_INTERVAL_DAYS, DEFAULT_NEW_CARDS_PER_DAY,
        DEFAULT_RECALL_ENABLED, DEFAULT_RECALL_HEADING_LEVEL, DEFAULT_RECALL_MIN_WORDS,
        StudyProfile,
    };
    use crate::study::services::implementations::default_profile_resolution_service::DefaultProfileResolutionService;
    use crate::study::value_objects::leech_action::LeechAction;
    use crate::study::value_objects::priority_inheritance_policy::PriorityInheritancePolicy;
    use crate::study::value_objects::rating::Rating;
    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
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
            dyn StudyProfileRepository,
            SqliteStudyProfileRepository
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
        injector
    }

    async fn create_default_profile(scope: &InjectorScope<'_>, params: Vec<f32>) {
        let now = Utc::now();
        let profile = StudyProfile {
            id: Uuid::new_v4(),
            created_at: now,
            modified_at: now,
            name: "Default".into(),
            is_default: true,
            desired_retention: 0.9,
            fsrs_params: Some(params),
            learning_steps: None,
            relearning_steps: None,
            learning_asset_schedule: ReadingSchedule::LEARNING_ASSET_DEFAULT,
            extract_schedule: ReadingSchedule::EXTRACT_DEFAULT,
            maximum_interval_days: DEFAULT_MAXIMUM_INTERVAL_DAYS,
            new_cards_per_day: DEFAULT_NEW_CARDS_PER_DAY,
            leech_threshold: DEFAULT_LEECH_THRESHOLD,
            leech_action: LeechAction::TagOnly,
            card_initial_interval_days: 1.0,
            bury_new_siblings: false,
            bury_review_siblings: false,
            recall_enabled: DEFAULT_RECALL_ENABLED,
            recall_heading_level: DEFAULT_RECALL_HEADING_LEVEL,
            recall_min_words: DEFAULT_RECALL_MIN_WORDS,
            priority_inheritance_policy: PriorityInheritancePolicy::default(),
        };
        let repository = scope.resolve::<dyn StudyProfileRepository>().await;
        repository.clear_default().await.unwrap();
        repository.create(&profile).await.unwrap();
    }

    /// A review card stored with an FSRS-6 state, reviewed Good at each of `times`.
    async fn create_reviewed_card(
        scope: &InjectorScope<'_>,
        times: &[DateTime<Utc>],
    ) -> CardReview {
        let card_id = Uuid::new_v4();
        scope
            .resolve::<dyn CardRepository>()
            .await
            .create(Card {
                meta: Meta {
                    element_id: ElementId::Card(card_id),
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
                },
                front: String::new(),
                back: String::new(),
            })
            .await
            .unwrap();
        let logs = scope.resolve::<dyn CardReviewLogRepository>().await;
        for &reviewed_at in times {
            logs.create(&CardReviewLog {
                id: Uuid::new_v4(),
                card_id: Some(card_id),
                reviewed_at,
                rating: Rating::Good,
                duration_ms: None,
            })
            .await
            .unwrap();
        }
        let review = CardReview {
            card_id,
            due: Utc::now() + Duration::days(40),
            stability: 50.0,
            stability_fast: 50.0,
            difficulty: 5.0,
            reps: times.len() as u32,
            lapses: 0,
            state: CardState::Review,
            last_reviewed: times.last().copied(),
            scheduled_days: 40,
            learning_steps: 0,
        };
        let reviews = scope.resolve::<dyn CardReviewRepository>().await;
        reviews.upsert(&review).await.unwrap();
        review
    }

    fn replayed(times: &[DateTime<Utc>]) -> MemoryState {
        let logs: Vec<CardReviewLog> = times
            .iter()
            .map(|&reviewed_at| CardReviewLog {
                id: Uuid::new_v4(),
                card_id: None,
                reviewed_at,
                rating: Rating::Good,
                duration_ms: None,
            })
            .collect();
        let reviews = to_fsrs_reviews(&logs, FsrsVersion::Fsrs7);
        FSRS::new(&FsrsVersion::Fsrs7.default_params())
            .unwrap()
            .memory_state(FSRSItem { reviews }, None)
            .unwrap()
    }

    #[tokio::test]
    async fn rebuild_changed_card_switched_to_fsrs7_replays_its_logs() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_default_profile(&scope, FsrsVersion::Fsrs6.default_params()).await;
        let start = Utc::now() - Duration::days(30);
        let times = [start, start + Duration::days(1), start + Duration::days(8)];
        let stored = create_reviewed_card(&scope, &times).await;
        let service = scope.resolve::<dyn CardMemoryStateService>().await;
        let before = service.card_weights(CardScope::All).await.unwrap();
        create_default_profile(&scope, FsrsVersion::Fsrs7.default_params()).await;

        // Act

        service.rebuild_changed(before).await.unwrap();

        // Assert

        let expected = replayed(&times);
        let actual = scope
            .resolve::<dyn CardReviewRepository>()
            .await
            .get_by_card_id(stored.card_id)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(
            (
                expected.stability,
                expected.stability_fast,
                expected.difficulty,
                stored.due.timestamp()
            ),
            (
                actual.stability,
                actual.stability_fast,
                actual.difficulty,
                actual.due.timestamp()
            )
        );
    }

    #[tokio::test]
    async fn rebuild_changed_reset_card_replays_only_logs_since_the_reset() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_default_profile(&scope, FsrsVersion::Fsrs6.default_params()).await;
        let now = Utc::now();
        let before_reset = [now - Duration::days(20), now - Duration::days(10)];
        let since_reset = [now + Duration::hours(1), now + Duration::days(3)];
        let all: Vec<DateTime<Utc>> = before_reset.iter().chain(&since_reset).copied().collect();
        let stored = create_reviewed_card(&scope, &all).await;
        let reviews = scope.resolve::<dyn CardReviewRepository>().await;
        reviews.mark_reset(stored.card_id).await.unwrap();
        let service = scope.resolve::<dyn CardMemoryStateService>().await;
        let before = service.card_weights(CardScope::All).await.unwrap();
        create_default_profile(&scope, FsrsVersion::Fsrs7.default_params()).await;

        // Act

        service.rebuild_changed(before).await.unwrap();

        // Assert

        let expected = replayed(&since_reset);
        let actual = reviews
            .get_by_card_id(stored.card_id)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(
            (expected.stability, expected.stability_fast),
            (actual.stability, actual.stability_fast)
        );
    }

    #[tokio::test]
    async fn rebuild_changed_weights_unchanged_keeps_stored_state() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_default_profile(&scope, FsrsVersion::Fsrs7.default_params()).await;
        let start = Utc::now() - Duration::days(30);
        let stored = create_reviewed_card(&scope, &[start, start + Duration::days(2)]).await;
        let service = scope.resolve::<dyn CardMemoryStateService>().await;
        let before = service.card_weights(CardScope::All).await.unwrap();

        // Act

        service.rebuild_changed(before).await.unwrap();

        // Assert

        let actual = scope
            .resolve::<dyn CardReviewRepository>()
            .await
            .get_by_card_id(stored.card_id)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(stored.stability, actual.stability);
    }

    async fn stored_stability(scope: &InjectorScope<'_>, card_id: Uuid) -> f32 {
        scope
            .resolve::<dyn CardReviewRepository>()
            .await
            .get_by_card_id(card_id)
            .await
            .unwrap()
            .unwrap()
            .stability
    }

    #[tokio::test]
    async fn rebuild_changed_scoped_to_elements_leaves_other_cards() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_default_profile(&scope, FsrsVersion::Fsrs6.default_params()).await;
        let start = Utc::now() - Duration::days(30);
        let times = [start, start + Duration::days(1), start + Duration::days(8)];
        let inside = create_reviewed_card(&scope, &times).await;
        let outside = create_reviewed_card(&scope, &times).await;
        let service = scope.resolve::<dyn CardMemoryStateService>().await;
        let before = service
            .card_weights(CardScope::Under(vec![inside.card_id]))
            .await
            .unwrap();
        create_default_profile(&scope, FsrsVersion::Fsrs7.default_params()).await;

        // Act

        let rebuilt = service.rebuild_changed(before).await.unwrap();

        // Assert

        assert_eq!(
            (1, replayed(&times).stability, outside.stability),
            (
                rebuilt,
                stored_stability(&scope, inside.card_id).await,
                stored_stability(&scope, outside.card_id).await
            )
        );
    }

    #[tokio::test]
    async fn rebuild_changed_card_rebuilt_emits_memory_states_changed() {
        // Arrange

        let mut injector = initialize_test_injector().await;
        let recorded = Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
        let mut event_manager = crate::common::event_manager::MockEventManager::new();
        let sink = recorded.clone();
        event_manager.expect_push().returning(move |name, _| {
            sink.lock().unwrap().push(name.to_string());
            Box::pin(async {})
        });
        injector.register_singleton::<dyn EventManager>(Arc::new(event_manager));
        let scope = injector.start_scope();
        create_default_profile(&scope, FsrsVersion::Fsrs6.default_params()).await;
        let start = Utc::now() - Duration::days(30);
        create_reviewed_card(&scope, &[start, start + Duration::days(2)]).await;
        let service = scope.resolve::<dyn CardMemoryStateService>().await;
        let before = service.card_weights(CardScope::All).await.unwrap();
        create_default_profile(&scope, FsrsVersion::Fsrs7.default_params()).await;

        // Act

        service.rebuild_changed(before).await.unwrap();

        // Assert

        assert_eq!(
            vec![CARD_MEMORY_STATES_CHANGED_EVENT.to_string()],
            *recorded.lock().unwrap()
        );
    }
}
