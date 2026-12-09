import { useSyncExternalStore } from "react";

/**
 * Where the desktop shows the view tabs: across the "top" bar (default) or
 * docked as a "rail" on the left. Per device, never synced. Phones, tablets
 * and narrow windows always use the top tabs (see `RAIL_MEDIA`).
 */
export type NavPlacement = "top" | "rail";

export const NAV_PLACEMENT_KEY = "hunt-nav-placement";
/** The rail exists only on a wide window with a mouse. */
export const RAIL_MEDIA = "(min-width: 1024px) and (pointer: fine)";
/** Drag payload type, so only a nav drag lights up the drop zones. */
export const NAV_DRAG_TYPE = "application/x-hunt-nav";

function readStored(): NavPlacement {
  try {
    return window.localStorage.getItem(NAV_PLACEMENT_KEY) === "rail" ? "rail" : "top";
  } catch {
    return "top";
  }
}

type Listener = () => void;
const listeners = new Set<Listener>();
let placement: NavPlacement | null = null;
let dragging: NavPlacement | null = null;

const emit = () => listeners.forEach((l) => l());
const subscribe = (l: Listener) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function getNavPlacement(): NavPlacement {
  if (placement === null) placement = readStored();
  return placement;
}

export function setNavPlacement(next: NavPlacement): void {
  placement = next;
  dragging = null;
  try {
    window.localStorage.setItem(NAV_PLACEMENT_KEY, next);
  } catch {
    // Storage blocked: the placement holds for this visit only.
  }
  emit();
}

/** Which placement the tabs are being dragged from, or null when no nav drag is under way. */
export function setNavDragging(from: NavPlacement | null): void {
  if (dragging === from) return;
  dragging = from;
  emit();
}

export function useNavPlacement(): NavPlacement {
  return useSyncExternalStore(subscribe, getNavPlacement, () => "top");
}

export function useNavDragging(): NavPlacement | null {
  return useSyncExternalStore(subscribe, () => dragging, () => null);
}

/** jsdom and old embedders have no matchMedia: no rail there. */
const railMatches = () =>
  typeof window.matchMedia === "function" && window.matchMedia(RAIL_MEDIA).matches;

const subscribeMedia = (l: Listener) => {
  if (typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(RAIL_MEDIA);
  mq.addEventListener("change", l);
  return () => mq.removeEventListener("change", l);
};

/** True when this window can show the rail (wide, with a mouse). */
export function useRailCapable(): boolean {
  return useSyncExternalStore(
    subscribeMedia,
    railMatches,
    () => false
  );
}

/** True when the tabs are docked on the left right now. */
export function useRailActive(): boolean {
  const p = useNavPlacement();
  const capable = useRailCapable();
  return p === "rail" && capable;
}

/** Test seam: forget the cached placement so the next read goes to storage. */
export function resetNavPlacementForTests(): void {
  placement = null;
  dragging = null;
  emit();
}
