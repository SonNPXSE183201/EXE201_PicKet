"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import type { FinancialAccount, Transaction } from "@picket/domain";
import {
  clearedBalance,
  statementCandidates,
} from "@/core/finance/reconciliation-policy";
import {
  Badge,
  Button,
  EmptyState,
  Field,
  IconTile,
  MoneyInput,
  Notice,
  PaperCard,
  SectionHeading,
  TableAmount,
  TableIdentity,
  type KitTone,
} from "@/core/ui/kit";
import { Icon } from "@/core/ui/workspace-icon";
import { reconcile } from "./reconcile-action";
import {
  extractReconcileDigits,
  formatReconcileAmount,
  formatReconcileMoneyInput,
  formatShortDate,
  RECONCILE_KIND_LABEL,
  reconcileCurrencySymbol,
  validateReconcileInput,
} from "./reconcile-helpers";

type Pending = {
  requestId: string;
  accountId: string;
  statementDate: string;
  statementBalance: string;
  reason: string;
  selectedTransactionIds: string[];
  confirmation: string;
};

const ACCOUNT_KIND_LABELS: Record<FinancialAccount["kind"], string> = {
  cash: "Tiền mặt",
  bank: "Ngân hàng",
  ewallet: "Ví điện tử",
  other: "Khác",
};

const KIND_TONES: Record<Transaction["kind"], KitTone> = {
  income: "mint",
  expense: "peach",
  transfer: "blue",
  refund: "lilac",
};

const KIND_ICONS: Record<Transaction["kind"], string> = {
  income: "transfer",
  expense: "receipt",
  transfer: "transfer",
  refund: "check",
};

