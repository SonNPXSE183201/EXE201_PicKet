"use client";

import Image from "next/image";
import { useEffect, useId, useState, type FormEvent } from "react";
import type { Category } from "@picket/domain";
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
  ProgressBar,
  SectionHeading,
} from "@/core/ui/kit";
import { Icon } from "@/core/ui/workspace-icon";
import { archiveBudget, createBudget, updateBudget } from "../actions";
import {
  budgetCurrencySymbol,
  extractBudgetMoneyDigits,
  formatBudgetCurrency,
  formatBudgetMoneyInput,
  validateBudgetFormInput,
  type BudgetPocketItem,
} from "./budget-helpers";

const FLASH_KEY = "picket-flash:/budgets";

function setFlashMessage(message: string) {
  try {
    sessionStorage.setItem(FLASH_KEY, message);
  } catch {
    // Ignore storage restriction errors.
  }
}

export function BudgetsFlashNotice({ hasError }: { hasError: boolean }) {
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
    <div className="bdg-notice-wrap">
      <Notice tone="success" title="Thành công">
        {message}
      </Notice>
    </div>
  );
}

function BudgetEditForm({
  item,
  onCancel,
}: {
  item: BudgetPocketItem;
  onCancel: () => void;
}) {
  const baseId = useId();
  const [name, setName] = useState(item.budget.name);
  const [limitDigits, setLimitDigits] = useState(String(item.budget.defaultLimit));
  const [alertPercent, setAlertPercent] = useState(String(item.budget.alertPercent));
  const [active, setActive] = useState(item.budget.active);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const nextErrors = validateBudgetFormInput({
      name,
      limitDigits,
      alertPercent,
    });
    if (Object.keys(nextErrors).length > 0) {
      event.preventDefault();
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setFlashMessage(`Đã cập nhật túi "${name.trim()}".`);
  }

  return (
    <form action={updateBudget} onSubmit={handleSubmit} className="bdg-edit-form" noValidate>
      <input name="id" type="hidden" value={item.budget.id} />
      <input name="version" type="hidden" value={item.budget.version} />

      <Field id={`${baseId}-name`} label="Tên túi ngân sách" error={errors.name}>
        <input
          name="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
          }}
          maxLength={120}
          required
        />
      </Field>

      <div className="bdg-edit-row">
        <Field
          id={`${baseId}-limit`}
          label="Hạn mức mặc định"
          error={errors.defaultLimit}
        >
          <MoneyInput
            currency={budgetCurrencySymbol(item.budget.currencyCode)}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            value={formatBudgetMoneyInput(limitDigits)}
            onChange={(event) => {
              const digits = extractBudgetMoneyDigits(event.target.value);
              setLimitDigits(digits);
              if (errors.defaultLimit) {
                setErrors((prev) => ({ ...prev, defaultLimit: "" }));
              }
            }}
            required
          />
        </Field>
        <input type="hidden" name="defaultLimit" value={limitDigits} />

        <Field
          id={`${baseId}-alert`}
          label="Cảnh báo (%)"
          error={errors.alertPercent}
        >
          <input
            name="alertPercent"
            inputMode="numeric"
            value={alertPercent}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "").slice(0, 3);
              setAlertPercent(digits);
              if (errors.alertPercent) {
                setErrors((prev) => ({ ...prev, alertPercent: "" }));
              }
            }}
            required
          />
        </Field>
      </div>

      <label className="uk-switch bdg-switch-row" htmlFor={`${baseId}-active`}>
        <input
          id={`${baseId}-active`}
          name="active"
          type="checkbox"
          role="switch"
          checked={active}
          onChange={(event) => setActive(event.target.checked)}
        />
        <span aria-hidden="true" />
        <span>Đang hoạt động</span>
      </label>

      <div className="bdg-edit-actions">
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

