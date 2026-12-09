import { Flame, NotebookPen, Sunrise, Zap, type LucideIcon } from "lucide-react";
import type { Look } from "@/lib/lookPreference";

/** One icon per look, shared by the look menu and the command palette. */
export const LOOK_ICON: Record<Look, LucideIcon> = {
  ember: Flame,
  neon: Zap,
  dawn: Sunrise,
  journal: NotebookPen,
};
