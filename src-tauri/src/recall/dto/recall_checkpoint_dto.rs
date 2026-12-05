use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::recall::entities::recall_attempt::RecallAttempt;
use crate::recall::entities::recall_checkpoint::RecallCheckpoint;
use crate::recall::value_objects::recall_attempt_id::RecallAttemptId;
use crate::recall::value_objects::recall_checkpoint_status::RecallCheckpointStatus;
use crate::recall::value_objects::recall_feedback::RecallFeedback;
use crate::recall::value_objects::section_id::SectionId;
use crate::recall::value_objects::section_key::SectionKey;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallCheckpointResponseDto {
    pub section_key: SectionKey,
    pub status: RecallCheckpointStatus,
    /// In order, oldest first.
    pub attempts: Vec<RecallAttemptResponseDto>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallAttemptResponseDto {
    pub text: String,
    pub finished: bool,
    pub feedback: Option<RecallFeedback>,
}

impl From<(RecallCheckpoint, Vec<RecallAttempt>)> for RecallCheckpointResponseDto {
    fn from((checkpoint, attempts): (RecallCheckpoint, Vec<RecallAttempt>)) -> Self {
        RecallCheckpointResponseDto {
            section_key: checkpoint.id.section_key,
            status: checkpoint.status,
            attempts: attempts
                .into_iter()
                .map(|attempt| RecallAttemptResponseDto {
                    text: attempt.text,
                    finished: attempt.finished,
                    feedback: attempt.feedback,
                })
                .collect(),
        }
    }
}

/// A checkpoint's status and only the attempts that changed since it was last saved.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveRecallCheckpointRequestDto {
    pub learning_asset_id: Uuid,
    pub section_key: SectionKey,
    pub status: RecallCheckpointStatus,
    /// How many attempts it has now; any saved past it is deleted.
    pub attempt_count: u32,
    pub changed_attempts: Vec<SaveRecallAttemptRequestDto>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveRecallAttemptRequestDto {
    pub number: u32,
    pub text: String,
    pub finished: bool,
    pub feedback: Option<RecallFeedback>,
}

impl SaveRecallCheckpointRequestDto {
    pub fn into_checkpoint_and_attempts(self) -> (RecallCheckpoint, Vec<RecallAttempt>) {
        let checkpoint = RecallCheckpoint {
            id: SectionId {
                learning_asset_id: self.learning_asset_id,
                section_key: self.section_key,
            },
            status: self.status,
        };
        let attempts = self
            .changed_attempts
            .into_iter()
            .map(|attempt| RecallAttempt {
                id: RecallAttemptId {
                    section_id: checkpoint.id.clone(),
                    number: attempt.number,
                },
                text: attempt.text,
                finished: attempt.finished,
                feedback: attempt.feedback,
            })
            .collect();
        (checkpoint, attempts)
    }
}
