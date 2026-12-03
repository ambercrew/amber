use fsrs::{ComputeParametersVersion, DEFAULT_PARAMETERS, FSRS6_DEFAULT_PARAMETERS};
use serde::{Deserialize, Serialize};

/// The FSRS model a profile schedules with. A profile stores no version: its weight count decides,
/// as in the `fsrs` crate and ts-fsrs (the frontend's `fsrsVersion.ts` mirrors this).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FsrsVersion {
    Fsrs6,
    Fsrs7,
}

impl FsrsVersion {
    pub const fn param_count(self) -> usize {
        match self {
            FsrsVersion::Fsrs6 => FSRS6_DEFAULT_PARAMETERS.len(),
            FsrsVersion::Fsrs7 => DEFAULT_PARAMETERS.len(),
        }
    }

    /// `None` for a count no version takes.
    pub fn from_param_count(count: usize) -> Option<FsrsVersion> {
        [FsrsVersion::Fsrs6, FsrsVersion::Fsrs7]
            .into_iter()
            .find(|version| version.param_count() == count)
    }

    pub fn default_params(self) -> Vec<f32> {
        match self {
            FsrsVersion::Fsrs6 => FSRS6_DEFAULT_PARAMETERS.to_vec(),
            FsrsVersion::Fsrs7 => DEFAULT_PARAMETERS.to_vec(),
        }
    }
}

impl From<FsrsVersion> for ComputeParametersVersion {
    fn from(version: FsrsVersion) -> Self {
        match version {
            FsrsVersion::Fsrs6 => ComputeParametersVersion::Fsrs6,
            FsrsVersion::Fsrs7 => ComputeParametersVersion::Fsrs7,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn from_param_count_known_counts_return_their_version() {
        // Arrange

        let counts = [21, 34];

        // Act

        let actual = counts.map(FsrsVersion::from_param_count);

        // Assert

        assert_eq!([Some(FsrsVersion::Fsrs6), Some(FsrsVersion::Fsrs7)], actual);
    }

    #[test]
    fn from_param_count_unknown_count_returns_none() {
        // Arrange

        let count = 19;

        // Act

        let actual = FsrsVersion::from_param_count(count);

        // Assert

        assert_eq!(None, actual);
    }
}
