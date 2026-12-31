use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::saved_queries::value_objects::element_scope::ElementScope;
use crate::search::entities::content_search_results::{
    ContentMatch, ContentSearchResults, ElementContentMatches, ElementSearchResults,
};
use crate::search::repositories::content_search_repository::ContentSearchRepository;
use crate::search::services::content_search_service::ContentSearchService;
use crate::search::services::search_service::SearchService;
use crate::search::utils::query_words::query_words;
use crate::search::utils::text_matches::{
    SEARCH_RESULT_WINDOW, SnippetWindow, find_matches, snippet,
};
use crate::search::value_objects::content_part::ContentPartRef;

/// Matches past this are dropped, keeping the response (and the list rendering it) quick.
pub const MAX_CONTENT_MATCHES: usize = 1000;
/// Texts read per query, so a capped search stops reading early.
const TEXT_BATCH_SIZE: usize = 64;

#[derive(ScopeInjectable)]
pub struct DefaultContentSearchService {
    content_search_repository: Arc<dyn ContentSearchRepository>,
    search_service: Arc<dyn SearchService>,
}

/// The elements that may hold a term: those named after it, then the others, by when they were modified.
#[derive(Default)]
struct TermCandidates {
    in_order: Vec<ElementId>,
    named: HashSet<ElementId>,
    parts: HashMap<ElementId, Vec<ContentPartRef>>,
}

#[async_trait]
impl ContentSearchService for DefaultContentSearchService {
    async fn search_content(
        &self,
        query: &str,
        case_sensitive: bool,
        scope: Option<ElementScope>,
        is_superseded: &(dyn Fn() -> bool + Send + Sync),
    ) -> Result<Option<ContentSearchResults>, RepositoryError> {
        if query.is_empty() {
            return Ok(Some(ContentSearchResults::default()));
        }
        let mut parts = self
            .content_search_repository
            .find_candidate_parts(query, case_sensitive)
            .await?;
        let mut sort = None;
        if let Some(scope) = scope {
            let mut element_ids: Vec<ElementId> = parts.iter().map(|p| p.element_id).collect();
            element_ids.dedup();
            let sorted = self
                .search_service
                .sort_in_scope(&element_ids, scope)
                .await?;
            let ranks: HashMap<ElementId, usize> =
                sorted.element_ids.into_iter().zip(0..).collect();
            parts.retain(|part| ranks.contains_key(&part.element_id));
            // Stable, so each element's parts stay in document order.
            parts.sort_by_key(|part| ranks[&part.element_id]);
            sort = sorted.sort;
        }
        let Some(mut results) = self
            .collect_matches(
                &parts,
                query,
                case_sensitive,
                MAX_CONTENT_MATCHES,
                SEARCH_RESULT_WINDOW,
                is_superseded,
            )
            .await?
        else {
            return Ok(None);
        };
        results.sort = sort;
        self.fill_names(&mut results).await?;
        Ok(Some(results))
    }

    async fn search_element_content(
        &self,
        element_id: ElementId,
        query: &str,
        case_sensitive: bool,
        max_matches: usize,
        window: SnippetWindow,
    ) -> Result<ContentSearchResults, RepositoryError> {
        let parts = self
            .content_search_repository
            .find_element_candidate_parts(element_id, query, case_sensitive)
            .await?;
        let results = self
            .collect_matches(&parts, query, case_sensitive, max_matches, window, &|| {
                false
            })
            .await?;
        Ok(results.expect("never superseded"))
    }

    async fn search_elements(
        &self,
        query: &str,
        max_elements: usize,
        max_matches: usize,
        window: SnippetWindow,
    ) -> Result<ElementSearchResults, RepositoryError> {
        let query = query.trim();
        if query.is_empty() {
            return Ok(ElementSearchResults::default());
        }
        let found = self
            .search_terms(&[query.to_string()], max_elements, max_matches, window)
            .await?;
        let words = query_words(query);
        // One word can differ from the query too, which may have had short words or punctuation.
        if !found.elements.is_empty() || words.is_empty() || words == [query.to_lowercase()] {
            return Ok(found);
        }
        Ok(ElementSearchResults {
            by_words: true,
            ..self
                .search_terms(&words, max_elements, max_matches, window)
                .await?
        })
    }

