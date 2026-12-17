// Must be defined manually otherwise hiding header or footer when scrolling won't work.
export const HEADER_AND_FOOTER_HEIGHT = 56;
// Shared with anything that needs to mirror the header's pinned state.
export const HEADROOM_FIXED_AT = 120;

/** How far down the view a jump to a spot (a match, a collected piece) lands it: clear of the header, with some context above. */
export const SPOT_LANDING_FRACTION = 0.3;
