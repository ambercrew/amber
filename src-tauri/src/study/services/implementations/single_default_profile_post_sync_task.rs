use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;

use crate::common::event_manager::EventManager;
use crate::study::entities::study_profile::StudyProfile;
use crate::study::events::element_due_changed_event::emit_element_due_changed;
use crate::study::events::study_profiles_changed_event::STUDY_PROFILES_CHANGED_EVENT;
use crate::study::repositories::study_profile_repository::StudyProfileRepository;
use crate::sync::post_sync_task::{PostSyncTask, PostSyncTaskError};

/// Restores "exactly one default study profile" after a sync, which row-level LWW can break. Picks by
/// `created_at` and `id`, as `modified_at` is rewritten locally whenever a row is applied. Doesn't
/// rebuild memory states: a conflict between two devices' defaults is too rare to be worth it.
#[derive(ScopeInjectable)]
pub struct SingleDefaultProfilePostSyncTask {
    study_profile_repository: Arc<dyn StudyProfileRepository>,
    event_manager: Arc<dyn EventManager>,
}

#[async_trait]
impl PostSyncTask for SingleDefaultProfilePostSyncTask {
    fn name(&self) -> &'static str {
        "single default study profile"
    }

    async fn run(&self) -> Result<(), PostSyncTaskError> {
        let profiles = self.study_profile_repository.get_all().await?;
        let defaults: Vec<&StudyProfile> = profiles
            .iter()
            .filter(|profile| profile.is_default)
            .collect();

        // Nothing to repair, and nothing to promote when there is no profile at
        // all — the seeded profile arrives with the rest of the pull.
        if defaults.len() == 1 || profiles.is_empty() {
            return Ok(());
        }

        let winner = if defaults.is_empty() {
            // Same fallback `get_default_or_oldest` already applies when no
            // profile is flagged, made explicit so every device agrees.
            oldest(profiles.iter())
        } else {
            // Of several claimants, the most recently created one is kept: it is
            // the profile a user most plausibly created and made default last.
            newest(defaults.into_iter())
        };

        let Some(winner) = winner else {
            return Ok(());
        };

        log::info!(
            "Post-sync repair: making study profile {} the single default",
            winner.id
        );
        self.study_profile_repository.clear_default().await?;
        self.study_profile_repository
            .update(&StudyProfile {
                is_default: true,
                ..winner.clone()
            })
            .await?;
        self.event_manager
            .push(STUDY_PROFILES_CHANGED_EVENT, serde_json::Value::Null)
            .await;
        emit_element_due_changed(&self.event_manager).await;

        Ok(())
    }
}

fn oldest<'a>(profiles: impl Iterator<Item = &'a StudyProfile>) -> Option<&'a StudyProfile> {
    profiles.min_by_key(|profile| (profile.created_at, profile.id))
}

fn newest<'a>(profiles: impl Iterator<Item = &'a StudyProfile>) -> Option<&'a StudyProfile> {
    profiles.max_by_key(|profile| (profile.created_at, profile.id))
}

#[cfg(test)]
mod tests {
    use crate::study::value_objects::priority_inheritance_policy::PriorityInheritancePolicy;
    use crate::study::value_objects::reading_schedule::ReadingSchedule;
    use chrono::{DateTime, TimeZone, Utc};
    use injector::{injector::Injector, register_scope};
    use uuid::Uuid;

    use crate::elements::repositories::meta_repository::MetaRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_meta_repository::SqliteMetaRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_study_profile_repository::SqliteStudyProfileRepository;
    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn StudyProfileRepository,
            SqliteStudyProfileRepository
        );
        register_scope!(injector, SingleDefaultProfilePostSyncTask);
        injector
    }

    fn created_at(day: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 1, day, 12, 0, 0).unwrap()
    }

    fn make_profile(id: Uuid, created_at: DateTime<Utc>, is_default: bool) -> StudyProfile {
        StudyProfile {
            id,
            created_at,
            modified_at: created_at,
            name: format!("Profile {id}"),
            is_default,
            desired_retention: 0.9,
            fsrs_params: None,
            learning_steps: None,
            relearning_steps: None,
            learning_asset_schedule: ReadingSchedule::LEARNING_ASSET_DEFAULT,
            extract_schedule: ReadingSchedule::EXTRACT_DEFAULT,
            maximum_interval_days:
                crate::study::entities::study_profile::DEFAULT_MAXIMUM_INTERVAL_DAYS,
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

    async fn default_profile_ids(repository: &dyn StudyProfileRepository) -> Vec<Uuid> {
        repository
            .get_all()
            .await
            .unwrap()
            .into_iter()
            .filter(|profile| profile.is_default)
            .map(|profile| profile.id)
            .collect()
    }

    #[tokio::test]
    async fn run_several_default_profiles_keeps_only_the_most_recently_created_one() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn StudyProfileRepository>().await;
        let older = make_profile(Uuid::new_v4(), created_at(1), true);
        let newer = make_profile(Uuid::new_v4(), created_at(2), true);
        repository.create(&older).await.unwrap();
        repository.create(&newer).await.unwrap();
        let subject = scope.resolve::<SingleDefaultProfilePostSyncTask>().await;

        // Act

        subject.run().await.unwrap();

        // Assert

        assert_eq!(vec![newer.id], default_profile_ids(&*repository).await);
    }

    #[tokio::test]
    async fn run_default_profiles_created_at_the_same_time_keeps_the_highest_id() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn StudyProfileRepository>().await;
        let lower_id = make_profile(Uuid::from_u128(1), created_at(1), true);
        let higher_id = make_profile(Uuid::from_u128(2), created_at(1), true);
        repository.create(&lower_id).await.unwrap();
        repository.create(&higher_id).await.unwrap();
        let subject = scope.resolve::<SingleDefaultProfilePostSyncTask>().await;

        // Act

        subject.run().await.unwrap();

        // Assert

        assert_eq!(vec![higher_id.id], default_profile_ids(&*repository).await);
    }

    #[tokio::test]
    async fn run_no_default_profile_promotes_the_oldest_profile() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn StudyProfileRepository>().await;
        let oldest = make_profile(Uuid::new_v4(), created_at(1), false);
        let newer = make_profile(Uuid::new_v4(), created_at(2), false);
        repository.create(&oldest).await.unwrap();
        repository.create(&newer).await.unwrap();
        let subject = scope.resolve::<SingleDefaultProfilePostSyncTask>().await;

        // Act

        subject.run().await.unwrap();

        // Assert

        assert_eq!(vec![oldest.id], default_profile_ids(&*repository).await);
    }

    #[tokio::test]
    async fn run_exactly_one_default_profile_leaves_the_default_untouched() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn StudyProfileRepository>().await;
        let default = make_profile(Uuid::new_v4(), created_at(2), true);
        let other = make_profile(Uuid::new_v4(), created_at(1), false);
        repository.create(&default).await.unwrap();
        repository.create(&other).await.unwrap();
        let subject = scope.resolve::<SingleDefaultProfilePostSyncTask>().await;

        // Act

        subject.run().await.unwrap();

        // Assert

        assert_eq!(vec![default.id], default_profile_ids(&*repository).await);
    }

    #[tokio::test]
    async fn run_no_profiles_at_all_does_nothing() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn StudyProfileRepository>().await;
        let subject = scope.resolve::<SingleDefaultProfilePostSyncTask>().await;

        // Act

        subject.run().await.unwrap();

        // Assert

        assert!(repository.get_all().await.unwrap().is_empty());
    }
}
