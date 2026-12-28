use async_trait::async_trait;

use crate::common::repository_error::RepositoryError;
use crate::statistics::value_objects::home_statistics::HomeStatistics;

#[async_trait]
pub trait StatisticsService: Send + Sync {
    /// Elements reviewed today, today's study time, the study habit, every day's activity and the reviews due
    /// until the year ends.
    async fn get_home_statistics(&self) -> Result<HomeStatistics, RepositoryError>;

    /// Elements reviewed today, all the study queue's progress needs.
    async fn count_reviewed_today(&self) -> Result<i64, RepositoryError>;
}
