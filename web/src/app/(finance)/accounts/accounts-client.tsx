"use client";

import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";
import type { AccountKind, FinancialAccount } from "@picket/domain";
import { SubmitButton } from "@/core/ui/submit-button";
import {
  Badge,
  Button,
  EmptyState,
  Field,
  FilterBar,
  FilterChip,
  IconTile,
  MoneyInput,
  Notice,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { Icon } from "@/core/ui/workspace-icon";
import { archiveAccount, createAccount, updateAccount } from "../actions";
import {
  ACCOUNT_KIND_DESCRIPTIONS,
  ACCOUNT_KIND_ICONS,
  ACCOUNT_KIND_LABELS,
  ACCOUNT_KIND_TONES,
  accountTransactionsHref,
  currencySymbol,
  extractMoneyDigits,
  formatCurrencyAmount,
  formatMoneyInputDisplay,
  validateAccountFormInput,
  walletReconcileDiff,
} from "./wallet-helpers";

const FLASH_KEY = "picket-flash:/accounts";

const ACCOUNT_KIND_OPTIONS: readonly AccountKind[] = [
  "cash",
  "bank",
  "ewallet",
  "other",
];

export function setAccountsFlashMessage(message: string) {
  try {
    sessionStorage.setItem(FLASH_KEY, message);
  } catch {
    // Ignore storage restriction errors.
  }
}

export function AccountsFlashNotice({ hasError }: { hasError: boolean }) {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      const pending = sessionStorage.getItem(FLASH_KEY);
      if (pending) {
        sessionStorage.removeItem(FLASH_KEY);
        if (!hasError) {
          Promise.resolve().then(() => setMessage(pending));
        }
      }
    } catch {
      // Ignore storage restriction errors.
    }
  }, [hasError]);

  if (!message || hasError) return null;
  return (
    <div className="acc-notice-wrap">
      <Notice tone="success" title="Thành công">
        {message}
      </Notice>
    </div>
  );
}

export function CreateAccountForm({
  cancelHref = "/accounts",
}: {
  cancelHref?: string;
}) {
  const baseId = useId();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AccountKind>("cash");
  const [currencyCode, setCurrencyCode] = useState("VND");
  const [openingDigits, setOpeningDigits] = useState("0");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const nextErrors = validateAccountFormInput({
      name,
      currencyCode,
      openingBalanceDigits: openingDigits,
      requireOpeningBalance: true,
    });
    if (Object.keys(nextErrors).length > 0) {
      event.preventDefault();
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setAccountsFlashMessage(`Đã tạo ví "${name.trim()}".`);
  }

  return (
    <PaperCard className="acc-create-card" ariaLabel="Thêm ví hoặc tài khoản mới">
      <div className="acc-create-head">
        <IconTile icon={ACCOUNT_KIND_ICONS[kind]} tone={ACCOUNT_KIND_TONES[kind]} />
        <div>
          <h2>Thông tin ví mới</h2>
          <p>Số dư ban đầu là điểm bắt đầu để PicKet tính tổng tiền hiện tại.</p>
        </div>
      </div>

      <form action={createAccount} onSubmit={handleSubmit} className="acc-form" noValidate>
        <div className="uk-field">
          <label id={`${baseId}-kind-label`}>Loại tài khoản</label>
          <div
            className="acc-kind-grid"
            role="radiogroup"
            aria-labelledby={`${baseId}-kind-label`}
          >
            {ACCOUNT_KIND_OPTIONS.map((option) => {
              const selected = kind === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`acc-kind-tile${selected ? " is-selected" : ""}`}
                  onClick={() => setKind(option)}
                >
                  <IconTile
                    icon={ACCOUNT_KIND_ICONS[option]}
                    tone={ACCOUNT_KIND_TONES[option]}
                  />
                  <strong>{ACCOUNT_KIND_LABELS[option]}</strong>
                  <span>{ACCOUNT_KIND_DESCRIPTIONS[option]}</span>
                </button>
              );
            })}
          </div>
          <input type="hidden" name="kind" value={kind} />
        </div>

        <div className="acc-form-grid">
          <Field
            id={`${baseId}-name`}
            label="Tên tài khoản"
            error={errors.name}
          >
            <input
              name="name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
              }}
              placeholder="Ví dụ: Ví hằng ngày, Vietcombank"
              maxLength={80}
              required
            />
          </Field>

          <Field
            id={`${baseId}-currency`}
            label="Tiền tệ"
            helper="Mã ISO 3 chữ cái (ví dụ: VND, USD)."
            error={errors.currencyCode}
          >
            <input
              name="currencyCode"
              value={currencyCode}
              onChange={(event) => {
                setCurrencyCode(event.target.value.toUpperCase());
                if (errors.currencyCode) {
                  setErrors((prev) => ({ ...prev, currencyCode: "" }));
                }
              }}
              maxLength={3}
              required
            />
          </Field>

          <div className="acc-field-span">
            <Field
              id={`${baseId}-opening`}
              label="Số dư ban đầu"
              helper="Chỉ nhập số không âm, tự động phân cách hàng nghìn."
              error={errors.openingBalance}
            >
              <MoneyInput
                currency={currencySymbol(currencyCode)}
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                value={formatMoneyInputDisplay(openingDigits)}
                onChange={(event) => {
                  const digits = extractMoneyDigits(event.target.value);
                  setOpeningDigits(digits);
                  if (errors.openingBalance) {
                    setErrors((prev) => ({ ...prev, openingBalance: "" }));
                  }
                }}
                required
              />
            </Field>
          </div>
        </div>

        <input type="hidden" name="openingBalance" value={openingDigits || "0"} />

        <div className="acc-form-actions">
          <Button href={cancelHref} variant="secondary">
            Huỷ
          </Button>
          <SubmitButton
            className="uk-button uk-button-primary uk-button-md"
            pendingLabel="Đang tạo tài khoản…"
          >
            <Icon name="check" />
            <span>Tạo tài khoản</span>
          </SubmitButton>
        </div>
      </form>
    </PaperCard>
  );
}

