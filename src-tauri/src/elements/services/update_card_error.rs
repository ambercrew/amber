use thiserror::Error;

use crate::common::repository_error::RepositoryError;

#[derive(Debug, Error)]
pub enum UpdateCardError {
    #[error("An image occlusion card's type can't be changed")]
    ImageOcclusion,

    #[error(transparent)]
    Repository(#[from] RepositoryError),
}
