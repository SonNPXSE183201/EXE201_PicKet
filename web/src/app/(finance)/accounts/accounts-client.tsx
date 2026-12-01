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
  currencySymbol,
  extractMoneyDigits,
  formatCurrencyAmount,
  formatMoneyInputDisplay,
  validateAccountFormInput,
} from "./wallet-helpers";

const FLASH_KEY = "picket-flash:/accounts";

function setFlashMessage(message: string) {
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

export function CreateAccountForm() {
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
    setFlashMessage(`Đã tạo ví "${name.trim()}".`);
  }

  return (
    <PaperCard className="acc-create-card" ariaLabel="Thêm ví hoặc tài khoản mới">
      <div id="new-account" className="acc-card-anchor" />
      <div className="acc-create-head">
        <IconTile icon="wallet" tone="peach" />
        <div>
          <h2>Thêm ví mới</h2>
          <p>Theo dõi riêng từng nguồn tiền mặt, ngân hàng hoặc ví điện tử.</p>
        </div>
      </div>

      <form action={createAccount} onSubmit={handleSubmit} className="acc-form" noValidate>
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

          <Field id={`${baseId}-kind`} label="Loại tài khoản">
            <select
              name="kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as AccountKind)}
            >
              <option value="cash">Tiền mặt</option>
              <option value="bank">Ngân hàng</option>
              <option value="ewallet">Ví điện tử</option>
              <option value="other">Khác</option>
            </select>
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

        <input type="hidden" name="openingBalance" value={openingDigits || "0"} />

        <div className="acc-form-actions">
          <SubmitButton
            className="uk-button uk-button-primary uk-button-md"
            pendingLabel="Đang tạo tài khoản…"
          >
            <Icon name="plus" />
            <span>Tạo tài khoản</span>
          </SubmitButton>
        </div>
      </form>
    </PaperCard>
  );
}

function WalletEditForm({
  account,
  onCancel,
}: {
  account: FinancialAccount;
  onCancel: () => void;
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
    setFlashMessage(`Đã lưu thay đổi cho ví "${name.trim()}".`);
  }

  return (
    <form action={updateAccount} onSubmit={handleSubmit} className="acc-edit-form" noValidate>
      <input name="id" type="hidden" value={account.id} />
      <input name="version" type="hidden" value={account.version} />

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

      <div className="acc-edit-row">
        <Field id={`${baseId}-kind`} label="Loại">
          <select
            name="kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as AccountKind)}
          >
            <option value="cash">Tiền mặt</option>
            <option value="bank">Ngân hàng</option>
            <option value="ewallet">Ví điện tử</option>
            <option value="other">Khác</option>
          </select>
        </Field>

        <Field id={`${baseId}-currency`} label="Tiền tệ" error={errors.currencyCode}>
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

      <div className="acc-edit-actions">
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Huỷ
        </Button>
        <SubmitButton
          className="uk-button uk-button-primary uk-button-sm"
          pendingLabel="Đang lưu…"
        >
          Lưu thay đổi
        </SubmitButton>
      </div>
    </form>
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
  const [editingId, setEditingId] = useState<string | null>(null);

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
      <SectionHeading
        title="Các ví của bạn"
        action={
          <Button href="#new-account" icon="plus" size="sm">
            Thêm ví
          </Button>
        }
      />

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
                <Button href="#new-account" icon="plus">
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
            const isEditing = editingId === account.id;
            return (
              <PaperCard
                className={`acc-wallet-card${account.archived ? " is-archived" : ""}`}
                key={account.id}
              >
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

                <div className="acc-wallet-footer">
                  <Link
                    href={`/transactions?wallet=${account.id}`}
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
                      variant="secondary"
                      size="sm"
                      onClick={() => setEditingId(isEditing ? null : account.id)}
                    >
                      {isEditing ? "Đóng" : "Chỉnh sửa"}
                    </Button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="acc-wallet-drawer">
                    <WalletEditForm
                      account={account}
                      onCancel={() => setEditingId(null)}
                    />
                    {!account.archived ? (
                      <form
                        action={archiveAccount}
                        className="acc-archive-form"
                        onSubmit={() =>
                          setFlashMessage(`Đã lưu trữ ví "${account.name}".`)
                        }
                      >
                        <input name="id" type="hidden" value={account.id} />
                        <input name="version" type="hidden" value={account.version} />
                        <SubmitButton
                          className="uk-button uk-button-ghost uk-button-sm acc-archive-btn"
                          pendingLabel="Đang lưu trữ…"
                        >
                          Lưu trữ tài khoản
                        </SubmitButton>
                      </form>
                    ) : null}
                  </div>
                ) : null}
              </PaperCard>
            );
          })}
        </div>
      )}
    </section>
  );
}
