"use client";

import { useId, useState } from "react";
import type { Bill, BillStatus } from "@picket/domain";
import { SubmitButton } from "@/core/ui/submit-button";
import { Button, Field, Notice } from "@/core/ui/kit";
import { archiveBill, updateBill } from "../actions";
import { FeedbackForm } from "../transactions/feedback-form";
import { FormattedMoneyField } from "../transactions/formatted-money-field";
import {
  BILL_STATUS_LABELS,
  BILL_STATUS_OPTIONS,
  billDateValue,
} from "./bill-helpers";

export function BillEditForm({
  bill,
  hasError,
}: {
  bill: Bill;
  hasError: boolean;
}) {
  const baseId = useId();
  const [status, setStatus] = useState<BillStatus>(bill.status);

  return (
    <FeedbackForm
      action={updateBill}
      className="bill-detail-form"
      error={hasError}
      successMessage={`Đã cập nhật kỳ thanh toán "${bill.title}".`}
      successTarget="/bills"
    >
      <input name="id" type="hidden" value={bill.id} />
      <input name="version" type="hidden" value={bill.version} />

      <div className="bill-detail-form-grid">
        <Field id={`${baseId}-title`} label="Tên hóa đơn">
          <input defaultValue={bill.title} name="title" required maxLength={160} />
        </Field>

        <FormattedMoneyField
          id={`${baseId}-amount`}
          label="Số tiền"
          name="amount"
          defaultValue={bill.amount}
          required
          min={1}
          max={9_000_000_000_000}
        />

        <Field id={`${baseId}-due`} label="Ngày đến hạn">
          <input
            defaultValue={billDateValue(bill.dueAt)}
            name="dueAt"
            required
            type="date"
          />
        </Field>

        <div className="uk-field">
          <label id={`${baseId}-status-label`}>Trạng thái</label>
          <div
            className="bill-status-chips"
            role="radiogroup"
            aria-labelledby={`${baseId}-status-label`}
          >
            {BILL_STATUS_OPTIONS.map((option) => {
              const selected = status === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`uk-chip${selected ? " is-active" : ""}`}
                  onClick={() => setStatus(option)}
                >
                  {BILL_STATUS_LABELS[option]}
                </button>
              );
            })}
          </div>
          <input type="hidden" name="status" value={status} />
        </div>
      </div>

      <div className="bill-detail-form-actions">
        <Button href="/bills" variant="secondary">
          Huỷ
        </Button>
        <SubmitButton
          className="uk-button uk-button-primary"
          pendingLabel="Đang lưu…"
        >
          Lưu thay đổi
        </SubmitButton>
      </div>
    </FeedbackForm>
  );
}

export function BillArchiveControl({
  bill,
  hasError,
}: {
  bill: Bill;
  hasError: boolean;
}) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="bill-archive-box">
      <p>
        Kỳ thanh toán sau khi lưu trữ sẽ không còn xuất hiện trong danh sách theo dõi.
      </p>
      {!confirming ? (
        <div>
          <Button
            variant="danger"
            size="sm"
            onClick={() => setConfirming(true)}
          >
            Lưu trữ hóa đơn
          </Button>
        </div>
      ) : (
        <div className="bill-archive-confirm" role="region" aria-label="Xác nhận lưu trữ hóa đơn">
          <Notice tone="warning" title={`Lưu trữ "${bill.title}"?`}>
            Bạn có thể tạo lại kỳ thanh toán mới nếu cần theo dõi tiếp.
          </Notice>
          <div className="bill-archive-actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirming(false)}
            >
              Huỷ
            </Button>
            <FeedbackForm
              action={archiveBill}
              error={hasError}
              successMessage={`Đã lưu trữ hóa đơn "${bill.title}".`}
              successTarget="/bills"
            >
              <input name="id" type="hidden" value={bill.id} />
              <input name="version" type="hidden" value={bill.version} />
              <SubmitButton
                className="uk-button uk-button-danger uk-button-sm"
                pendingLabel="Đang lưu trữ…"
              >
                Xác nhận lưu trữ
              </SubmitButton>
            </FeedbackForm>
          </div>
        </div>
      )}
    </div>
  );
}