export function BudgetsGridSection({
  items,
  monthLabel,
}: {
  items: readonly BudgetPocketItem[];
  monthLabel: string;
}) {
  const [filter, setFilter] = useState<"all" | "active" | "warning" | "inactive">("all");
  const [editingId, setEditingId] = useState<string | null>(null);

  const activeCount = items.filter((i) => i.budget.active).length;
  const alertCount = items.filter(
    (i) => i.status === "warning" || i.status === "over",
  ).length;
  const inactiveCount = items.filter((i) => !i.budget.active).length;

  const visibleItems = items.filter((item) => {
    if (filter === "active") return item.budget.active;
    if (filter === "warning") return item.status === "warning" || item.status === "over";
    if (filter === "inactive") return !item.budget.active;
    return true;
  });

  return (
    <section className="bdg-list-section" aria-label="Danh sách túi ngân sách">
      <SectionHeading
        title="Túi đang hoạt động"
        action={
          <Button href="#new-budget" icon="plus" size="sm">
            Tạo túi ngân sách
          </Button>
        }
      />

      {items.length > 0 ? (
        <FilterBar
          filters={
            <>
              <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
                Tất cả ({items.length})
              </FilterChip>
              <FilterChip active={filter === "active"} onClick={() => setFilter("active")}>
                Đang bật ({activeCount})
              </FilterChip>
              {alertCount > 0 ? (
                <FilterChip active={filter === "warning"} onClick={() => setFilter("warning")}>
                  Cần chú ý ({alertCount})
                </FilterChip>
              ) : null}
              {inactiveCount > 0 ? (
                <FilterChip active={filter === "inactive"} onClick={() => setFilter("inactive")}>
                  Đang tắt ({inactiveCount})
                </FilterChip>
              ) : null}
            </>
          }
        />
      ) : null}

      {visibleItems.length === 0 ? (
        <PaperCard>
          <EmptyState
            icon="wallet"
            title={
              items.length === 0
                ? "Chưa có túi ngân sách nào"
                : "Không có túi ngân sách trong bộ lọc này"
            }
            description={
              items.length === 0
                ? "Đặt hạn mức theo từng danh mục chi tiêu để PicKet nhắc bạn giữ nhịp cả tháng."
                : "Thử chọn bộ lọc khác hoặc tạo thêm túi ngân sách mới."
            }
            action={
              items.length === 0 ? (
                <Button href="#new-budget" icon="plus">
                  Tạo túi đầu tiên
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setFilter("all")}>
                  Xem tất cả túi
                </Button>
              )
            }
          />
        </PaperCard>
      ) : (
        <div className="bdg-grid">
          {visibleItems.map((item) => {
            const { budget, spent, limit, percent, status, tone, icon, categoryName } = item;
            const currencyCode = budget.currencyCode ?? "VND";
            const remaining = limit - spent;
            const isEditing = editingId === budget.id;
            const badgeProps =
              status === "over"
                ? { status: "danger" as const, label: "Vượt hạn mức" }
                : status === "warning"
                  ? { status: "warning" as const, label: `Đã dùng ${percent}%` }
                  : status === "inactive"
                    ? { status: "neutral" as const, label: "Đang tắt" }
                    : { status: "success" as const, label: `${percent}% đã dùng` };

            return (
              <PaperCard
                className={`bdg-pocket-card bdg-pocket-${tone}${status === "inactive" ? " is-inactive" : ""}${status === "over" ? " is-over" : ""}`}
                key={budget.id}
              >
                <div className="bdg-pocket-top">
                  <div className="bdg-pocket-id">
                    <IconTile icon={icon} tone={tone} />
                    <div className="bdg-pocket-titles">
                      <h3>{budget.name}</h3>
                      <p>{categoryName}</p>
                    </div>
                  </div>
                  <Badge status={badgeProps.status}>{badgeProps.label}</Badge>
                </div>

                <div className="bdg-pocket-amounts">
                  <strong className={status === "over" ? "is-over" : undefined}>
                    {formatBudgetCurrency(spent, currencyCode)}
                  </strong>
                  <span>/ {formatBudgetCurrency(limit, currencyCode)}</span>
                </div>

                <div className={`bdg-bar-wrap bdg-bar-${status === "over" ? "danger" : tone}`}>
                  <ProgressBar
                    value={Math.max(0, spent)}
                    max={Math.max(1, limit)}
                    label={`Mức sử dụng ${budget.name} trong ${monthLabel}`}
                    tone={tone}
                  />
                </div>

                <div className="bdg-pocket-meta">
                  <span>
                    {remaining >= 0
                      ? `Còn lại ${formatBudgetCurrency(remaining, currencyCode)}`
                      : `Vượt ${formatBudgetCurrency(Math.abs(remaining), currencyCode)}`}
                  </span>
                  <span>Cảnh báo {budget.alertPercent}%</span>
                </div>

                <div className="bdg-pocket-footer">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditingId(isEditing ? null : budget.id)}
                  >
                    {isEditing ? "Đóng chỉnh sửa" : "Chỉnh sửa"}
                  </Button>
                </div>

                {isEditing ? (
                  <div className="bdg-pocket-drawer">
                    <BudgetEditForm
                      item={item}
                      onCancel={() => setEditingId(null)}
                    />
                    <form
                      action={archiveBudget}
                      className="bdg-archive-form"
                      onSubmit={() =>
                        setFlashMessage(`Đã lưu trữ túi "${budget.name}".`)
                      }
                    >
                      <input name="id" type="hidden" value={budget.id} />
                      <input name="version" type="hidden" value={budget.version} />
                      <SubmitButton
                        className="uk-button uk-button-ghost uk-button-sm bdg-archive-btn"
                        pendingLabel="Đang lưu trữ…"
                      >
                        Lưu trữ ngân sách
                      </SubmitButton>
                    </form>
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

export function CreateBudgetSection({
  expenseCategories,
}: {
  expenseCategories: readonly Category[];
}) {
  const baseId = useId();
  const [categoryId, setCategoryId] = useState(expenseCategories[0]?.id ?? "");
  const [name, setName] = useState("");
  const [limitDigits, setLimitDigits] = useState("");
  const [alertPercent, setAlertPercent] = useState("80");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const selectedCategory = expenseCategories.find((c) => c.id === categoryId);
  const previewTitle = name.trim() || selectedCategory?.name || "Túi ngân sách mới";
  const previewAmount = limitDigits ? Number(limitDigits) : 0;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const nextErrors = validateBudgetFormInput({
      categoryId,
      requireCategory: true,
      name,
      limitDigits,
      alertPercent,
    });
    if (Object.keys(nextErrors).length > 0) {
      event.preventDefault();
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setFlashMessage(`Đã tạo túi ngân sách "${name.trim()}".`);
  }

  return (
    <section className="bdg-create-grid" aria-label="Tạo túi ngân sách mới">
      <PaperCard className="bdg-create-card">
        <div id="new-budget" className="bdg-anchor" />
        <div className="bdg-create-head">
          <p className="uk-eyebrow">Tuỳ chỉnh túi</p>
          <h2>Tạo túi mới</h2>
          <p>Thiết lập danh mục, hạn mức tháng và ngưỡng cảnh báo khi sắp chạm hạn mức.</p>
        </div>

        {expenseCategories.length === 0 ? (
          <EmptyState
            icon="grid"
            title="Chưa có danh mục chi tiêu"
            description="Hãy tạo ít nhất một danh mục chi tiêu trước khi lập túi ngân sách."
            action={
              <Button href="/categories" icon="plus" size="sm">
                Đi tới Danh mục
              </Button>
            }
          />
        ) : (
          <form action={createBudget} onSubmit={handleSubmit} className="bdg-form" noValidate>
            <div className="bdg-form-grid">
              <Field
                id={`${baseId}-category`}
                label="Danh mục chi tiêu"
                error={errors.categoryId}
              >
                <select
                  name="categoryId"
                  value={categoryId}
                  onChange={(event) => {
                    setCategoryId(event.target.value);
                    if (errors.categoryId) {
                      setErrors((prev) => ({ ...prev, categoryId: "" }));
                    }
                  }}
                  required
                >
                  {expenseCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field id={`${baseId}-name`} label="Tên túi" error={errors.name}>
                <input
                  name="name"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
                  }}
                  placeholder="Ví dụ: Ăn uống"
                  maxLength={120}
                  required
                />
              </Field>

              <Field
                id={`${baseId}-limit`}
                label="Hạn mức tháng"
                helper="Chỉ nhập chữ số không âm, tự động thêm dấu chấm hàng nghìn."
                error={errors.defaultLimit}
              >
                <MoneyInput
                  currency="đ"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="2.000.000"
                  value={formatBudgetMoneyInput(limitDigits)}
                  onChange={(event) => {
                    const digits = extractBudgetMoneyDigits(event.target.value);
                    setLimitDigits(digits);
                    if (errors.defaultLimit) {
                      setErrors((prev) => ({ ...prev, defaultLimit: "" }));
                    }
                  }}
                  required
                />
              </Field>
              <input type="hidden" name="defaultLimit" value={limitDigits} />

              <Field
                id={`${baseId}-alert`}
                label="Ngưỡng cảnh báo (%)"
                helper="PicKet nhắc khi mức chi chạm tỷ lệ này (1–100%)."
                error={errors.alertPercent}
              >
                <input
                  name="alertPercent"
                  inputMode="numeric"
                  value={alertPercent}
                  onChange={(event) => {
                    const digits = event.target.value.replace(/\D/g, "").slice(0, 3);
                    setAlertPercent(digits);
                    if (errors.alertPercent) {
                      setErrors((prev) => ({ ...prev, alertPercent: "" }));
                    }
                  }}
                  required
                />
              </Field>
            </div>

            <Notice tone="success">
              Bạn có thể điều chỉnh hạn mức hoặc bật/tắt túi bất cứ lúc nào trong tháng.
            </Notice>

            <div className="bdg-form-actions">
              <SubmitButton
                className="uk-button uk-button-primary uk-button-md"
                disabled={expenseCategories.length === 0}
                pendingLabel="Đang lưu túi…"
              >
                <Icon name="check" />
                <span>Tạo ngân sách</span>
              </SubmitButton>
            </div>
          </form>
        )}
      </PaperCard>

      <PaperCard className="bdg-preview-card" ariaLabel="Xem trước túi ngân sách">
        <h3>Xem trước</h3>
        <div className="bdg-preview-pocket">
          <div className="bdg-preview-copy">
            <strong>{previewTitle}</strong>
            <span>Còn lại</span>
            <p className="bdg-preview-amount">
              {formatBudgetCurrency(previewAmount, "VND")}
            </p>
          </div>
          <Image
            src="/paper/pocket-food-v2.png"
            alt=""
            width={76}
            height={76}
            className="bdg-preview-art"
          />
          <div className="bdg-preview-track" aria-hidden="true">
            <span />
          </div>
        </div>
        <p className="bdg-preview-hint">
          Cảnh báo sẽ xuất hiện khi chi tiêu đạt {alertPercent || "80"}% hạn mức.
        </p>
      </PaperCard>
    </section>
  );
}
