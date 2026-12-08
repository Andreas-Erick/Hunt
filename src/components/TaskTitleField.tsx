"use client";

import React, { useEffect, useRef, useState } from "react";
import { MAX_TASK_TITLE_LENGTH } from "@/lib/syncTypes";
import { useCommandStore } from "@/store/useCommandStore";

type NativeInputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "defaultValue" | "onChange" | "maxLength"
>;

interface TaskTitleFieldProps extends NativeInputProps {
  taskId: string;
  /** The task's title as currently stored. */
  title: string;
  /** Called after Enter or Escape handed the field back (e.g. to close an inline editor). */
  onDone?: () => void;
}

/**
 * Renames a Task. The draft is saved on Enter and on blur; Escape puts the
 * stored title back. An empty name is never saved (the store keeps the old
 * title), so the field shows the stored one again. A title that changes
 * elsewhere (the phone, via sync) replaces the draft only while it is unedited.
 */
export function TaskTitleField({ taskId, title, onDone, onBlur, onKeyDown, ...inputProps }: TaskTitleFieldProps) {
  const updateTask = useCommandStore((s) => s.updateTask);
  const [draft, setDraft] = useState(title);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (!dirtyRef.current) setDraft(title);
  }, [title]);

  const commit = () => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    const next = draft.trim();
    if (!next || next === title) {
      setDraft(title);
      return;
    }
    void updateTask(taskId, { title: next });
  };

  return (
    <input
      type="text"
      {...inputProps}
      value={draft}
      maxLength={MAX_TASK_TITLE_LENGTH}
      onChange={(e) => {
        dirtyRef.current = true;
        setDraft(e.target.value);
      }}
      onBlur={(e) => {
        commit();
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        // Enter that confirms an IME composition is not a save.
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          commit();
          onDone?.();
        } else if (e.key === "Escape" && dirtyRef.current) {
          // First Escape drops the edit; the next one reaches the drawer and closes it.
          e.stopPropagation();
          dirtyRef.current = false;
          setDraft(title);
        } else if (e.key === "Escape") {
          onDone?.();
        }
        onKeyDown?.(e);
      }}
    />
  );
}
