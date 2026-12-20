use serde::de::DeserializeOwned;

use crate::common::repository_error::RepositoryError;

/// Rows a query gathered with `json_group_array(json_array(...))`, each in `T`'s field order. For lists of
/// every element: sqlx hands rows over one at a time, several times slower than SQLite finds them.
pub fn parse_json_rows<T: DeserializeOwned>(json: &str) -> Result<Vec<T>, RepositoryError> {
    serde_json::from_str(json).map_err(|err| RepositoryError::QueryFailed(Box::new(err)))
}

#[cfg(test)]
mod tests {
    use serde::Deserialize;

    use super::*;

    #[derive(Debug, PartialEq, Deserialize)]
    struct Row {
        id: i64,
        name: Option<String>,
    }

    #[test]
    fn parse_json_rows_arrays_in_field_order_returns_rows() {
        // Arrange

        let json = r#"[[1,"a \"quoted\" name"],[2,null]]"#;

        // Act

        let actual: Vec<Row> = parse_json_rows(json).unwrap();

        // Assert

        assert_eq!(
            vec![
                Row {
                    id: 1,
                    name: Some("a \"quoted\" name".to_string())
                },
                Row { id: 2, name: None }
            ],
            actual
        );
    }

    #[test]
    fn parse_json_rows_row_missing_a_field_returns_query_failed() {
        // Arrange

        let json = "[[1]]";

        // Act

        let actual = parse_json_rows::<Row>(json);

        // Assert

        assert!(matches!(actual, Err(RepositoryError::QueryFailed(_))));
    }
}