    async fn has_searchable_text(&self, element_id: ElementId) -> Result<bool, RepositoryError> {
        self.content_search_repository.has_text(element_id).await
    }
}

impl DefaultContentSearchService {
    /// The elements holding every one of `terms` in their content or name, each with up to `max_matches`
    /// matches: one of each of the first terms, when there are several.
    async fn search_terms(
        &self,
        terms: &[String],
        max_elements: usize,
        max_matches: usize,
        window: SnippetWindow,
    ) -> Result<ElementSearchResults, RepositoryError> {
        let matches_per_term = if terms.len() == 1 { max_matches } else { 1 };
        let mut candidates = Vec::with_capacity(terms.len());
        for term in terms {
            candidates.push(self.find_candidates(term).await?);
        }
        // An element holding every term is among the first one's.
        let Some(first) = candidates.first() else {
            return Ok(ElementSearchResults::default());
        };
        let mut element_ids = first.in_order.clone();
        // Stable, so each group stays most recently modified first.
        element_ids.sort_by_key(|id| !candidates.iter().all(|term| term.named.contains(id)));

        let mut results = ContentSearchResults::default();
        for element_id in element_ids {
            let Some(mut matches) = self
                .match_every_term(element_id, terms, &candidates, matches_per_term, window)
                .await?
            else {
                continue;
            };
            if results.elements.len() == max_elements {
                results.truncated = true;
                break;
            }
            matches.truncate(max_matches);
            results.elements.push(ElementContentMatches {
                element_id,
                name: String::new(),
                matches,
            });
        }
        self.fill_names(&mut results).await?;
        Ok(ElementSearchResults {
            elements: results.elements,
            truncated: results.truncated,
            by_words: false,
        })
    }

    async fn find_candidates(&self, term: &str) -> Result<TermCandidates, RepositoryError> {
        let named = self.content_search_repository.find_named(term).await?;
        let parts = self
            .content_search_repository
            .find_candidate_parts(term, false)
            .await?;
        let mut candidates = TermCandidates::default();
        for id in named {
            candidates.named.insert(id);
            candidates.in_order.push(id);
        }
        for part in parts {
            let id = part.element_id;
            let element_parts = candidates.parts.entry(id).or_default();
            if element_parts.is_empty() && !candidates.named.contains(&id) {
                candidates.in_order.push(id);
            }
            element_parts.push(part);
        }
        Ok(candidates)
    }

    /// The element's first matches of each term, or `None` when neither its content nor its name holds one.
    async fn match_every_term(
        &self,
        element_id: ElementId,
        terms: &[String],
        candidates: &[TermCandidates],
        matches_per_term: usize,
        window: SnippetWindow,
    ) -> Result<Option<Vec<ContentMatch>>, RepositoryError> {
        let holds_all = candidates
            .iter()
            .all(|term| term.named.contains(&element_id) || term.parts.contains_key(&element_id));
        if !holds_all {
            return Ok(None);
        }
        let mut matches = Vec::new();
        for (term, candidates) in terms.iter().zip(candidates) {
            let parts = candidates.parts.get(&element_id);
            let found = self
                .collect_matches(
                    parts.map_or(&[], Vec::as_slice),
                    term,
                    false,
                    matches_per_term,
                    window,
                    &|| false,
                )
                .await?
                .expect("never superseded");
            if found.elements.is_empty() && !candidates.named.contains(&element_id) {
                return Ok(None);
            }
            matches.extend(found.elements.into_iter().flat_map(|e| e.matches));
        }
        Ok(Some(matches))
    }

