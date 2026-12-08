"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AdminIcon } from "../ui/admin-icon";

/* Accessible modal: focus trap, Esc / close button / backdrop close, focus returns to the trigger.
   `children` may be a function receiving `close` (client callers that close after finishing);
   `defaultOpen` reopens a server-rendered form after a failed save; `preventClose` keeps it open
   while work (e.g. an upload) is running. */
export function AdminDialog({ title, trigger, children, triggerClassName = "ap-btn is-secondary", size = "default", defaultOpen = false, preventClose = false, triggerLabel, sheet = false }: {
  title: string;
  trigger: ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  triggerClassName?: string;
  size?: "default" | "wide";
  defaultOpen?: boolean;
  preventClose?: boolean;
  triggerLabel?: string;
  /** Bottom sheet, full width on phones (≤480 px). */
  sheet?: boolean;
}) {
  const [open, setOpenState] = useState(defaultOpen);
  const locked = useRef(preventClose);
  useEffect(() => { locked.current = preventClose; }, [preventClose]);
  const setOpen = useCallback((next: boolean) => { if (next || !locked.current) setOpenState(next); }, []);
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const previousPadding = document.body.style.paddingRight;
    // Hiding the page scrollbar would widen the layout by its width; pad the body instead.
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbar > 0) document.body.style.paddingRight = `${parseFloat(getComputedStyle(document.body).paddingRight) + scrollbar}px`;
    document.body.style.overflow = "hidden";
    const manageDialogKeys = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key !== "Tab") return;
      const focusable = [...(dialogRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex='-1'])") ?? [])];
      const first = focusable[0], last = focusable.at(-1);
      if (!first || !last) { event.preventDefault(); dialogRef.current?.focus(); }
      else if (!dialogRef.current?.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", manageDialogKeys);
    dialogRef.current?.querySelector<HTMLElement>("button, input, select, textarea, a[href], [tabindex]:not([tabindex='-1'])")?.focus();
    return () => {
      document.removeEventListener("keydown", manageDialogKeys);
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPadding;
    };
  }, [open, setOpen]);

  useEffect(() => {
    if (wasOpen.current && !open) triggerRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const dialog = open ? (
    <div className={`ap-root ap-dialog-layer${sheet ? " is-sheet" : ""}`} onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section ref={dialogRef} className={`ap-dialog${size === "wide" ? " is-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <header className="ap-dialog-head">
          <h2 id={titleId}>{title}</h2>
          <button className="ap-icon-btn" type="button" aria-label="Đóng cửa sổ" disabled={preventClose} onClick={() => setOpen(false)}><AdminIcon name="close" size={18} /></button>
        </header>
        <div className="ap-dialog-body">{typeof children === "function" ? children(() => setOpenState(false)) : children}</div>
      </section>
    </div>
  ) : null;

  return (
    <>
      <button ref={triggerRef} type="button" className={triggerClassName} aria-haspopup="dialog" aria-expanded={open} aria-label={triggerLabel} onClick={() => setOpen(true)}>
        {trigger}
      </button>
      {dialog && typeof document !== "undefined" ? createPortal(dialog, document.body) : null}
    </>
  );
}
