"use client";

import { useEffect, useRef, useState } from "react";
import { Button, IconTile } from "@/core/ui/kit";
import { SubmitButton } from "@/core/ui/submit-button";
import { archiveTransaction } from "../actions";
import { FeedbackForm } from "./feedback-form";

export function ArchiveConfirmDialog({
  transactionId,
  version,
  title,
  amountLabel,
  dateLabel,
  hasError,
}: {
  transactionId: string;
  version: number;
  title: string;
  amountLabel: string;
  dateLabel: string;
  hasError: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="uk-button uk-button-danger uk-button-sm"
        onClick={() => setOpen(true)}
      >
        Lưu trữ giao dịch
      </button>

      {open ? (
        <div
          className="tx-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div
            className="tx-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tx-archive-dialog-title"
            aria-describedby="tx-archive-dialog-desc"
          >
            <IconTile icon="download" tone="peach" />
            <h3 id="tx-archive-dialog-title">Lưu vào lưu trữ?</h3>
            <p id="tx-archive-dialog-desc">
              Giao dịch sẽ được ẩn khỏi danh sách chính và không còn được tính vào số dư, thống kê.
            </p>
            <div className="tx-modal-summary">
              <strong>{title}</strong>
              <span>
                {amountLabel} · {dateLabel}
              </span>
            </div>
            <div className="tx-modal-actions">
              <button
                ref={cancelRef}
                type="button"
                className="uk-button uk-button-secondary uk-button-sm"
                onClick={close}
              >
                Hủy
              </button>
              <FeedbackForm
                action={archiveTransaction}
                error={hasError}
                successMessage="Đã lưu trữ giao dịch."
                successTarget="/transactions"
              >
                <input type="hidden" name="id" value={transactionId} />
                <input type="hidden" name="version" value={version} />
                <SubmitButton
                  className="uk-button uk-button-danger uk-button-sm"
                  pendingLabel="Đang lưu trữ…"
                >
                  Xác nhận lưu trữ
                </SubmitButton>
              </FeedbackForm>
            </div>
            <p className="tx-modal-footnote">
              Bạn có thể đối chiếu lại số dư bất cứ lúc nào trong mục{" "}
              <Button href="/reconcile" variant="ghost" size="sm">
                Đối soát số dư
              </Button>
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
