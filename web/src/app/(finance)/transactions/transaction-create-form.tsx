"use client";

import { useMemo, useRef, useState } from "react";
import { formatVnd } from "@picket/domain";
import { Button, Field, IconTile } from "@/core/ui/kit";
import { SubmitButton } from "@/core/ui/submit-button";
import { createTransaction } from "../actions";
import { FeedbackForm } from "./feedback-form";
import { FormattedMoneyField } from "./formatted-money-field";
import {
  evaluateOverBudget,
  findPossibleDuplicate,
  type BudgetGuard,
  type DuplicateCandidate,
} from "./transaction-form-helpers";

interface ActiveAccountOption {
  id: string;
  name: string;
  currencyCode: string;
}

interface CategoryOption {
  id: string;
  name: string;
  kind: "expense" | "income" | "both";
}

function formatMoney(amount: number, currencyCode: string) {
  if (currencyCode === "VND") return formatVnd(amount);
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDayMonth(date: string) {
  const parts = date.split("-");
  if (parts.length !== 3) return date;
  return `${parts[2]}/${parts[1]}`;
}

export function TransactionCreateForm({
  accounts,
  categories,
  today,
  hasError,
  budgetGuards,
  duplicateCandidates,
}: {
  accounts: ActiveAccountOption[];
  categories: CategoryOption[];
  today: string;
  hasError: boolean;
  budgetGuards: BudgetGuard[];
  duplicateCandidates: DuplicateCandidate[];
}) {
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [title, setTitle] = useState("");
  const [amountDigits, setAmountDigits] = useState("");
  const [accountId, setAccountId] = useState(() => accounts[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [duplicateGateActive, setDuplicateGateActive] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const duplicatePanelRef = useRef<HTMLDivElement>(null);
  const bypassDuplicateRef = useRef(false);

  const selectedAccount = accounts.find((account) => account.id === accountId) ?? accounts[0];
  const currencyCode = selectedAccount?.currencyCode ?? "VND";
  const currencyMark = currencyCode === "USD" ? "$" : currencyCode === "VND" ? "đ" : currencyCode;
  const amount = amountDigits ? Number(amountDigits) : 0;

  const duplicateMatch = useMemo(
    () =>
      findPossibleDuplicate(
        { kind, amount, date, title, note },
        duplicateCandidates,
      ),
    [kind, amount, date, title, note, duplicateCandidates],
  );

  const budgetCheck = useMemo(
    () =>
      evaluateOverBudget(
        { kind, amount, categoryId, date, currencyCode },
        budgetGuards,
      ),
    [kind, amount, categoryId, date, currencyCode, budgetGuards],
  );

  if (accounts.length === 0) {
    return (
      <div className="tx-no-wallet" role="status">
        <IconTile icon="wallet" tone="blue" />
        <div className="tx-no-wallet-copy">
          <h3>Chưa có ví thanh toán</h3>
          <p>Tạo ví đầu tiên để bắt đầu ghi chép giao dịch.</p>
          <p className="tx-state-hint">Thêm ví mới để tiếp tục.</p>
        </div>
        <Button href="/accounts/new" icon="plus">
          Tạo ví mới
        </Button>
      </div>
    );
  }

  function resetDuplicateGate() {
    bypassDuplicateRef.current = false;
    setDuplicateGateActive(false);
  }

  function confirmSaveDespiteDuplicate() {
    bypassDuplicateRef.current = true;
    setDuplicateGateActive(false);
    formRef.current?.requestSubmit();
  }

  return (
    <FeedbackForm
      formRef={formRef}
      action={createTransaction}
      className="tx-create-form"
      error={hasError}
      successMessage="Đã lưu giao dịch."
      successTarget="/transactions"
      onBeforeSubmit={() => {
        if (duplicateMatch && !bypassDuplicateRef.current) {
          setDuplicateGateActive(true);
          requestAnimationFrame(() => duplicatePanelRef.current?.focus());
          return false;
        }
        bypassDuplicateRef.current = false;
        return true;
      }}
    >
      <Field id="transaction-kind" label="Loại giao dịch">
        <select
          name="kind"
          value={kind}
          onChange={(event) => {
            setKind(event.currentTarget.value as "expense" | "income");
            resetDuplicateGate();
          }}
        >
          <option value="expense">Chi tiêu</option>
          <option value="income">Thu nhập</option>
        </select>
      </Field>
      <div className="tx-wide-field">
        <Field id="transaction-title" label="Nội dung">
          <input
            maxLength={160}
            name="title"
            required
            value={title}
            onChange={(event) => {
              setTitle(event.currentTarget.value);
              resetDuplicateGate();
            }}
          />
        </Field>
      </div>
      <FormattedMoneyField
        id="transaction-amount"
        label="Số tiền"
        name="amount"
        value={amountDigits}
        onValueChange={(next) => {
          setAmountDigits(next);
          resetDuplicateGate();
        }}
        currency={currencyMark}
        required
        min={1}
        max={9_000_000_000_000}
      />
      <Field id="transaction-account" label="Ví thanh toán">
        <select
          name="accountId"
          required
          value={accountId}
          onChange={(event) => setAccountId(event.currentTarget.value)}
        >
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name} · {account.currencyCode}
            </option>
          ))}
        </select>
      </Field>
      <Field id="transaction-new-category" label="Danh mục">
        <select
          name="categoryId"
          value={categoryId}
          onChange={(event) => setCategoryId(event.currentTarget.value)}
        >
          <option value="">Chưa phân loại</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id="transaction-date" label="Ngày giao dịch">
        <input
          name="occurredAt"
          required
          type="date"
          value={date}
          onChange={(event) => {
            setDate(event.currentTarget.value);
            resetDuplicateGate();
          }}
        />
      </Field>
      <div className="tx-wide-field">
        <Field id="transaction-note" label="Ghi chú">
          <textarea
            maxLength={1000}
            name="note"
            rows={3}
            value={note}
            onChange={(event) => {
              setNote(event.currentTarget.value);
              resetDuplicateGate();
            }}
          />
        </Field>
      </div>

      {budgetCheck ? (
        <div
          className={`tx-state-alert tx-wide-field ${budgetCheck.level === "over" ? "is-over-budget" : "is-budget-warn"}`}
          role="status"
          aria-live="polite"
        >
          <IconTile icon="alert" tone="peach" />
          <div className="tx-state-alert-copy">
            <strong>
              {budgetCheck.level === "over"
                ? "Vượt hạn mức túi"
                : "Gần chạm hạn mức túi"}
            </strong>
            <p>
              {budgetCheck.level === "over"
                ? `Khoản chi sẽ vượt ngân sách ${budgetCheck.budget.name} tháng này (${formatMoney(budgetCheck.projected, budgetCheck.budget.currencyCode)} / ${formatMoney(budgetCheck.budget.limit, budgetCheck.budget.currencyCode)}, vượt ${formatMoney(budgetCheck.excess, budgetCheck.budget.currencyCode)}).`
                : `Sau khoản chi này, túi ${budgetCheck.budget.name} đạt ${budgetCheck.percent}% hạn mức tháng (${formatMoney(budgetCheck.projected, budgetCheck.budget.currencyCode)} / ${formatMoney(budgetCheck.budget.limit, budgetCheck.budget.currencyCode)}).`}
            </p>
            <p className="tx-state-hint">Điều chỉnh hạn mức hoặc tiếp tục lưu giao dịch.</p>
            <div className="tx-state-alert-actions">
              <Button href="/budgets" variant="secondary" size="sm">
                Xem túi ngân sách
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {duplicateMatch ? (
        <div
          ref={duplicatePanelRef}
          tabIndex={-1}
          className={`tx-state-alert tx-wide-field is-duplicate${duplicateGateActive ? " is-emphasized" : ""}`}
          role="alert"
        >
          <IconTile icon="alert" tone="peach" />
          <div className="tx-state-alert-copy">
            <strong>Có thể trùng giao dịch</strong>
            <p>
              Khoản {kind === "expense" ? "chi" : "thu"}{" "}
              {formatMoney(amount, currencyCode)} ngày {formatDayMonth(date)} khá giống khoản{" "}
              “{duplicateMatch.title}” đã ghi ({duplicateMatch.accountName}).
            </p>
            <p className="tx-state-hint">
              {duplicateGateActive
                ? "Xác nhận nếu bạn vẫn muốn lưu thêm giao dịch này."
                : "Xem lại giao dịch trước khi lưu."}
            </p>
            <div className="tx-state-alert-actions">
              <Button
                href={`/transactions/${duplicateMatch.id}`}
                variant="secondary"
                size="sm"
              >
                Xem khoản đã có
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={confirmSaveDespiteDuplicate}
              >
                Vẫn lưu
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="tx-create-actions">
        <SubmitButton
          className="uk-button uk-button-primary"
          pendingLabel="Đang lưu giao dịch…"
        >
          Lưu giao dịch
        </SubmitButton>
      </div>
    </FeedbackForm>
  );
}
