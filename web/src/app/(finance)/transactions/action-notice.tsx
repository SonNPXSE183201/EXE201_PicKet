"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Notice } from "@/core/ui/kit";
import { feedbackEventName, feedbackStorageKey } from "./feedback-form";

type PendingFeedback = {
  source?: string;
  target?: string;
  message?: string;
  complete?: boolean;
  submittedAt?: number;
};

export function ActionNotice() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const hasError = searchParams.has("error");
  const [message, setMessage] = useState("");

  useEffect(() => {
    function checkFeedback() {
      try {
        if (hasError) {
          setMessage("");
        }
        const raw = window.sessionStorage.getItem(feedbackStorageKey);
        if (!raw) return;
        const feedback = JSON.parse(raw) as PendingFeedback;
        if (
          !feedback.submittedAt ||
          Date.now() - feedback.submittedAt > 120_000
        ) {
          window.sessionStorage.removeItem(feedbackStorageKey);
          return;
        }
        if (pathname !== feedback.target) return;
        if (hasError) {
          window.sessionStorage.removeItem(feedbackStorageKey);
          return;
        }
        if (feedback.complete || feedback.source !== feedback.target) {
          window.sessionStorage.removeItem(feedbackStorageKey);
          setMessage(feedback.message ?? "Đã lưu thay đổi.");
        }
      } catch {
        window.sessionStorage.removeItem(feedbackStorageKey);
      }
    }

    checkFeedback();
    window.addEventListener(feedbackEventName, checkFeedback);
    return () => window.removeEventListener(feedbackEventName, checkFeedback);
  }, [hasError, pathname]);

  return message ? <Notice tone="success">{message}</Notice> : null;
}
