use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::infrastructure::repositories::sqlite::sqlite_rows::study_profile_row::StudyProfileRow;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::study::entities::study_profile::StudyProfile;
use crate::study::repositories::study_profile_repository::StudyProfileRepository;

#[derive(ScopeInjectable)]
pub struct SqliteStudyProfileRepository {
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl StudyProfileRepository for SqliteStudyProfileRepository {
    async fn create(&self, profile: &StudyProfile) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let fsrs_params = profile
            .fsrs_params
            .as_ref()
            .map(|params| serde_json::to_string(params).expect("Cannot serialize fsrs_params"));
        let learning_steps = profile
            .learning_steps
            .as_ref()
            .map(|steps| serde_json::to_string(steps).expect("Cannot serialize learning_steps"));
        let relearning_steps = profile
            .relearning_steps
            .as_ref()
            .map(|steps| serde_json::to_string(steps).expect("Cannot serialize relearning_steps"));
        let placement = profile.priority_inheritance_policy.placement;
        let placement_kind = placement.kind();
        let placement_percentile = placement.percentile();
        let ceiling_percentile = profile.priority_inheritance_policy.ceiling_percentile;
        let leech_action = profile.leech_action.as_str();
        let learning_asset_schedule = profile.learning_asset_schedule;
        let extract_schedule = profile.extract_schedule;

        sqlx::query!(
            r#"INSERT INTO study_profiles
                (id, created_at, modified_at, name, is_default, desired_retention, fsrs_params, learning_steps, relearning_steps, maximum_interval_days, new_cards_per_day, leech_threshold, leech_action, card_initial_interval_days, bury_new_siblings, bury_review_siblings, initial_interval_multiplier, initial_interval_days, min_interval_days, extract_initial_interval_multiplier, extract_initial_interval_days, extract_min_interval_days, priority_inheritance_placement, priority_inheritance_percentile, priority_inheritance_ceiling_percentile, recall_enabled, recall_heading_level, recall_min_words)
            VALUES ($1, datetime($2), datetime($3), $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28)"#,
            profile.id.hyphenated(),
            profile.created_at,
            profile.modified_at,
            profile.name,
            profile.is_default,
            profile.desired_retention,
            fsrs_params,
            learning_steps,
            relearning_steps,
            profile.maximum_interval_days,
            profile.new_cards_per_day,
            profile.leech_threshold,
            leech_action,
            profile.card_initial_interval_days,
            profile.bury_new_siblings,
            profile.bury_review_siblings,
            learning_asset_schedule.initial_interval_multiplier,
            learning_asset_schedule.initial_interval_days,
            learning_asset_schedule.min_interval_days,
            extract_schedule.initial_interval_multiplier,
            extract_schedule.initial_interval_days,
            extract_schedule.min_interval_days,
            placement_kind,
            placement_percentile,
            ceiling_percentile,
            profile.recall_enabled,
            profile.recall_heading_level,
            profile.recall_min_words,
        )
        .execute(&mut *tx)
        .await?;

        Ok(())
    }

    async fn update(&self, profile: &StudyProfile) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let fsrs_params = profile
            .fsrs_params
            .as_ref()
            .map(|params| serde_json::to_string(params).expect("Cannot serialize fsrs_params"));
        let learning_steps = profile
            .learning_steps
            .as_ref()
            .map(|steps| serde_json::to_string(steps).expect("Cannot serialize learning_steps"));
        let relearning_steps = profile
            .relearning_steps
            .as_ref()
            .map(|steps| serde_json::to_string(steps).expect("Cannot serialize relearning_steps"));
        let placement = profile.priority_inheritance_policy.placement;
        let placement_kind = placement.kind();
        let placement_percentile = placement.percentile();
        let ceiling_percentile = profile.priority_inheritance_policy.ceiling_percentile;
        let leech_action = profile.leech_action.as_str();
        let learning_asset_schedule = profile.learning_asset_schedule;
        let extract_schedule = profile.extract_schedule;

