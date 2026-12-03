use std::collections::HashMap;

use uuid::Uuid;

/// Which reviewed cards a change can move the weights of.
#[derive(Debug, Clone, Default, PartialEq)]
pub enum CardScope {
    #[default]
    All,
    /// The cards among these elements or under them, whose inherited profile an assignment changes.
    Under(Vec<Uuid>),
}

/// The FSRS weights each reviewed card schedules with, taken before a change that can move them so
/// only the cards whose weights it changed are rebuilt.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct CardWeights {
    /// The cards these weights were taken for, which the rebuild looks at again.
    pub scope: CardScope,
    /// Each card's effective profile.
    pub profiles: HashMap<Uuid, Uuid>,
    /// Each profile's weights, or FSRS-6's defaults for one without any, as ts-fsrs uses then.
    pub weights: HashMap<Uuid, Vec<f32>>,
}

impl CardWeights {
    pub fn of(&self, card_id: Uuid) -> Option<&[f32]> {
        let profile_id = self.profiles.get(&card_id)?;
        self.weights.get(profile_id).map(Vec::as_slice)
    }

    /// Cards whose weights here differ from `before`'s, including cards `before` didn't hold.
    pub fn changed_since(&self, before: &CardWeights) -> Vec<Uuid> {
        self.profiles
            .keys()
            .copied()
            .filter(|&card_id| self.of(card_id) != before.of(card_id))
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn weights(cards: &[(Uuid, Uuid)], profiles: &[(Uuid, Vec<f32>)]) -> CardWeights {
        CardWeights {
            scope: CardScope::All,
            profiles: cards.iter().copied().collect(),
            weights: profiles.iter().cloned().collect(),
        }
    }

    #[test]
    fn changed_since_card_moved_to_profile_with_same_weights_returns_nothing() {
        // Arrange

        let (card, first, second) = (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
        let before = weights(&[(card, first)], &[(first, vec![0.1]), (second, vec![0.1])]);
        let after = weights(
            &[(card, second)],
            &[(first, vec![0.1]), (second, vec![0.1])],
        );

        // Act

        let changed = after.changed_since(&before);

        // Assert

        assert!(changed.is_empty());
    }

    #[test]
    fn changed_since_profile_weights_changed_returns_only_its_cards() {
        // Arrange

        let (edited, other) = (Uuid::new_v4(), Uuid::new_v4());
        let (edited_card, other_card) = (Uuid::new_v4(), Uuid::new_v4());
        let cards = [(edited_card, edited), (other_card, other)];
        let before = weights(&cards, &[(edited, vec![0.1]), (other, vec![0.2])]);
        let after = weights(&cards, &[(edited, vec![0.3]), (other, vec![0.2])]);

        // Act

        let changed = after.changed_since(&before);

        // Assert

        assert_eq!(vec![edited_card], changed);
    }
}