    /// Names are read last, only for the elements that made it into the results.
    async fn fill_names(&self, results: &mut ContentSearchResults) -> Result<(), RepositoryError> {
        let element_ids: Vec<_> = results.elements.iter().map(|e| e.element_id).collect();
        let names = self
            .content_search_repository
            .get_names(&element_ids)
            .await?;
        for (element, name) in results.elements.iter_mut().zip(names) {
            element.name = name;
        }
        Ok(())
    }

    /// Every match in `parts` up to `max_matches`, with element names left empty;
    /// `None` once `is_superseded`, checked before each batch of texts is read.
    async fn collect_matches(
        &self,
        parts: &[ContentPartRef],
        query: &str,
        case_sensitive: bool,
        max_matches: usize,
        window: SnippetWindow,
        is_superseded: &(dyn Fn() -> bool + Send + Sync),
    ) -> Result<Option<ContentSearchResults>, RepositoryError> {
        let mut results = ContentSearchResults::default();
        if query.is_empty() {
            return Ok(Some(results));
        }

        let mut match_count = 0;
        // Matches counted so far in the current element, across its earlier parts.
        let mut element_match_index = 0;

        for batch in parts.chunks(TEXT_BATCH_SIZE) {
            if is_superseded() {
                return Ok(None);
            }
            let texts = self.content_search_repository.get_part_texts(batch).await?;
            for (part, text) in batch.iter().zip(texts) {
                let ranges = find_matches(&text, query, case_sensitive);
                if ranges.is_empty() {
                    continue;
                }
                if match_count == max_matches {
                    results.truncated = true;
                    return Ok(Some(results));
                }

                let same_element = results
                    .elements
                    .last()
                    .is_some_and(|element| element.element_id == part.element_id);
                if !same_element {
                    element_match_index = 0;
                    results.elements.push(ElementContentMatches {
                        element_id: part.element_id,
                        name: String::new(),
                        matches: Vec::new(),
                    });
                }
                let element = results.elements.last_mut().expect("pushed above");

                for (index_in_part, range) in (0..).zip(ranges) {
                    if match_count == max_matches {
                        results.truncated = true;
                        return Ok(Some(results));
                    }
                    element.matches.push(ContentMatch {
                        index: element_match_index,
                        part: part.part,
                        index_in_part,
                        snippet: snippet(&text, range, window),
                    });
                    element_match_index += 1;
                    match_count += 1;
                }
            }
        }

        Ok(Some(results))
    }
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::card_content::CardContent;
    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::injector::Injector;
    use injector::register_scope;
    use uuid::Uuid;

    use crate::elements::entities::card::Card;
    use crate::elements::entities::extract::Extract;
    use crate::elements::repositories::card_repository::CardRepository;
    use crate::elements::repositories::extract_repository::ExtractRepository;
    use crate::elements::repositories::meta_repository::MetaRepository;
    use crate::elements::services::implementations::default_priority_service::DefaultPriorityService;
    use crate::elements::services::priority_service::PriorityService;
    use crate::elements::value_objects::element_id::ElementId;
    use crate::elements::value_objects::meta::Meta;
    use crate::elements::value_objects::name_source::NameSource;
    use crate::infrastructure::repositories::sqlite::sqlite_card_repository::SqliteCardRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_content_search_repository::SqliteContentSearchRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_extract_repository::SqliteExtractRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_meta_repository::SqliteMetaRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_saved_query_repository::SqliteSavedQueryRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_search_repository::SqliteSearchRepository;
    use crate::saved_queries::entities::saved_query_filter::{ElementFilter, StringFilterOperator};
    use crate::saved_queries::repositories::saved_query_repository::SavedQueryRepository;
    use crate::search::repositories::search_repository::SearchRepository;
    use crate::search::services::implementations::default_search_service::DefaultSearchService;
    use crate::search::utils::text_matches::Snippet;
    use crate::search::value_objects::search_sort::SearchSort;
    use crate::test_utils::create_test_injector;

