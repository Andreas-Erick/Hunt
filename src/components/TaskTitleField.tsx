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
  /**
   * Wraps like the title it replaces (a textarea that sizes to its text), so an inline
   * rename of a two-line title keeps its lines instead of collapsing the card to one.
   * Enter still saves; it never inserts a line break.
   */
  multiline?: boolean;
}

/**
 * Renames a Task. The draft is saved on Enter and on blur; Escape puts the
 * stored title back. An empty name is never saved (the store keeps the old
 * title), so the field shows the stored one again. A title that changes
 * elsewhere (the phone, via sync) replaces the draft only while it is unedited.
 */
export function TaskTitleField({ taskId, title, onDone, onBlur, onKeyDown, multiline = false, ...inputProps }: TaskTitleFieldProps) {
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

  const shared = {
    value: draft,
    maxLength: MAX_TASK_TITLE_LENGTH,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      dirtyRef.current = true;
      // A pasted line break never reaches the title.
      setDraft(e.target.value.replace(/[\r\n]+/g, " "));
    },
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      commit();
      // The caller's handlers are typed for the input; the textarea event has the same shape.
      onBlur?.(e as React.FocusEvent<HTMLInputElement>);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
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
        onKeyDown?.(e as React.KeyboardEvent<HTMLInputElement>);
    },
  };

  if (multiline) {
    const { className, ...rest } = inputProps;
    return (
      <textarea
        {...(rest as React.TextareaHTMLAttributes<HTMLTextAreaElement>)}
        {...shared}
        rows={1}
        className={`resize-none overflow-hidden [field-sizing:content] ${className ?? ""}`}
      />
    );
  }
  return <input type="text" {...inputProps} {...shared} />;
}
