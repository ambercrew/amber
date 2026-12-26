// Must be defined manually otherwise hiding header or footer when scrolling won't work.
export const HEADER_AND_FOOTER_HEIGHT = 56;
/** The desktop title bar, which holds the header there; everything clears it as it does a phone's status bar. */
export const TITLE_BAR_HEIGHT = 40;
/** Above modals and the command palette, so the window can be moved and closed while one is open, and below menus and tooltips (300). */
export const TITLE_BAR_Z_INDEX = 299;
// Shared with anything that needs to mirror the header's pinned state.
export const HEADROOM_FIXED_AT = 120;

/** How far down the view a jump to a spot (a match, a collected piece) lands it: clear of the header, with some context above. */
export const SPOT_LANDING_FRACTION = 0.3;
