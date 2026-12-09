/**
 * How Home draws today: the hourly "timeline" (default) or the 24-hour
 * "dial". Per device, never synced, like the look.
 */
export type HomeDayView = "timeline" | "dial";

export const HOME_DAY_VIEW_KEY = "hunt-home-day-view";

export function readHomeDayView(): HomeDayView {
  try {
    return window.localStorage.getItem(HOME_DAY_VIEW_KEY) === "dial" ? "dial" : "timeline";
  } catch {
    // Storage blocked: the timeline is the safe default.
    return "timeline";
  }
}

export function saveHomeDayView(view: HomeDayView): void {
  try {
    window.localStorage.setItem(HOME_DAY_VIEW_KEY, view);
  } catch {
    // Storage blocked: the choice holds for this visit only.
  }
}
