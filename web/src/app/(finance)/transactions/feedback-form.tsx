"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useFormStatus } from "react-dom";

type FormAction = (data: FormData) => void | Promise<void>;
export const feedbackStorageKey = "picket:finance-action-feedback";
export const feedbackEventName = "picket:finance-action-feedback";

function PendingObserver({
  onSettled,
}: {
  onSettled: (successful: boolean) => void;
}) {
  const { pending } = useFormStatus();
  const wasPending = useRef(false);

  useEffect(() => {
    if (wasPending.current && !pending) {
      wasPending.current = false;
      onSettled(true);
    } else if (pending) {
      wasPending.current = true;
    }
  }, [pending, onSettled]);

  return null;
}

export function FeedbackForm({
  action,
  children,
  className,
  error = false,
  successMessage,
  successTarget,
  formRef,
  onBeforeSubmit,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  error?: boolean;
  successMessage: string;
  successTarget: string;
  formRef?: RefObject<HTMLFormElement | null>;
  onBeforeSubmit?: (event: FormEvent<HTMLFormElement>) => boolean;
}) {
  useEffect(() => {
    if (error) {
      try {
        window.sessionStorage.removeItem(feedbackStorageKey);
      } catch {
        // Feedback is best-effort when browser storage is unavailable.
      }
    }
  }, [error]);

  const onSettled = useCallback(() => {
    try {
      const raw = window.sessionStorage.getItem(feedbackStorageKey);
      if (!raw) return;
      const previous = JSON.parse(raw) as {
        target?: string;
        message?: string;
      };
      if (error || previous.target !== successTarget) {
        window.sessionStorage.removeItem(feedbackStorageKey);
        return;
      }
      window.sessionStorage.setItem(
        feedbackStorageKey,
        JSON.stringify({ ...previous, complete: true }),
      );
      window.dispatchEvent(new Event(feedbackEventName));
    } catch {
      // Feedback is best-effort when browser storage is unavailable.
    }
  }, [error, successTarget]);

  return (
    <form
      ref={formRef}
      action={action}
      className={className}
      onSubmit={(event) => {
        if (onBeforeSubmit && onBeforeSubmit(event) === false) {
          event.preventDefault();
          return;
        }
        try {
          window.sessionStorage.setItem(
            feedbackStorageKey,
            JSON.stringify({
              source: window.location.pathname,
              target: successTarget,
              message: successMessage,
              complete: false,
              submittedAt: Date.now(),
            }),
          );
          window.dispatchEvent(new Event(feedbackEventName));
        } catch {
          // Feedback is best-effort when browser storage is unavailable.
        }
      }}
    >
      {children}
      <PendingObserver onSettled={onSettled} />
    </form>
  );
}
