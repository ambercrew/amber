/** Sent by the editor menu's "Make Cards with AI", with the selection attached as a snippet. */
export const CONVERT_SNIPPET_TO_CARDS_PROMPT =
	"Turn the attached snippet into cards.";

/** Sent by the extract's "Make Cards with AI" button, with the extract's text attached as a snippet.
 * The model isn't called again after an approval, so finishing is asked for along with the cards. */
export const CONVERT_EXTRACT_TO_CARDS_PROMPT =
	"Turn the attached extract into cards. Then, as your last call, ask to mark the extract as finished, without waiting for the cards to be approved. If nothing in it is worth a card, say so and don't mark it as finished.";

/** Sent by a leech notification's "Rewrite with AI", with the card's sides attached as a snippet. */
export const REWRITE_LEECH_CARD_PROMPT =
	"The attached card is a leech: I keep forgetting it. Work out why (it may ask for too much at once, be ambiguous, lack the context to answer it, or be easily confused with something similar), tell me in a sentence or two, then rewrite it. If it asks for several things, keep one on it and make new cards for the rest. Then clear its leech tag.";
