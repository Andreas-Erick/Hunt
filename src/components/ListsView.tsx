"use client";

import React, { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useShallow } from "zustand/react/shallow";
import { ChevronDown, Eraser, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { List } from "@/lib/domainTypes";
import { listItemsOf, listProgress, MAX_LIST_TITLE_LENGTH, type ListEdit } from "@/lib/lists";
import { reads } from "@/lib/reads";
import { useCommandStore } from "@/store/useCommandStore";
import { hudAudio } from "@/lib/hudAudio";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import { FOLD_TRANSITION, HeightReveal } from "./HeightReveal";
import { ChecklistItemsEditor } from "./TaskChecklist";
import { BTN_PRIMARY, CARD, EmptyState } from "./ui";

/**
 * Which Lists are collapsed: a view preference of this device (not synced), kept by List id.
 * The phone keeps its own under the same key in its own storage.
 */
export const COLLAPSED_LISTS_KEY = "hunt-collapsed-lists-v1";

function readCollapsedLists(): Set<string> {
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(COLLAPSED_LISTS_KEY);
    const ids: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set(); // unreadable: every List open, as on a first run
  }
}

function writeCollapsedLists(ids: Set<string>): void {
  try {
    window.localStorage.setItem(COLLAPSED_LISTS_KEY, JSON.stringify([...ids]));
  } catch {
    // storage full or blocked: the List still folds for this session
  }
}

const ACTION_BUTTON =
  "flex min-h-8 coarse:min-h-11 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs text-neutral-300 transition-[color,background-color,opacity] duration-150 ease-out hover:bg-white/[0.06] hover:text-white active:opacity-80 disabled:pointer-events-none disabled:opacity-30";

/**
 * The Lists section: standalone Lists (a name and items to tick; no date, no
 * Quest, no focus time), kept apart from Today. Items use the Checklist
 * editor; "Clear ticked" and "Untick all" act on the whole List. Every rule is
 * the shared one in lists.ts (the phone uses the same).
 */