        sqlx::query!(
            r#"UPDATE study_profiles SET
                name = $1,
                is_default = $2,
                desired_retention = $3,
                fsrs_params = $4,
                learning_steps = $5,
                relearning_steps = $6,
                maximum_interval_days = $7,
                new_cards_per_day = $8,
                leech_threshold = $9,
                leech_action = $10,
                card_initial_interval_days = $11,
                bury_new_siblings = $12,
                bury_review_siblings = $13,
                initial_interval_multiplier = $14,
                initial_interval_days = $15,
                min_interval_days = $16,
                extract_initial_interval_multiplier = $17,
                extract_initial_interval_days = $18,
                extract_min_interval_days = $19,
                priority_inheritance_placement = $20,
                priority_inheritance_percentile = $21,
                priority_inheritance_ceiling_percentile = $22,
                recall_enabled = $23,
                recall_heading_level = $24,
                recall_min_words = $25
            WHERE id = $26"#,
            profile.name,
            profile.is_default,
            profile.desired_retention,
            fsrs_params,
            learning_steps,
            relearning_steps,
            profile.maximum_interval_days,
            profile.new_cards_per_day,
            profile.leech_threshold,
            leech_action,
            profile.card_initial_interval_days,
            profile.bury_new_siblings,
            profile.bury_review_siblings,
            learning_asset_schedule.initial_interval_multiplier,
            learning_asset_schedule.initial_interval_days,
            learning_asset_schedule.min_interval_days,
            extract_schedule.initial_interval_multiplier,
            extract_schedule.initial_interval_days,
            extract_schedule.min_interval_days,
            placement_kind,
            placement_percentile,
            ceiling_percentile,
            profile.recall_enabled,
            profile.recall_heading_level,
            profile.recall_min_words,
            profile.id.hyphenated(),
        )
        .execute(&mut *tx)
        .await?;

        Ok(())
    }

    async fn delete(&self, id: Uuid) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            r#"DELETE FROM study_profiles WHERE id = $1"#,
            id.hyphenated()
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn get_by_id(&self, id: Uuid) -> Result<StudyProfile, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query_as!(
            StudyProfileRow,
            r#"SELECT
                id as "id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name,
                is_default as "is_default: bool",
                desired_retention,
                fsrs_params,
                learning_steps,
                relearning_steps,
                maximum_interval_days,
                new_cards_per_day,
                leech_threshold,
                leech_action,
                card_initial_interval_days,
                bury_new_siblings as "bury_new_siblings: bool",
                bury_review_siblings as "bury_review_siblings: bool",
                initial_interval_multiplier,
                initial_interval_days,
                min_interval_days,
                extract_initial_interval_multiplier,
                extract_initial_interval_days,
                extract_min_interval_days,
                priority_inheritance_placement,
                priority_inheritance_percentile,
                priority_inheritance_ceiling_percentile,
                recall_enabled as "recall_enabled: bool",
                recall_heading_level,
                recall_min_words
            FROM study_profiles
            WHERE id = $1"#,
            id.hyphenated()
        )
        .fetch_one(&mut *tx)
        .await?;

        Ok(row.into())
    }

    async fn get_all(&self) -> Result<Vec<StudyProfile>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query_as!(
            StudyProfileRow,
            r#"SELECT
                id as "id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name,
                is_default as "is_default: bool",
                desired_retention,
                fsrs_params,
                learning_steps,
                relearning_steps,
                maximum_interval_days,
                new_cards_per_day,
                leech_threshold,
                leech_action,
                card_initial_interval_days,
                bury_new_siblings as "bury_new_siblings: bool",
                bury_review_siblings as "bury_review_siblings: bool",
                initial_interval_multiplier,
                initial_interval_days,
                min_interval_days,
                extract_initial_interval_multiplier,
                extract_initial_interval_days,
                extract_min_interval_days,
                priority_inheritance_placement,
                priority_inheritance_percentile,
                priority_inheritance_ceiling_percentile,
                recall_enabled as "recall_enabled: bool",
                recall_heading_level,
                recall_min_words
            FROM study_profiles
            ORDER BY is_default DESC, created_at ASC"#
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows.into_iter().map(|row| row.into()).collect())
    }

    async fn clear_default(&self) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(r#"UPDATE study_profiles SET is_default = 0"#)
            .execute(&mut *tx)
            .await?;
        Ok(())
    }

    async fn get_default_or_oldest(&self) -> Result<Option<StudyProfile>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query_as!(
            StudyProfileRow,
            r#"SELECT
                id as "id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name,
                is_default as "is_default: bool",
                desired_retention,
                fsrs_params,
                learning_steps,
                relearning_steps,
                maximum_interval_days,
                new_cards_per_day,
                leech_threshold,
                leech_action,
                card_initial_interval_days,
                bury_new_siblings as "bury_new_siblings: bool",
                bury_review_siblings as "bury_review_siblings: bool",
                initial_interval_multiplier,
                initial_interval_days,
                min_interval_days,
                extract_initial_interval_multiplier,
                extract_initial_interval_days,
                extract_min_interval_days,
                priority_inheritance_placement,
                priority_inheritance_percentile,
                priority_inheritance_ceiling_percentile,
                recall_enabled as "recall_enabled: bool",
                recall_heading_level,
                recall_min_words
            FROM study_profiles
            ORDER BY is_default DESC, created_at ASC
            LIMIT 1"#
        )
        .fetch_optional(&mut *tx)
        .await?;

        Ok(row.map(|value| value.into()))
    }
}