export function AccountEditForm({
  account,
}: {
  account: FinancialAccount;
}) {
  const baseId = useId();
  const [name, setName] = useState(account.name);
  const [kind, setKind] = useState<AccountKind>(account.kind);
  const [currencyCode, setCurrencyCode] = useState(account.currencyCode);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const nextErrors = validateAccountFormInput({ name, currencyCode });
    if (Object.keys(nextErrors).length > 0) {
      event.preventDefault();
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setAccountsFlashMessage(`Đã lưu thay đổi cho ví "${name.trim()}".`);
  }

  return (
    <form action={updateAccount} onSubmit={handleSubmit} className="acc-form" noValidate>
      <input name="id" type="hidden" value={account.id} />
      <input name="version" type="hidden" value={account.version} />

      <div className="uk-field">
        <label id={`${baseId}-kind-label`}>Loại tài khoản</label>
        <div
          className="acc-kind-chips"
          role="radiogroup"
          aria-labelledby={`${baseId}-kind-label`}
        >
          {ACCOUNT_KIND_OPTIONS.map((option) => {
            const selected = kind === option;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`uk-chip${selected ? " is-active" : ""}`}
                onClick={() => setKind(option)}
              >
                {ACCOUNT_KIND_LABELS[option]}
              </button>
            );
          })}
        </div>
        <input type="hidden" name="kind" value={kind} />
      </div>

      <div className="acc-form-grid">
        <Field id={`${baseId}-name`} label="Tên tài khoản" error={errors.name}>
          <input
            name="name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
            }}
            maxLength={80}
            required
          />
        </Field>

        <Field
          id={`${baseId}-currency`}
          label="Tiền tệ"
          helper="Mã ISO 3 chữ cái (ví dụ: VND, USD)."
          error={errors.currencyCode}
        >
          <input
            name="currencyCode"
            value={currencyCode}
            onChange={(event) => {
              setCurrencyCode(event.target.value.toUpperCase());
              if (errors.currencyCode) {
                setErrors((prev) => ({ ...prev, currencyCode: "" }));
              }
            }}
            maxLength={3}
            required
          />
        </Field>
      </div>

      <div className="acc-form-actions">
        <Button href="/accounts" variant="secondary">
          Về danh sách
        </Button>
        <SubmitButton
          className="uk-button uk-button-primary uk-button-md"
          pendingLabel="Đang lưu…"
        >
          <Icon name="check" />
          <span>Lưu thay đổi</span>
        </SubmitButton>
      </div>
    </form>
  );
}