export function ListsView() {
  const createList = useCommandStore((s) => s.createList);
  const lists = useLiveQuery(reads.lists, []);
  const [newTitle, setNewTitle] = useState("");
  // Set synchronously by the first create; drops activations that arrive
  // before React re-renders with the cleared input.
  const creatingRef = useRef(false);
  // The Lists that existed when a create started. Once the new List is drawn,
  // the caret moves into its "Add an item" field: a List is named, then filled.
  const idsBeforeCreateRef = useRef<Set<string> | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(readCollapsedLists);
  const toggleCollapsed = (listId: string) => {
    hudAudio.playClick();
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(listId)) next.delete(listId);
      else next.add(listId);
      // Ids of deleted Lists drop out, so the stored set never grows.
      for (const id of next) if (lists && !lists.some((l) => l.id === id)) next.delete(id);
      writeCollapsedLists(next);
      return next;
    });
  };

  useEffect(() => {
    const before = idsBeforeCreateRef.current;
    if (!before || !lists) return;
    const created = lists.find((l) => !before.has(l.id));
    if (!created) return;
    idsBeforeCreateRef.current = null;
    const card = Array.from(
      gridRef.current?.querySelectorAll<HTMLElement>('[data-testid="list-card"]') ?? []
    ).find((el) => el.dataset.listId === created.id);
    card?.querySelector<HTMLInputElement>('input[aria-label="New item"]')?.focus();
  }, [lists]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle;
    // The input is cleared before the write, so a double click or a repeated
    // Enter cannot create the List twice.
    if (!title.trim() || creatingRef.current) return;
    creatingRef.current = true;
    setNewTitle("");
    hudAudio.playClick();
    let created = false;
    idsBeforeCreateRef.current = new Set((lists ?? []).map((l) => l.id));
    try {
      created = await createList(title);
    } finally {
      creatingRef.current = false;
      if (!created) idsBeforeCreateRef.current = null;
      // Give the name back unless something new was typed meanwhile.
      if (!created) setNewTitle((current) => (current === "" ? title : current));
    }
  };

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-8 sm:px-10 sm:py-10 lg:px-16 lg:py-12">
      <div className="mb-8 sm:mb-10">
        <h1 className="text-[clamp(1.625rem,2.2vw+1rem,2.25rem)] font-medium leading-tight tracking-tight text-white">
          Lists
        </h1>
        <p className="mt-2 max-w-[65ch] text-sm text-hud-muted">
          Shopping and reference lists, kept apart from your day. No dates, no Quests.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="mb-8 flex flex-col gap-2 rounded-xl border border-white/[0.1] bg-surface/60 px-4 py-2 transition-colors focus-within:border-white/40 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={newTitle}
          maxLength={MAX_LIST_TITLE_LENGTH}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Name a new List..."
          aria-label="New List name"
          className="min-h-8 coarse:min-h-11 min-w-0 flex-1 bg-transparent px-1 py-1 text-sm text-white placeholder:text-hud-muted focus:outline-none"
        />
        <button
          type="submit"
          disabled={!newTitle.trim()}
          className={BTN_PRIMARY}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New List</span>
        </button>
      </form>

      {lists === undefined ? (
        <div aria-busy="true" className="h-32 animate-pulse rounded-2xl bg-white/[0.04]" />
      ) : lists.length === 0 ? (
        <EmptyState title="No Lists yet">
          Name one above, then add its items: a shopping list, a packing list.
        </EmptyState>
      ) : (
        <div ref={gridRef} className="grid items-start gap-3.5 md:grid-cols-2">
          {lists.map((list) => (
            <ListCard
              key={list.id}
              list={list}
              collapsed={collapsed.has(list.id)}
              onToggleCollapsed={() => toggleCollapsed(list.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ListCard({
  list,
  collapsed,
  onToggleCollapsed,
}: {
  list: List;
  /** Folded to its header: name, count and delete; the items slide away. */
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const { renameList, editList, deleteList } = useCommandStore(
    useShallow((s) => ({ renameList: s.renameList, editList: s.editList, deleteList: s.deleteList }))
  );
  const titleId = `list-title-${list.id}`;
  const progress = listProgress(list);
  const edit = (change: ListEdit) => void editList(list.id, change);

  return (
    <section
      aria-labelledby={titleId}
      data-testid="list-card"
      data-list-id={list.id}
      className={`cq-card min-w-0 space-y-2 p-4 sm:p-5 ${CARD}`}
    >
      <h2 id={titleId} className="sr-only">
        {list.title}
      </h2>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          aria-controls={`list-body-${list.id}`}
          aria-label={`${collapsed ? "Expand" : "Collapse"} ${list.title}`}
          title={collapsed ? "Show items" : "Hide items"}
          className="-ml-1.5 flex h-8 w-8 coarse:h-11 coarse:w-11 shrink-0 items-center justify-center rounded-lg text-hud-muted transition-[color,background-color,opacity] duration-150 ease-out hover:bg-white/[0.05] hover:text-white active:opacity-80"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-[320ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${collapsed ? "-rotate-90" : ""}`}
            aria-hidden="true"
          />
        </button>
        {/* Keyed by the stored title: a rename saved here or synced in resets the field. */}
        <ListTitleField key={list.title} list={list} onRename={(title) => void renameList(list.id, title)} />
        {/* Tabular digits: ticking an item changes a digit, which must not narrow the title field beside it. */}
        <span
          aria-label={`${progress.done} of ${progress.total} ticked`}
          className={`shrink-0 whitespace-nowrap text-xs tabular-nums text-hud-muted ${progress.total === 0 ? "invisible" : ""}`}
        >
          <span aria-hidden="true">
            {progress.done}/{progress.total}
          </span>
        </span>
        <ConfirmDeleteButton
          label={`Delete List ${list.title}`}
          confirmLabel="Delete List?"
          onConfirm={() => deleteList(list.id)}
          className="flex h-8 min-w-8 coarse:h-11 coarse:min-w-11 shrink-0 items-center justify-center rounded-lg px-2 text-hud-muted hover:bg-white/[0.05] hover:text-danger"
        >
          <Trash2 className="h-4 w-4" />
        </ConfirmDeleteButton>
      </div>

      {/* Collapsing slides the items, the add field and the List actions away; the header stays. */}
      <HeightReveal show={!collapsed} transition={FOLD_TRANSITION}>
      <div id={`list-body-${list.id}`} className="space-y-2">
      <ChecklistItemsEditor items={listItemsOf(list)} onEdit={edit} newItemLabel="New item" addLabel="Add item" />

      {/* Untick all keeps items; Clear ticked deletes them, so it sits on the opposite edge.
          An empty List has nothing to untick or clear, so the row slides in with its first item. */}
      <HeightReveal show={progress.total > 0}>
      <div className="flex flex-wrap justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => edit({ kind: "untickAll" })}
          disabled={progress.done === 0}
          className={ACTION_BUTTON}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Untick all
        </button>
        <ConfirmDeleteButton
          label="Clear ticked"
          confirmLabel={`Delete ${progress.done} ticked?`}
          onConfirm={() => edit({ kind: "clearTicked" })}
          disabled={progress.done === 0}
          className={`${ACTION_BUTTON} enabled:hover:text-danger`}
        >
          <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
          Clear ticked
        </ConfirmDeleteButton>
      </div>
      </HeightReveal>
      </div>
      </HeightReveal>
    </section>
  );
}

/** The List's name, edited in place; saved on blur or Enter, a blank edit puts the old name back. */
function ListTitleField({ list, onRename }: { list: List; onRename: (title: string) => void }) {
  const [title, setTitle] = useState(list.title);
  const commit = () => {
    if (!title.trim()) setTitle(list.title);
    else if (title.trim() !== list.title) onRename(title);
  };
  return (
    <input
      type="text"
      value={title}
      maxLength={MAX_LIST_TITLE_LENGTH}
      onChange={(e) => setTitle(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      aria-label={`Rename ${list.title}`}
      className="min-h-8 coarse:min-h-11 min-w-0 flex-1 truncate rounded-md border border-transparent bg-transparent px-1.5 text-base font-medium text-white focus:border-white/15 focus:bg-black/40 focus:outline-none"
    />
  );
}
