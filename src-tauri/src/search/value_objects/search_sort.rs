use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SearchSortColumn {
    #[default]
    Name,
    Type,
    Priority,
    Due,
    Status,
    Created,
    Modified,
    LastReviewed,
    Lapses,
    StudyProfile,
    Source,
    /// How well the name matches the search's "name contains" filter, then priority, for pickers.
    NameMatch,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SortDirection {
    #[default]
    Asc,
    Desc,
}

/// Order of search results; defaults to name, A to Z.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchSort {
    pub column: SearchSortColumn,
    pub direction: SortDirection,
}

impl SearchSort {
    /// A content search's order until its scope has a sort.
    pub const RECENTLY_MODIFIED: Self = Self {
        column: SearchSortColumn::Modified,
        direction: SortDirection::Desc,
    };
}

impl SearchSortColumn {
    pub fn as_str(self) -> &'static str {
        match self {
            SearchSortColumn::Name => "name",
            SearchSortColumn::Type => "type",
            SearchSortColumn::Priority => "priority",
            SearchSortColumn::Due => "due",
            SearchSortColumn::Status => "status",
            SearchSortColumn::Created => "created",
            SearchSortColumn::Modified => "modified",
            SearchSortColumn::LastReviewed => "lastReviewed",
            SearchSortColumn::Lapses => "lapses",
            SearchSortColumn::StudyProfile => "studyProfile",
            SearchSortColumn::Source => "source",
            SearchSortColumn::NameMatch => "nameMatch",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "name" => Some(SearchSortColumn::Name),
            "type" => Some(SearchSortColumn::Type),
            "priority" => Some(SearchSortColumn::Priority),
            "due" => Some(SearchSortColumn::Due),
            "status" => Some(SearchSortColumn::Status),
            "created" => Some(SearchSortColumn::Created),
            "modified" => Some(SearchSortColumn::Modified),
            "lastReviewed" => Some(SearchSortColumn::LastReviewed),
            "lapses" => Some(SearchSortColumn::Lapses),
            "studyProfile" => Some(SearchSortColumn::StudyProfile),
            "source" => Some(SearchSortColumn::Source),
            "nameMatch" => Some(SearchSortColumn::NameMatch),
            _ => None,
        }
    }
}

impl SortDirection {
    pub fn as_str(self) -> &'static str {
        match self {
            SortDirection::Asc => "asc",
            SortDirection::Desc => "desc",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "asc" => Some(SortDirection::Asc),
            "desc" => Some(SortDirection::Desc),
            _ => None,
        }
    }
}
