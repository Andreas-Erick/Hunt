import React from "react";
import { GROWS_WITH_TEXT } from "./ui";

/**
 * The field that edits a Habit's notes or a Quest's description: one line tall
 * until the text needs more. Enter adds a line; Ctrl/Cmd+Enter saves the form.
 */
export function LongTextArea({ className = "", ...props }: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "rows" | "onKeyDown">) {
  return (
    <textarea
      {...props}
      rows={1}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }
      }}
      className={`${className} ${GROWS_WITH_TEXT} block resize-none`}
    />
  );
}
