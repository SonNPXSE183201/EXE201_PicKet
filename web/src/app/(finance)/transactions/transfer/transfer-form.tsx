"use client";

import { useState } from "react";
import type { FinancialAccount } from "@picket/domain";
import { SubmitButton } from "@/core/ui/submit-button";
import {
  Button,
  Field,
  Notice,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { createTransfer } from "../../actions";
import { FormattedMoneyField } from "../formatted-money-field";
import { FeedbackForm } from "../feedback-form";

export function TransferForm({
  accounts,
  hasError,
}: {
  accounts: FinancialAccount[];
  hasError: boolean;
}) {
  const [sourceId, setSourceId] = useState(accounts[0]?.id ?? "");
  const [destinationId, setDestinationId] = useState(
    accounts.find((account) => account.id !== sourceId)?.id ?? "",
  );
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const source = accounts.find((account) => account.id === sourceId);
  const destination = accounts.find((account) => account.id === destinationId);
  const currenciesMatch =
    source && destination && source.currencyCode === destination.currencyCode;
  const canTransfer = accounts.length >= 2 && currenciesMatch;

  return (
    <div className="tx-operation-grid">
      <PaperCard className="tx-operation-form-card">
        <SectionHeading title="Thông tin chuyển tiền" />
        {accounts.length < 2 ? (
          <Notice tone="warning">
            Cần ít nhất hai ví đang hoạt động để chuyển tiền.
          </Notice>
        ) : null}
        {accounts.length >= 2 && !currenciesMatch ? (
          <Notice tone="warning">
            Chỉ có thể chuyển giữa hai ví dùng cùng loại tiền tệ.
          </Notice>
        ) : null}
        <FeedbackForm
          action={createTransfer}
          className="tx-operation-form"
          error={hasError}
          successMessage="Đã chuyển tiền giữa hai ví."
          successTarget="/transactions"
        >
          <div className="tx-transfer-wallets">
            <Field id="transfer-source" label="Từ ví">
              <select
                name="sourceAccountId"
                value={sourceId}
                required
                onChange={(event) => {
                  const nextSource = event.currentTarget.value;
                  setSourceId(nextSource);
                  if (nextSource === destinationId) {
                    setDestinationId(
                      accounts.find((account) => account.id !== nextSource)?.id ?? "",
                    );
                  }
                }}
              >
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} · {account.currencyCode}
                  </option>
                ))}
              </select>
            </Field>
            <span className="tx-transfer-arrow" aria-hidden="true">›</span>
            <Field id="transfer-destination" label="Đến ví">
              <select
                name="destinationAccountId"
                value={destinationId}
                required
                onChange={(event) => setDestinationId(event.currentTarget.value)}
              >
                {accounts.map((account) => (
                  <option
                    key={account.id}
                    value={account.id}
                    disabled={account.id === sourceId}
                  >
                    {account.name} · {account.currencyCode}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <FormattedMoneyField
            id="transfer-amount"
            label="Số tiền chuyển"
            name="amount"
            value={amount}
            onValueChange={setAmount}
            required
            min={1}
            max={9_000_000_000_000}
          />
          <Field id="transfer-title" label="Nội dung">
            <input maxLength={160} name="title" required />
          </Field>
          <Field id="transfer-date" label="Ngày chuyển">
            <input
              type="date"
              name="occurredAt"
              required
              value={date}
              onChange={(event) => setDate(event.currentTarget.value)}
            />
          </Field>
          <Field id="transfer-note" label="Ghi chú">
            <textarea maxLength={1000} name="note" rows={3} />
          </Field>
          {canTransfer ? (
            <Notice tone="success">
              Không phát sinh phí. Chuyển ví nội bộ không làm thay đổi tổng số dư.
            </Notice>
          ) : null}
          <div className="tx-operation-actions">
            <Button href="/transactions" variant="secondary">Hủy</Button>
            <SubmitButton
              className="uk-button uk-button-primary"
              disabled={!canTransfer}
              pendingLabel="Đang chuyển tiền…"
            >
              Xác nhận chuyển
            </SubmitButton>
          </div>
        </FeedbackForm>
      </PaperCard>
      <PaperCard className="tx-operation-preview">
        <SectionHeading title="Xem lại chuyển tiền" />
        <dl className="tx-transfer-preview">
          <div><dt>Ví nguồn</dt><dd>{source?.name ?? "Chưa chọn"}</dd></div>
          <div><dt>Ví nhận</dt><dd>{destination?.name ?? "Chưa chọn"}</dd></div>
        </dl>
        <strong className="tx-preview-amount">
          {amount ? Number(amount).toLocaleString("vi-VN") + " " + (source?.currencyCode ?? "VND") : "Nhập số tiền"}
        </strong>
        <p className="tx-operation-tip">
          Kiểm tra tên ví và số tiền trước khi xác nhận.
        </p>
      </PaperCard>
    </div>
  );
}
