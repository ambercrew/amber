use crate::saved_queries::entities::saved_query_filter::SavedQueryFilter;

pub struct SavedQueryFilterRow {
    pub index: i64,
    pub filter: String,
}

impl SavedQueryFilterRow {
    /// `None` for a filter this build can't parse, e.g. a newer filter type synced from another device.
    pub fn into_filter(self) -> Option<SavedQueryFilter> {
        match serde_json::from_str(&self.filter) {
            Ok(filter) => Some(SavedQueryFilter {
                index: self.index,
                filter,
            }),
            Err(error) => {
                log::warn!("Skipping unreadable saved query filter: {error}");
                None
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn into_filter_unknown_filter_field_returns_none() {
        // Arrange

        let row = SavedQueryFilterRow {
            index: 0,
            filter: r#"{"field":"fromTheFuture","id":"00000000-0000-0000-0000-000000000000"}"#
                .into(),
        };

        // Act

        let actual = row.into_filter();

        // Assert

        assert_eq!(None, actual);
    }
}