export function ReconcileForm({
  accounts,
  transactions,
  requestId,
  owner,
  maxDate,
  initialWalletId,
}: {
  accounts: FinancialAccount[];
  transactions: Transaction[];
  requestId: string;
  owner: string;
  maxDate: string;
  initialWalletId?: string;
}) {
  const baseId = useId();
  const defaultWallet =
    accounts.find((a) => a.id === initialWalletId)?.id ?? accounts[0]?.id ?? "";

  const [state, setState] = useState({ message: "", done: false });
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState<Pending | null>(null);
  const [wallet, setWallet] = useState(defaultWallet);
  const [day, setDay] = useState(maxDate);
  const [targetDigits, setTargetDigits] = useState("");
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selectedByWallet, setSelectedByWallet] = useState<
    Record<string, string[]>
  >({});

  const eligible = statementCandidates(transactions, wallet, day);
  const account = accounts.find((a) => a.id === wallet);
  const selected =
    selectedByWallet[wallet] ??
    transactions
      .filter((t) => t.reconciledAccountIds?.includes(wallet))
      .map((t) => t.id);
  const selectedRows = eligible.filter((t) => selected.includes(t.id));
  const cleared = clearedBalance(
    account?.openingBalance ?? 0,
    wallet,
    eligible,
    selected,
  );
  const difference =
    targetDigits && /^\d+$/.test(targetDigits)
      ? Number(targetDigits) - cleared
      : null;

  const currencyCode = account?.currencyCode ?? "VND";
  const money = (amount: number) => formatReconcileAmount(amount, currencyCode);
  const key = "picket-web.reconcile." + owner;

  useEffect(() => {
    Promise.resolve().then(() => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const value = JSON.parse(raw) as Pending;
        if (!value.requestId || !accounts.some((a) => a.id === value.accountId))
          return;
        setSaved(value);
        setWallet(value.accountId);
        setState({
          done: false,
          message:
            "Có yêu cầu chưa nhận được xác nhận. Tiếp tục yêu cầu cũ để tránh tạo điều chỉnh trùng.",
        });
      } catch {
        setState({
          done: false,
          message:
            "Không đọc được yêu cầu đối soát tạm. Hãy kiểm tra dữ liệu trước khi đối soát mới.",
        });
      }
    });
  }, [key, accounts]);

  if (accounts.length === 0) {
    return (
      <PaperCard>
        <EmptyState
          icon="wallet"
          title="Chưa có ví đang hoạt động"
          description="Tạo ít nhất một ví trước khi đối soát số dư với sao kê ngân hàng hoặc tiền mặt."
          action={
            <Button href="/accounts#new-account" icon="plus">
              Tạo ví mới
            </Button>
          }
        />
      </PaperCard>
    );
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || state.done) return;

    if (!saved) {
      const nextErrors = validateReconcileInput({
        accountId: wallet,
        statementDate: day,
        maxDate,
        statementBalanceDigits: targetDigits,
        difference,
        reason,
        confirmation,
      });
      if (Object.keys(nextErrors).length > 0) {
        setErrors(nextErrors);
        return;
      }
      setErrors({});
    }

    const value: Pending = saved ?? {
      requestId,
      accountId: wallet,
      statementDate: day,
      statementBalance: targetDigits,
      reason: reason.trim(),
      confirmation: confirmation.trim(),
      selectedTransactionIds: selectedRows.map((t) => t.id),
    };

    setPending(true);
    try {
      localStorage.setItem(key, JSON.stringify(value));
      setSaved(value);
      const data = new FormData();
      for (const [k, v] of Object.entries(value)) {
        if (Array.isArray(v)) {
          for (const itemId of v) data.append(k, itemId);
        } else {
          data.set(k, v);
        }
      }
      const result = await reconcile(state, data);
      setState(result);
      if (result.done || result.retryable === false) {
        localStorage.removeItem(key);
        setSaved(null);
      }
    } catch {
      setState({
        done: false,
        message:
          "Chưa gửi hoặc chưa nhận được xác nhận. Yêu cầu tạm được giữ riêng theo tài khoản trên trình duyệt này. Kiểm tra kết nối rồi tiếp tục, không tạo mã mới.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="rec-layout" noValidate>
      {state.message ? (
        <div className="rec-notice-full">
          <Notice
            tone={state.done ? "success" : "danger"}
            title={state.done ? "Đối soát hoàn tất" : "Cần kiểm tra"}
          >
            {state.message}
          </Notice>
        </div>
      ) : null}

      <div className="rec-top-grid">
        <PaperCard className="rec-wallet-summary" ariaLabel="Tóm tắt số dư đối soát">
          <div className="rec-summary-head">
            <div className="rec-summary-id">
              <IconTile icon="wallet" tone="blue" />
              <div>
                <p className="rec-summary-eyebrow">Số dư từ các khoản đã chọn</p>
                <h2>{account?.name ?? "Chọn ví"}</h2>
              </div>
            </div>
            <Badge status="success">
              {account ? ACCOUNT_KIND_LABELS[account.kind] : "Ví"} · {currencyCode}
            </Badge>
          </div>

          <strong className="rec-cleared-amount">{money(cleared)}</strong>

          <div className="rec-metrics">
            <div className="rec-metric-item">
              <span>Số dư ban đầu</span>
              <strong>{money(account?.openingBalance ?? 0)}</strong>
            </div>
            <div className="rec-metric-item">
              <span>Giao dịch đã khớp</span>
              <strong>
                {selectedRows.length} / {eligible.length} khoản
              </strong>
            </div>
            <div className="rec-metric-item">
              <span>Chênh lệch dự kiến</span>
              <strong
                className={
                  difference === null
                    ? ""
                    : difference === 0
                      ? "rec-diff-ok"
                      : "rec-diff-warn"
                }
              >
                {difference === null
                  ? "Chưa nhập sao kê"
                  : difference === 0
                    ? "Khớp hoàn toàn (0)"
                    : `${difference > 0 ? "+" : ""}${money(difference)}`}
              </strong>
            </div>
          </div>

          <p className="rec-summary-note">
            Chỉ số dư ban đầu và các khoản bạn chọn bên dưới được tính vào số dư
            đối soát. Các khoản chưa chọn không bị thay đổi.
          </p>
        </PaperCard>

        <PaperCard className="rec-form-card" ariaLabel="Thông tin sao kê">
          <div className="rec-form-head">
            <h2>{saved ? "Tiếp tục yêu cầu đang chờ" : "Đối chiếu với sao kê"}</h2>
            <p>
              {saved
                ? "Nội dung yêu cầu đã gửi được giữ nguyên khi thử lại để tránh tạo điều chỉnh trùng."
                : "Nhập ngày sao kê và số dư thực tế để so sánh."}
            </p>
          </div>

          {saved ? (
            <div className="rec-pending-box">
              <div className="rec-pending-row">
                <span>Ví</span>
                <strong>
                  {accounts.find((a) => a.id === saved.accountId)?.name ?? "Ví"}
                </strong>
              </div>
              <div className="rec-pending-row">
                <span>Ngày sao kê</span>
                <strong>{formatShortDate(saved.statementDate)}</strong>
              </div>
              <div className="rec-pending-row">
                <span>Số dư sao kê</span>
                <strong>{money(Number(saved.statementBalance))}</strong>
              </div>
              <div className="rec-pending-row">
                <span>Giao dịch đã chọn</span>
                <strong>{saved.selectedTransactionIds.length} khoản</strong>
              </div>
              {saved.reason ? (
                <div className="rec-pending-row">
                  <span>Lý do</span>
                  <strong>{saved.reason}</strong>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="rec-fields">
              <div className="rec-fields-row">
                <Field id={`${baseId}-wallet`} label="Ví" error={errors.accountId}>
                  <select
                    name="accountId"
                    required
                    value={wallet}
                    onChange={(event) => {
                      setWallet(event.target.value);
                      if (errors.accountId) {
                        setErrors((prev) => ({ ...prev, accountId: "" }));
                      }
                    }}
                  >
                    {accounts.map((item) => (
                      <option value={item.id} key={item.id}>
                        {item.name} ({item.currencyCode})
                      </option>
                    ))}
                  </select>
                </Field>

                <Field
                  id={`${baseId}-date`}
                  label="Ngày sao kê"
                  error={errors.statementDate}
                >
                  <input
                    type="date"
                    name="statementDate"
                    required
                    value={day}
                    max={maxDate}
                    onChange={(event) => {
                      setDay(event.target.value);
                      if (errors.statementDate) {
                        setErrors((prev) => ({ ...prev, statementDate: "" }));
                      }
                    }}
                  />
                </Field>
              </div>

              <Field
                id={`${baseId}-balance`}
                label="Số dư trên sao kê"
                helper="Chỉ nhập số không âm theo đơn vị tiền tệ của ví."
                error={errors.statementBalance}
              >
                <MoneyInput
                  currency={reconcileCurrencySymbol(currencyCode)}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  value={formatReconcileMoneyInput(targetDigits)}
                  onChange={(event) => {
                    const digits = extractReconcileDigits(event.target.value);
                    setTargetDigits(digits);
                    if (errors.statementBalance) {
                      setErrors((prev) => ({ ...prev, statementBalance: "" }));
                    }
                  }}
                  required
                />
              </Field>
              <input type="hidden" name="statementBalance" value={targetDigits} />

              <Field
                id={`${baseId}-reason`}
                label={difference === 0 ? "Lý do (tuỳ chọn)" : "Lý do điều chỉnh"}
                helper={
                  difference !== null && difference !== 0
                    ? "Bắt buộc ghi rõ lý do khi có chênh lệch số dư."
                    : "Ghi chú ngắn gọn cho lần đối soát này."
                }
                error={errors.reason}
              >
                <textarea
                  name="reason"
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    if (errors.reason) {
                      setErrors((prev) => ({ ...prev, reason: "" }));
                    }
                  }}
                  placeholder="Ví dụ: Phí chuyển khoản tháng này chưa ghi chép"
                  required={difference !== 0}
                  maxLength={1000}
                  rows={2}
                />
              </Field>

              <Field
                id={`${baseId}-confirm`}
                label="Nhập RECONCILE để xác nhận"
                helper="Thao tác có thể tạo giao dịch điều chỉnh cho phần chênh lệch."
                error={errors.confirmation}
              >
                <input
                  name="confirmation"
                  value={confirmation}
                  onChange={(event) => {
                    setConfirmation(event.target.value);
                    if (errors.confirmation) {
                      setErrors((prev) => ({ ...prev, confirmation: "" }));
                    }
                  }}
                  placeholder="RECONCILE"
                  pattern="RECONCILE"
                  required
                  autoComplete="off"
                />
              </Field>
            </div>
          )}

          <div className="rec-submit-row">
            <Button
              type="submit"
              icon={pending ? undefined : "check"}
              disabled={pending || state.done || !accounts.length}
            >
              {pending
                ? "Đang đối soát…"
                : state.done
                  ? "Đã đối soát"
                  : saved
                    ? "Tiếp tục cùng yêu cầu"
                    : "Xác nhận đối soát"}
            </Button>
          </div>
        </PaperCard>
      </div>

      {!saved ? (
        <section className="rec-tx-section" aria-label="Giao dịch đã khớp sao kê">
          <SectionHeading
            title={`Giao dịch đã khớp sao kê (${selectedRows.length}/${eligible.length})`}
            action={
              <div className="rec-tx-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={eligible.length === 0}
                  onClick={() =>
                    setSelectedByWallet((s) => ({
                      ...s,
                      [wallet]: eligible.map((t) => t.id),
                    }))
                  }
                >
                  Chọn tất cả
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={selectedRows.length === 0}
                  onClick={() =>
                    setSelectedByWallet((s) => ({ ...s, [wallet]: [] }))
                  }
                >
                  Bỏ chọn
                </Button>
              </div>
            }
          />

          <PaperCard className="rec-tx-card" serrated>
            {eligible.length === 0 ? (
              <EmptyState
                icon="receipt"
                title="Chưa có giao dịch đến ngày sao kê"
                description="Không có giao dịch nào thuộc ví này tính đến ngày đã chọn. Bạn vẫn có thể đối soát theo số dư ban đầu."
              />
            ) : (
              <div className="uk-table-wrap">
                <table className="uk-table rec-table" aria-label="Giao dịch trong ví">
                  <thead>
                    <tr>
                      <th scope="col" className="rec-col-check">Khớp</th>
                      <th scope="col">Giao dịch</th>
                      <th scope="col">Loại</th>
                      <th scope="col">Ngày</th>
                      <th scope="col" className="is-right">Số tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {eligible.map((tx) => {
                      const isChecked = selected.includes(tx.id);
                      const isCredit =
                        tx.kind === "income" ||
                        tx.kind === "refund" ||
                        (tx.kind === "transfer" && tx.destinationAccountId === wallet);
                      const sign = isCredit ? "+" : "−";
                      return (
                        <tr
                          key={tx.id}
                          className={isChecked ? "rec-row-selected" : undefined}
                        >
                          <td data-label="Khớp" className="rec-col-check">
                            <label className="uk-checkbox rec-row-checkbox">
                              <input
                                type="checkbox"
                                name="selectedTransactionIds"
                                value={tx.id}
                                checked={isChecked}
                                aria-label={`Chọn giao dịch ${tx.title}`}
                                onChange={(event) =>
                                  setSelectedByWallet((s) => ({
                                    ...s,
                                    [wallet]: event.target.checked
                                      ? [...new Set([...selected, tx.id])]
                                      : selected.filter((itemId) => itemId !== tx.id),
                                  }))
                                }
                              />
                              <span className="sr-only">Khớp sao kê</span>
                            </label>
                          </td>
                          <td data-label="Giao dịch">
                            <TableIdentity
                              title={tx.title}
                              secondary={tx.note || RECONCILE_KIND_LABEL[tx.kind]}
                              icon={KIND_ICONS[tx.kind]}
                              tone={KIND_TONES[tx.kind]}
                            />
                          </td>
                          <td data-label="Loại">
                            <Badge status={isCredit ? "success" : "neutral"}>
                              {RECONCILE_KIND_LABEL[tx.kind]}
                            </Badge>
                          </td>
                          <td data-label="Ngày">
                            <span className="rec-date-cell">
                              {formatShortDate(tx.occurredAt)}
                            </span>
                          </td>
                          <td data-label="Số tiền" className="is-right">
                            <TableAmount tone={isCredit ? "income" : "expense"}>
                              {sign}
                              {money(Math.abs(tx.amount))}
                            </TableAmount>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </PaperCard>
        </section>
      ) : null}

      <p className="rec-footnote">
        <Icon name="shield" />
        <span>
          Yêu cầu đang chờ được lưu tạm trên trình duyệt theo tài khoản để thử lại
          an toàn với cùng mã giao dịch.
        </span>
      </p>
    </form>
  );
}