#[cfg(test)]
mod tests {
    use crate::study::value_objects::priority_inheritance_policy::{
        Placement, PriorityInheritancePolicy,
    };
    use crate::study::value_objects::reading_schedule::ReadingSchedule;
    use chrono::Utc;
    use injector::{injector::Injector, register_scope};

    use crate::study::value_objects::step_unit::StepUnit;
    use crate::test_utils::create_test_injector;

    use super::*;

    fn step(value: &str) -> StepUnit {
        StepUnit::try_from(value.to_string()).unwrap()
    }

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(
            injector,
            dyn StudyProfileRepository,
            SqliteStudyProfileRepository
        );
        injector
    }

    fn make_profile(is_default: bool) -> StudyProfile {
        let now = Utc::now();
        StudyProfile {
            id: Uuid::new_v4(),
            created_at: now,
            modified_at: now,
            name: "test".into(),
            is_default,
            desired_retention: 0.9,
            fsrs_params: Some(vec![0.1, 0.2]),
            learning_steps: Some(vec![step("1m"), step("10m")]),
            relearning_steps: Some(vec![step("10m")]),
            learning_asset_schedule: ReadingSchedule::LEARNING_ASSET_DEFAULT,
            extract_schedule: ReadingSchedule {
                initial_interval_multiplier: 1.5,
                initial_interval_days: 3.0,
                min_interval_days: 2.0,
            },
            maximum_interval_days: 365,
            new_cards_per_day: 5,
            leech_threshold: 4,
            leech_action: crate::study::value_objects::leech_action::LeechAction::Suspend,
            card_initial_interval_days: 2.5,
            bury_new_siblings: true,
            bury_review_siblings: false,
            recall_enabled: false,
            recall_heading_level: 3,
            recall_min_words: 150,
            priority_inheritance_policy: PriorityInheritancePolicy {
                placement: Placement::OffsetFromParent {
                    offset_percentile: 15.0,
                },
                ceiling_percentile: Some(20.0),
            },
        }
    }

    #[tokio::test]
    async fn create_and_get_by_id_valid_profile_returns_same_profile() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn StudyProfileRepository>().await;
        let profile = make_profile(false);

        // Act

        repo.create(&profile).await.unwrap();
        let actual = repo.get_by_id(profile.id).await.unwrap();

        // Assert

        assert_eq!(profile.id, actual.id);
        assert_eq!(profile.fsrs_params, actual.fsrs_params);
        assert_eq!(profile.learning_steps, actual.learning_steps);
        assert_eq!(profile.relearning_steps, actual.relearning_steps);
        assert_eq!(
            profile.learning_asset_schedule,
            actual.learning_asset_schedule
        );
        assert_eq!(profile.extract_schedule, actual.extract_schedule);
        assert_eq!(profile.maximum_interval_days, actual.maximum_interval_days);
        assert_eq!(profile.new_cards_per_day, actual.new_cards_per_day);
        assert_eq!(profile.leech_threshold, actual.leech_threshold);
        assert_eq!(profile.leech_action, actual.leech_action);
        assert_eq!(
            profile.card_initial_interval_days,
            actual.card_initial_interval_days
        );
        assert_eq!(profile.bury_new_siblings, actual.bury_new_siblings);
        assert_eq!(profile.bury_review_siblings, actual.bury_review_siblings);
        assert_eq!(profile.recall_enabled, actual.recall_enabled);
        assert_eq!(profile.recall_heading_level, actual.recall_heading_level);
        assert_eq!(profile.recall_min_words, actual.recall_min_words);
        assert_eq!(
            profile.priority_inheritance_policy,
            actual.priority_inheritance_policy
        );
    }

    #[tokio::test]
    async fn get_default_or_oldest_default_exists_returns_default() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn StudyProfileRepository>().await;

        let non_default = make_profile(false);
        let default = make_profile(true);
        repo.create(&non_default).await.unwrap();
        repo.create(&default).await.unwrap();

        // Act

        let actual = repo.get_default_or_oldest().await.unwrap().unwrap();

        // Assert

        assert_eq!(default.id, actual.id);
    }

    #[tokio::test]
    async fn get_default_or_oldest_no_profiles_returns_none() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn StudyProfileRepository>().await;

        // Act

        let actual = repo.get_default_or_oldest().await.unwrap();

        // Assert

        assert!(actual.is_none());
    }
}
