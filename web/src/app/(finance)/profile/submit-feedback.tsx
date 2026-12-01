"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { Notice } from "@/core/ui/kit";
import { SubmitButton } from "@/core/ui/submit-button";

const CHANGE_EVENT = "picket-profile-save-state";
type SaveState = "" | "saved";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

function readState(key: string): SaveState {
  try {
    return window.sessionStorage.getItem(key) === "saved" ? "saved" : "";
  } catch {
    return "";
  }
}

function writeState(key: string, value: SaveState) {
  try {
    if (value) window.sessionStorage.setItem(key, value);
    else window.sessionStorage.removeItem(key);
  } catch {
    // The profile save still works when browser session storage is unavailable.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function ProfileSubmitFeedback({
  id,
  label,
  pendingLabel,
  failed,
}: {
  id: string;
  label: string;
  pendingLabel: string;
  failed: boolean;
}) {
  const { pending } = useFormStatus();
  const getSnapshot = useCallback(() => readState(id), [id]);
  const state = useSyncExternalStore(subscribe, getSnapshot, () => "");

  useEffect(() => {
    if (failed) {
      writeState(id, "");
      return;
    }
    if (state !== "saved" || pending) return;
    const timer = window.setTimeout(() => writeState(id, ""), 5000);
    return () => window.clearTimeout(timer);
  }, [failed, id, pending, state]);

  return (
    <div className="pf-submit-feedback">
      <SubmitButton
        className="uk-button uk-button-primary"
        pendingLabel={pendingLabel}
        onClick={(event) => {
          if (event.currentTarget.form?.reportValidity() ?? true) writeState(id, "saved");
        }}
      >
        {label}
      </SubmitButton>
      {!failed && pending ? <Notice tone="neutral">{"\u0110ang l\u01b0u thay \u0111\u1ed5i\u2026"}</Notice> : null}
      {!failed && !pending && state === "saved" ? <Notice tone="success">{"\u0110\u00e3 l\u01b0u thay \u0111\u1ed5i."}</Notice> : null}
    </div>
  );
}