    use crate::search::value_objects::content_part::ContentPart;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
        register_scope!(
            injector,
            dyn ContentSearchRepository,
            SqliteContentSearchRepository
        );
        register_scope!(injector, dyn PriorityService, DefaultPriorityService);
        register_scope!(
            injector,
            dyn SavedQueryRepository,
            SqliteSavedQueryRepository
        );
        register_scope!(injector, dyn SearchRepository, SqliteSearchRepository);
        register_scope!(injector, dyn SearchService, DefaultSearchService);
        register_scope!(
            injector,
            dyn ContentSearchService,
            DefaultContentSearchService
        );
        injector
    }

    async fn create_extract(
        extract_repository: &Arc<dyn ExtractRepository>,
        name: &str,
        text: &str,
        modified_at: chrono::DateTime<Utc>,
    ) -> ElementId {
        let mut meta = make_meta(ElementId::Extract(Uuid::new_v4()), name);
        meta.modified_at = modified_at;
        let element_id = meta.element_id;
        extract_repository
            .create(Extract {
                meta,
                content: content_json(text).into(),
                interval_multiplier: 1.2,
            })
            .await
            .unwrap();
        element_id
    }

    fn element_ids(results: &ContentSearchResults) -> Vec<ElementId> {
        results.elements.iter().map(|e| e.element_id).collect()
    }

    fn make_meta(element_id: ElementId, name: &str) -> Meta {
        Meta {
            element_id,
            name: name.into(),
            name_source: NameSource::Manual,
            suspended: false,
            parent: None,
            position: FractionalIndex::default(),
            priority: FractionalIndex::default(),
            study_profile_id: None,
            bibliographical_source_id: None,
            derived_from: None,
            created_at: Utc::now(),
            modified_at: Utc::now(),
        }
    }

    fn content_json(text: &str) -> String {
        format!(
            r#"{{"root":{{"children":[{{"type":"paragraph","children":[{{"type":"text","text":"{text}"}}]}}]}}}}"#
        )
    }

    #[tokio::test]
    async fn search_content_card_front_and_back_numbers_matches_across_both() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let service = scope.resolve::<dyn ContentSearchService>().await;

        let card = Card {
            meta: make_meta(ElementId::Card(Uuid::new_v4()), "Cells"),
            content: CardContent::basic(
                content_json("What is a cell wall?"),
                content_json("The wall of a cell"),
            ),
        };
        let card_id = card.meta.element_id;
        card_repository.create(card).await.unwrap();

        // Act

        let actual = service
            .search_content("WALL", false, None, &|| false)
            .await
            .unwrap()
            .unwrap();

        // Assert

        assert_eq!(
            ContentSearchResults {
                elements: vec![ElementContentMatches {
                    element_id: card_id,
                    name: "Cells".into(),
                    matches: vec![
                        ContentMatch {
                            index: 0,
                            part: ContentPart::CardFront,
                            index_in_part: 0,
                            snippet: Snippet {
                                before: "What is a cell ".into(),
                                text: "wall".into(),
                                after: "?".into(),
                            },
                        },
                        ContentMatch {
                            index: 1,
                            part: ContentPart::CardBack,
                            index_in_part: 0,
                            snippet: Snippet {
                                before: "The ".into(),
                                text: "wall".into(),
                                after: " of a cell".into(),
                            },
                        },
                    ],
                }],
                truncated: false,
                sort: None,
            },
            actual
        );
    }

    #[tokio::test]
    async fn search_content_more_matches_than_cap_truncates_results() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let extract_repository = scope.resolve::<dyn ExtractRepository>().await;
        let service = scope.resolve::<dyn ContentSearchService>().await;

        extract_repository
            .create(Extract {
                meta: make_meta(ElementId::Extract(Uuid::new_v4()), "Many"),
                content: content_json(&"x ".repeat(MAX_CONTENT_MATCHES + 1)).into(),
                interval_multiplier: 1.2,
            })
            .await
            .unwrap();

        // Act

        let actual = service
            .search_content("x", false, None, &|| false)
            .await
            .unwrap()
            .unwrap();

        // Assert

        assert!(actual.truncated);
        assert_eq!(MAX_CONTENT_MATCHES, actual.elements[0].matches.len());
    }

    #[tokio::test]
    async fn search_elements_one_with_more_matches_than_the_cap_left_room_for_the_others() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let extract_repository = scope.resolve::<dyn ExtractRepository>().await;
        let service = scope.resolve::<dyn ContentSearchService>().await;
        for repeats in [MAX_CONTENT_MATCHES + 1, 1, MAX_CONTENT_MATCHES + 1] {
            extract_repository
                .create(Extract {
                    meta: make_meta(ElementId::Extract(Uuid::new_v4()), "Extract"),
                    content: content_json(&"x ".repeat(repeats)).into(),
                    interval_multiplier: 1.2,
                })
                .await
                .unwrap();
        }

        // Act

        let all = service
            .search_elements("X", 3, 2, SEARCH_RESULT_WINDOW)
            .await
            .unwrap();
        let cut = service
            .search_elements("X", 2, 2, SEARCH_RESULT_WINDOW)
            .await
            .unwrap();

        // Assert

        let mut counts: Vec<_> = all.elements.iter().map(|e| e.matches.len()).collect();
        counts.sort_unstable();
        assert_eq!((vec![1, 2, 2], false), (counts, all.truncated));
        assert!(all.elements.iter().all(|e| e.name == "Extract"));
        assert_eq!((2, true), (cut.elements.len(), cut.truncated));
    }

    #[tokio::test]
    async fn search_elements_name_holding_the_query_found_first_even_without_text() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn ExtractRepository>().await;
        let service = scope.resolve::<dyn ContentSearchService>().await;
        let now = Utc::now();
        let day = chrono::Duration::days(1);
        let named = create_extract(&repository, "On MITOSIS", "Other", now - day).await;
        let holding = create_extract(&repository, "Biology", "About mitosis", now).await;

        // Act

        let actual = service
            .search_elements("mitosis", 5, 2, SEARCH_RESULT_WINDOW)
            .await
            .unwrap();

        // Assert

        let found: Vec<_> = actual
            .elements
            .iter()
            .map(|e| (e.element_id, e.name.as_str(), e.matches.len()))
            .collect();
        assert_eq!(
            vec![(named, "On MITOSIS", 0), (holding, "Biology", 1)],
            found
        );
        assert!(!actual.by_words);
    }

    #[tokio::test]
    async fn search_elements_phrase_found_nowhere_returned_those_holding_every_word() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn ExtractRepository>().await;
        let service = scope.resolve::<dyn ContentSearchService>().await;
        let now = Utc::now();
        let day = chrono::Duration::days(1);
        let in_text = "Transport across the membrane of a cell";
        let both = create_extract(&repository, "Cell notes", "Membrane transport", now - day).await;
        let text = create_extract(&repository, "Biology", in_text, now).await;
        create_extract(&repository, "Other", "Only a cell membrane", now).await;

        // Act

        let words = service
            .search_elements("cell membrane transport", 5, 2, SEARCH_RESULT_WINDOW)
            .await
            .unwrap();
        let phrase = service
            .search_elements("membrane transport", 5, 2, SEARCH_RESULT_WINDOW)
            .await
            .unwrap();

        // Assert

        let ids = |results: &ElementSearchResults| -> HashSet<ElementId> {
            results.elements.iter().map(|e| e.element_id).collect()
        };
        assert_eq!(
            (HashSet::from([both, text]), true),
            (ids(&words), words.by_words)
        );
        assert!(words.elements.iter().all(|e| e.matches.len() <= 2));
        let short = service
            .search_elements("pH of transport", 5, 2, SEARCH_RESULT_WINDOW)
            .await
            .unwrap();
        assert_eq!(
            (HashSet::from([both, text]), true),
            (ids(&short), short.by_words)
        );
        assert_eq!(
            (HashSet::from([both]), false),
            (ids(&phrase), phrase.by_words)
        );
    }

    #[tokio::test]
    async fn search_content_cap_reached_at_element_boundary_adds_no_empty_element() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let extract_repository = scope.resolve::<dyn ExtractRepository>().await;
        let service = scope.resolve::<dyn ContentSearchService>().await;

        let first = FractionalIndex::default();
        let second = FractionalIndex::new_after(&first);
        for (name, priority) in [("Full", first), ("Next", second)] {
            let mut meta = make_meta(ElementId::Extract(Uuid::new_v4()), name);
            meta.priority = priority;
            extract_repository
                .create(Extract {
                    meta,
                    content: content_json(&"x ".repeat(MAX_CONTENT_MATCHES)).into(),
                    interval_multiplier: 1.2,
                })
                .await
                .unwrap();
        }

        // Act

        let actual = service
            .search_content("x", false, None, &|| false)
            .await
            .unwrap()
            .unwrap();

        // Assert

        assert!(actual.truncated);
        assert_eq!(1, actual.elements.len());
    }

    #[tokio::test]
    async fn search_content_empty_query_returns_no_results() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn ContentSearchService>().await;

        // Act

        let actual = service
            .search_content("", false, None, &|| false)
            .await
            .unwrap()
            .unwrap();

        // Assert

        assert_eq!(ContentSearchResults::default(), actual);
    }

    #[tokio::test]
    async fn search_content_superseded_returns_none() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let extract_repository = scope.resolve::<dyn ExtractRepository>().await;
        let service = scope.resolve::<dyn ContentSearchService>().await;

        extract_repository
            .create(Extract {
                meta: make_meta(ElementId::Extract(Uuid::new_v4()), "Wall"),
                content: content_json("wall").into(),
                interval_multiplier: 1.2,
            })
            .await
            .unwrap();

        // Act

        let actual = service
            .search_content("wall", false, None, &|| true)
            .await
            .unwrap();

        // Assert

        assert_eq!(None, actual);
    }

    #[tokio::test]
    async fn search_content_several_elements_orders_most_recently_modified_first() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let extract_repository = scope.resolve::<dyn ExtractRepository>().await;
        let service = scope.resolve::<dyn ContentSearchService>().await;

        let now = Utc::now();
        let older = create_extract(
            &extract_repository,
            "Old",
            "wall",
            now - chrono::Days::new(2),
        )
        .await;
        let newer = create_extract(&extract_repository, "New", "wall", now).await;

        // Act

        let actual = service
            .search_content("wall", false, None, &|| false)
            .await
            .unwrap()
            .unwrap();

        // Assert

        assert_eq!(vec![newer, older], element_ids(&actual));
    }

    #[tokio::test]
    async fn search_content_in_scope_returns_only_its_elements_in_its_sort() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let extract_repository = scope.resolve::<dyn ExtractRepository>().await;
        let service = scope.resolve::<dyn ContentSearchService>().await;
        let now = Utc::now();
        let day = chrono::Duration::days(1);
        let first = create_extract(&extract_repository, "Rust A", "wall wall", now - day).await;
        create_extract(&extract_repository, "French", "wall", now).await;
        create_extract(&extract_repository, "Rust without it", "door", now).await;
        let second = create_extract(&extract_repository, "Rust B", "wall", now).await;
        let sort = Some(SearchSort::default());
        let filters = vec![ElementFilter::Name {
            id: Uuid::new_v4(),
            operator: StringFilterOperator::Contains,
            value: "rust".into(),
        }];

        // Act

        let actual = service
            .search_content(
                "wall",
                false,
                Some(ElementScope::Custom { filters, sort }),
                &|| false,
            )
            .await
            .unwrap()
            .unwrap();

        // Assert

        assert_eq!(vec![first, second], element_ids(&actual));
        assert_eq!(2, actual.elements[0].matches.len());
        assert_eq!(sort, actual.sort);
    }
}
