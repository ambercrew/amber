use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::elements::value_objects::card_type::CardType;
use crate::elements::value_objects::element_id::ElementId;
use crate::study::value_objects::element_status::ElementStatus;

#[derive(Debug, Clone, PartialEq)]
pub struct SavedSearchFilter {
    pub index: i64,
    pub filter: ElementFilter,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "field",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum ElementFilter {
    Name {
        id: Uuid,
        operator: StringFilterOperator,
        value: String,
    },
    Tags {
        id: Uuid,
        operator: TagsFilterOperator,
        tags: Vec<String>,
    },
    DueDate {
        id: Uuid,
        operator: DateFilterOperator,
        days: Option<i64>,
        from: Option<String>,
        to: Option<String>,
    },
    CreatedDate {
        id: Uuid,
        operator: DateFilterOperator,
        days: Option<i64>,
        from: Option<String>,
        to: Option<String>,
    },
    ModifiedDate {
        id: Uuid,
        operator: DateFilterOperator,
        days: Option<i64>,
        from: Option<String>,
        to: Option<String>,
    },
    LastReviewedDate {
        id: Uuid,
        operator: DateFilterOperator,
        days: Option<i64>,
        from: Option<String>,
        to: Option<String>,
    },
    BibliographicalSource {
        id: Uuid,
        operator: SelectFilterOperator,
        source_ids: Vec<Uuid>,
    },
    ElementType {
        id: Uuid,
        operator: SelectFilterOperator,
        types: Vec<ElementNodeType>,
    },
    CardType {
        id: Uuid,
        operator: SelectFilterOperator,
        types: Vec<CardType>,
    },
    Priority {
        id: Uuid,
        operator: RangeFilterOperator,
        min: i64,
        max: i64,
    },
    /// How often a card was forgotten; `max` is open-ended when `None`.
    Lapses {
        id: Uuid,
        operator: RangeFilterOperator,
        min: i64,
        max: Option<i64>,
    },
    StudyProfile {
        id: Uuid,
        operator: SelectFilterOperator,
        profile_ids: Vec<Uuid>,
    },
    DescendantOf {
        id: Uuid,
        operator: DescendantFilterOperator,
        ancestor: Option<ElementId>,
    },
    Status {
        id: Uuid,
        operator: SelectFilterOperator,
        statuses: Vec<ElementStatus>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StringFilterOperator {
    Contains,
    Equals,
    StartsWith,
    EndsWith,
    DoesNotContain,
    DoesNotEqual,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(clippy::enum_variant_names)]
pub enum TagsFilterOperator {
    IsAnyOf,
    IsAllOf,
    IsNoneOf,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DateFilterOperator {
    Today,
    WithinDays,
    Before,
    After,
    Between,
    /// No date at all, e.g. never reviewed or not due.
    Never,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SelectFilterOperator {
    IsAnyOf,
    IsNoneOf,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DescendantFilterOperator {
    Is,
    IsNot,
    IsOrSelf,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RangeFilterOperator {
    Between,
    /// Below `min` or above `max`.
    Outside,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ElementNodeType {
    Folder,
    LearningAsset,
    Extract,
    Card,
}