export function AccountArchiveControl({
  account,
}: {
  account: FinancialAccount;
}) {
  const [confirming, setConfirming] = useState(false);

  if (account.archived) {
    return (
      <Notice tone="neutral" title="Ví đã được lưu trữ">
        Ví này đã được lưu trữ nên không còn hiển thị trong nhóm ví đang hoạt động. Lịch sử giao dịch vẫn được giữ nguyên.
      </Notice>
    );
  }

  return (
    <div className="acc-archive-box">
      <p>
        Tài khoản sẽ không còn xuất hiện trong danh sách ví đang hoạt động. Giao dịch lịch sử vẫn được giữ lại.
      </p>
      {!confirming ? (
        <div>
          <Button
            variant="danger"
            size="sm"
            onClick={() => setConfirming(true)}
          >
            Lưu trữ tài khoản
          </Button>
        </div>
      ) : (
        <div className="acc-archive-confirm" role="region" aria-label="Xác nhận lưu trữ ví">
          <Notice tone="warning" title={`Xác nhận lưu trữ ví "${account.name}"?`}>
            Bạn sẽ không thể chọn ví này khi tạo giao dịch mới sau khi lưu trữ.
          </Notice>
          <div className="acc-archive-actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirming(false)}
            >
              Huỷ
            </Button>
            <form
              action={archiveAccount}
              onSubmit={() =>
                setAccountsFlashMessage(`Đã lưu trữ ví "${account.name}".`)
              }
            >
              <input name="id" type="hidden" value={account.id} />
              <input name="version" type="hidden" value={account.version} />
              <SubmitButton
                className="uk-button uk-button-danger uk-button-sm"
                pendingLabel="Đang lưu trữ…"
              >
                Xác nhận lưu trữ
              </SubmitButton>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function QuickReconcilePreview({
  accountId,
  currencyCode,
  currentBalance,
  archived,
}: {
  accountId: string;
  currencyCode: string;
  currentBalance: number;
  archived: boolean;
}) {
  const inputId = useId();
  const [actualDigits, setActualDigits] = useState("");
  const diff = walletReconcileDiff(currentBalance, actualDigits);

  if (archived) {
    return (
      <div className="acc-quick-reconcile">
        <p className="acc-quick-desc">
          Ví đã lưu trữ không cần đối soát định kỳ. Bạn vẫn có thể xem lại toàn bộ giao dịch đã ghi nhận.
        </p>
        <Button href={accountTransactionsHref(accountId)} variant="secondary" size="sm">
          Xem lịch sử giao dịch
        </Button>
      </div>
    );
  }

  return (
    <div className="acc-quick-reconcile">
      <p className="acc-quick-desc">
        So sánh số dư ứng dụng với số tiền thực tế đang có trước khi tạo bút toán đối soát.
      </p>
      <Field id={inputId} label="Số dư thực tế">
        <MoneyInput
          currency={currencySymbol(currencyCode)}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Nhập số tiền hiện có"
          value={formatMoneyInputDisplay(actualDigits)}
          onChange={(event) =>
            setActualDigits(extractMoneyDigits(event.target.value))
          }
        />
      </Field>
      {diff !== null ? (
        <div className="acc-quick-diff" role="status">
          <span>Chênh lệch ước tính</span>
          <strong className={diff > 0 ? "is-income" : diff < 0 ? "is-expense" : ""}>
            {diff > 0 ? "+" : diff < 0 ? "−" : ""}
            {formatCurrencyAmount(Math.abs(diff), currencyCode)}
          </strong>
        </div>
      ) : null}
      <Button href={`/reconcile?wallet=${accountId}`} variant="secondary" icon="check">
        Đối soát số dư
      </Button>
    </div>
  );
}

export function WalletGridSection({
  accounts,
  balances,
}: {
  accounts: readonly FinancialAccount[];
  balances: Record<string, number>;
}) {
  const [filter, setFilter] = useState<"active" | "all" | "archived">("active");

  const visibleAccounts = accounts.filter((account) => {
    if (account.deletedAt) return false;
    if (filter === "active") return !account.archived;
    if (filter === "archived") return account.archived;
    return true;
  });

  const activeCount = accounts.filter((a) => !a.archived && !a.deletedAt).length;
  const archivedCount = accounts.filter((a) => a.archived && !a.deletedAt).length;

  return (
    <section className="acc-list-section" aria-label="Danh sách các ví của bạn">
      <SectionHeading title="Các ví của bạn" />

      {accounts.length > 0 && archivedCount > 0 ? (
        <div className="acc-filter-wrap">
          <FilterBar
            filters={
              <>
                <FilterChip active={filter === "active"} onClick={() => setFilter("active")}>
                  Đang hoạt động ({activeCount})
                </FilterChip>
                <FilterChip active={filter === "archived"} onClick={() => setFilter("archived")}>
                  Đã lưu trữ ({archivedCount})
                </FilterChip>
                <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
                  Tất cả ({activeCount + archivedCount})
                </FilterChip>
              </>
            }
          />
        </div>
      ) : null}

      {visibleAccounts.length === 0 ? (
        <PaperCard>
          <EmptyState
            icon="wallet"
            title={
              accounts.length === 0
                ? "Chưa có ví nào"
                : "Không có ví nào trong mục này"
            }
            description={
              accounts.length === 0
                ? "Tạo ví đầu tiên để ghi chép thu chi và theo dõi số dư theo từng nguồn tiền."
                : "Chuyển bộ lọc để xem các ví khác hoặc thêm ví mới."
            }
            action={
              accounts.length === 0 ? (
                <Button href="/accounts/new" icon="plus">
                  Tạo ví đầu tiên
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setFilter("all")}>
                  Xem tất cả ví
                </Button>
              )
            }
          />
        </PaperCard>
      ) : (
        <div className="acc-grid">
          {visibleAccounts.map((account) => {
            const balance = balances[account.id] ?? 0;
            return (
              <PaperCard
                className={`acc-wallet-card${account.archived ? " is-archived" : ""}`}
                key={account.id}
              >
                <Link href={`/accounts/${account.id}`} className="acc-wallet-main-link">
                  <div className="acc-wallet-top">
                    <IconTile
                      icon={ACCOUNT_KIND_ICONS[account.kind]}
                      tone={ACCOUNT_KIND_TONES[account.kind]}
                    />
                    <Badge status={account.archived ? "neutral" : "success"}>
                      {account.archived ? "Đã lưu trữ" : "Đang hoạt động"}
                    </Badge>
                  </div>

                  <div className="acc-wallet-copy">
                    <h3>{account.name}</h3>
                    <p>
                      {ACCOUNT_KIND_LABELS[account.kind]} · {ACCOUNT_KIND_DESCRIPTIONS[account.kind]} · {account.currencyCode}
                    </p>
                  </div>

                  <strong className={`acc-wallet-balance${balance < 0 ? " is-negative" : ""}`}>
                    {formatCurrencyAmount(balance, account.currencyCode)}
                  </strong>
                </Link>

                <div className="acc-wallet-footer">
                  <Link
                    href={accountTransactionsHref(account.id)}
                    className="acc-wallet-link"
                  >
                    <span>Xem giao dịch</span>
                    <Icon name="chevronRight" />
                  </Link>
                  <div className="acc-wallet-tools">
                    {!account.archived ? (
                      <Button
                        href={`/reconcile?wallet=${account.id}`}
                        variant="ghost"
                        size="sm"
                      >
                        Đối soát
                      </Button>
                    ) : null}
                    <Button
                      href={`/accounts/${account.id}`}
                      variant="secondary"
                      size="sm"
                    >
                      Chi tiết
                    </Button>
                  </div>
                </div>
              </PaperCard>
            );
          })}
        </div>
      )}
    </section>
  );
}
