// How a screen change moves: a deeper screen slides in from the right, back slides it out to the
// right, the bottom-nav tabs cross-fade, and everything else (busy, errors, the screen after a
// write) changes at once. Pure, so Node's test runner can check which direction each tap gets.

export const DIRECTION = { forward: "forward", back: "back", tab: "tab", none: "none" };

// The taps that change screens, by their data-action. Overslaan on the key screen moves on to the
// kelder, so it goes forward; Terug from a sheet that can't be the kelder goes back to the choice.
// The Startkaart's steps open the key screen and Instellingen, so they go forward; a bar on Overzicht
// goes back to the Kelder list, filtered.
const TAP_DIRECTIONS = {
  wine: DIRECTION.forward,
  edit: DIRECTION.forward,
  settings: DIRECTION.forward,
  overview: DIRECTION.forward,
  "key-setup": DIRECTION.forward,
  "key-skip": DIRECTION.forward,
  "start-key": DIRECTION.forward,
  "start-share": DIRECTION.forward,
  back: DIRECTION.back,
  "overview-bar": DIRECTION.back,
  "wine-back": DIRECTION.back,
  "key-cancel": DIRECTION.back,
  choose: DIRECTION.back,
};

// The direction of the screen change a tap starts. The four nav tabs cross-fade; any other tap
// (a write, sign-in, retry) changes at once, and so does every screen it shows on the way.
export function tapDirection(action) {
  if (Object.hasOwn(TAP_DIRECTIONS, action)) return TAP_DIRECTIONS[action];
  return action.startsWith("nav-") ? DIRECTION.tab : DIRECTION.none;
}
