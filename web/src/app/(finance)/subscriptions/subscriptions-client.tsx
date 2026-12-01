"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import {
  formatVnd,
  type Category,
  type FinanceSubscription,
  type FinancialAccount,
  type SubscriptionCadence,
} from "@picket/domain";
import { SubmitButton } from "@/core/ui/submit-button";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  Field,
  FilterBar,
  FilterChip,
  IconTile,
  MoneyInput,
  Notice,
  PaperCard,
  SectionHeading,
  TableAmount,
  TableIdentity,
  type DataColumn,
} from "@/core/ui/kit";
import { Icon } from "@/core/ui/workspace-icon";
import {
  archiveSubscription,
  createSubscription,
  updateSubscription,
} from "../actions";
import {
  CADENCE_LABELS,
  dateValue,
  daysUntilDue,
  dueStatusInfo,
  extractSubscriptionDigits,
  formatSubscriptionMoneyInput,
  formatVietnamShortDate,
  pickSubscriptionIcon,
  SUBSCRIPTION_TONES,
  validateSubscriptionFormInput,
} from "./subscription-helpers";

const FLASH_KEY = "picket-flash:/subscriptions";

function setFlashMessage(message: string) {
  try {
    sessionStorage.setItem(FLASH_KEY, message);
  } catch {
    // Ignore storage restriction errors.
  }
}

export function SubscriptionsFlashNotice({ hasError }: { hasError: boolean }) {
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
    <div className="sub-notice-wrap">
      <Notice tone="success" title="Thành công">
        {message}
      </Notice>
    </div>
  );
}

function SubscriptionFieldsForm({
  mode,
  defaults,
  accounts,
  categories,
  todayYmd,
  onCancel,
}: {
  mode: "create" | "edit";
  defaults?: FinanceSubscription;
  accounts: readonly FinancialAccount[];
  categories: readonly Category[];
  todayYmd: string;
  onCancel?: () => void;
}) {
  const baseId = useId();
  const [title, setTitle] = useState(defaults?.title ?? "");
  const [amountDigits, setAmountDigits] = useState(
    defaults ? String(defaults.amount) : "",
  );
  const [cadence, setCadence] = useState<SubscriptionCadence>(
    defaults?.cadence ?? "monthly",
  );
  const [cycleMonths, setCycleMonths] = useState(
    String(defaults?.cycleMonths ?? 1),
  );
  const [nextDueAt, setNextDueAt] = useState(
    defaults ? dateValue(defaults.nextDueAt) : todayYmd,
  );
  const [alertDays, setAlertDays] = useState(String(defaults?.alertDays ?? 3));
  const [walletId, setWalletId] = useState(defaults?.walletId ?? "");
  const [categoryId, setCategoryId] = useState(defaults?.categoryId ?? "");
  const [note, setNote] = useState(defaults?.note ?? "");
  const [active, setActive] = useState(defaults?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const nextErrors = validateSubscriptionFormInput({
      title,
      amountDigits,
      cycleMonths,
      nextDueAt,
      alertDays,
      note,
    });
    if (Object.keys(nextErrors).length > 0) {
      event.preventDefault();
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setFlashMessage(
      mode === "create"
        ? `Đã tạo lịch định kỳ "${title.trim()}".`
        : `Đã cập nhật lịch định kỳ "${title.trim()}".`,
    );
  }

  return (
    <form
      action={mode === "create" ? createSubscription : updateSubscription}
      onSubmit={handleSubmit}
      className="sub-form"
      noValidate
    >
      {mode === "edit" && defaults ? (
        <>
          <input name="id" type="hidden" value={defaults.id} />
          <input name="version" type="hidden" value={defaults.version} />
        </>
      ) : null}

      <div className="sub-form-grid">
        <Field
          id={`${baseId}-title`}
          label="Tên khoản định kỳ"
          error={errors.title}
        >
          <input
            name="title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (errors.title) setErrors((prev) => ({ ...prev, title: "" }));
            }}
            placeholder="Ví dụ: Tiền thuê nhà, Internet FPT"
            maxLength={160}
            required
          />
        </Field>

        <Field
          id={`${baseId}-amount`}
          label="Số tiền"
          helper="Chỉ nhập số nguyên dương, tự động phân cách hàng nghìn."
          error={errors.amount}
        >
          <MoneyInput
            currency="đ"
            inputMode="numeric"
            autoComplete="off"
            placeholder="220.000"
            value={formatSubscriptionMoneyInput(amountDigits)}
            onChange={(event) => {
              const digits = extractSubscriptionDigits(event.target.value);
              setAmountDigits(digits);
              if (errors.amount) setErrors((prev) => ({ ...prev, amount: "" }));
            }}
            required
          />
        </Field>
        <input type="hidden" name="amount" value={amountDigits} />

        <Field id={`${baseId}-cadence`} label="Chu kỳ">
          <select
            name="cadence"
            value={cadence}
            onChange={(event) =>
              setCadence(event.target.value as SubscriptionCadence)
            }
          >
            <option value="weekly">Hàng tuần</option>
            <option value="monthly">Hàng tháng</option>
            <option value="quarterly">Hàng quý</option>
            <option value="yearly">Hàng năm</option>
            <option value="custom">Tùy chỉnh</option>
          </select>
        </Field>

        <Field
          id={`${baseId}-cycle`}
          label="Số tháng/chu kỳ"
          error={errors.cycleMonths}
        >
          <input
            name="cycleMonths"
            inputMode="numeric"
            value={cycleMonths}
            onChange={(event) => {
              setCycleMonths(event.target.value.replace(/\D/g, "").slice(0, 3));
              if (errors.cycleMonths) {
                setErrors((prev) => ({ ...prev, cycleMonths: "" }));
              }
            }}
            required
          />
        </Field>

        <Field
          id={`${baseId}-next`}
          label="Kỳ tiếp theo"
          error={errors.nextDueAt}
        >
          <input
            name="nextDueAt"
            type="date"
            value={nextDueAt}
            onChange={(event) => {
              setNextDueAt(event.target.value);
              if (errors.nextDueAt) {
                setErrors((prev) => ({ ...prev, nextDueAt: "" }));
              }
            }}
            required
          />
        </Field>

        <Field
          id={`${baseId}-alert`}
          label="Nhắc trước (ngày)"
          error={errors.alertDays}
        >
          <input
            name="alertDays"
            inputMode="numeric"
            value={alertDays}
            onChange={(event) => {
              setAlertDays(event.target.value.replace(/\D/g, "").slice(0, 3));
              if (errors.alertDays) {
                setErrors((prev) => ({ ...prev, alertDays: "" }));
              }
            }}
            required
          />
        </Field>

        <Field id={`${baseId}-wallet`} label="Ví thanh toán">
          <select
            name="walletId"
            value={walletId}
            onChange={(event) => setWalletId(event.target.value)}
          >
            <option value="">Không chọn</option>
            {accounts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>

        <Field id={`${baseId}-category`} label="Danh mục">
          <select
            name="categoryId"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">Không chọn</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field
        id={`${baseId}-note`}
        label="Ghi chú (tuỳ chọn)"
        error={errors.note}
      >
        <textarea
          name="note"
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            if (errors.note) setErrors((prev) => ({ ...prev, note: "" }));
          }}
          placeholder="Mã hợp đồng, thông tin tài khoản thanh toán..."
          maxLength={2000}
          rows={2}
        />
      </Field>

      {mode === "edit" ? (
        <label className="uk-switch" htmlFor={`${baseId}-active`}>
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
      ) : null}

      <div className="sub-form-actions">
        {onCancel ? (
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Huỷ
          </Button>
        ) : null}
        <SubmitButton
          className="uk-button uk-button-primary uk-button-md"
          pendingLabel={mode === "create" ? "Đang tạo lịch…" : "Đang lưu…"}
        >
          <Icon name={mode === "create" ? "plus" : "check"} />
          <span>{mode === "create" ? "Tạo lịch định kỳ" : "Lưu thay đổi"}</span>
        </SubmitButton>
      </div>
    </form>
  );
}

export function SubscriptionsManager({
  subscriptions,
  accounts,
  categories,
  todayYmd,
}: {
  subscriptions: readonly FinanceSubscription[];
  accounts: readonly FinancialAccount[];
  categories: readonly Category[];
  todayYmd: string;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "soon" | "paused">("all");
  const [editingId, setEditingId] = useState<string | null>(null);

  const visibleAll = subscriptions.filter((s) => !s.deletedAt);
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));

  const activeCount = visibleAll.filter((s) => s.active).length;
  const pausedCount = visibleAll.filter((s) => !s.active).length;
  const soonCount = visibleAll.filter(
    (s) => s.active && daysUntilDue(s.nextDueAt, todayYmd) <= 7,
  ).length;

  const filtered = visibleAll
    .filter((item) => {
      if (filter === "active" && !item.active) return false;
      if (filter === "paused" && item.active) return false;
      if (
        filter === "soon" &&
        (!item.active || daysUntilDue(item.nextDueAt, todayYmd) > 7)
      ) {
        return false;
      }
      const trimmed = query.trim().toLowerCase();
      if (!trimmed) return true;
      const cat = (item.categoryId ? categoryMap.get(item.categoryId) : "") ?? "";
      const wallet = (item.walletId ? accountMap.get(item.walletId) : "") ?? "";
      return (
        item.title.toLowerCase().includes(trimmed) ||
        cat.toLowerCase().includes(trimmed) ||
        wallet.toLowerCase().includes(trimmed)
      );
    })
    .sort((a, b) => a.nextDueAt.localeCompare(b.nextDueAt));

  const editingItem = visibleAll.find((item) => item.id === editingId) ?? null;

  const columns: DataColumn<FinanceSubscription>[] = [
    {
      key: "title",
      label: "Khoản định kỳ",
      render: (row) => {
        const index = visibleAll.findIndex((item) => item.id === row.id);
        const parts = [
          row.categoryId ? categoryMap.get(row.categoryId) : null,
          CADENCE_LABELS[row.cadence],
          row.walletId ? accountMap.get(row.walletId) : null,
        ].filter(Boolean);
        return (
          <TableIdentity
            title={row.title}
            secondary={parts.join(" · ")}
            icon={pickSubscriptionIcon(row.title)}
            tone={SUBSCRIPTION_TONES[Math.max(0, index) % SUBSCRIPTION_TONES.length]}
          />
        );
      },
    },
    {
      key: "due",
      label: "Kỳ tiếp theo",
      render: (row) => (
        <span className="sub-date-cell">{formatVietnamShortDate(row.nextDueAt)}</span>
      ),
    },
    {
      key: "amount",
      label: "Số tiền",
      align: "right",
      render: (row) => <TableAmount>{formatVnd(row.amount)}</TableAmount>,
    },
    {
      key: "status",
      label: "Trạng thái",
      render: (row) => {
        const info = dueStatusInfo(row, todayYmd);
        return <Badge status={info.status}>{info.label}</Badge>;
      },
    },
    {
      key: "actions",
      label: "Thao tác",
      align: "right",
      render: (row) => (
        <Button
          variant={editingId === row.id ? "primary" : "secondary"}
          size="sm"
          onClick={() => setEditingId(editingId === row.id ? null : row.id)}
        >
          {editingId === row.id ? "Đang sửa" : "Chỉnh sửa"}
        </Button>
      ),
    },
  ];

  return (
    <>
      <section className="sub-schedule-section" aria-label="Lịch thanh toán định kỳ">
        <SectionHeading
          title="Lịch thanh toán"
          action={
            <Button href="#new-subscription" icon="plus" size="sm">
              Thêm giao dịch định kỳ
            </Button>
          }
        />

        {visibleAll.length > 0 ? (
          <FilterBar
            search={
              <div className="uk-field-control has-icon">
                <span className="uk-field-icon" aria-hidden="true">
                  <Icon name="search" />
                </span>
                <input
                  className="uk-input"
                  type="search"
                  aria-label="Tìm khoản định kỳ"
                  placeholder="Tìm theo tên, danh mục hoặc ví…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
            }
            filters={
              <>
                <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
                  Tất cả ({visibleAll.length})
                </FilterChip>
                <FilterChip active={filter === "active"} onClick={() => setFilter("active")}>
                  Đang bật ({activeCount})
                </FilterChip>
                <FilterChip active={filter === "soon"} onClick={() => setFilter("soon")}>
                  Sắp đến hạn ({soonCount})
                </FilterChip>
                {pausedCount > 0 ? (
                  <FilterChip active={filter === "paused"} onClick={() => setFilter("paused")}>
                    Tạm dừng ({pausedCount})
                  </FilterChip>
                ) : null}
              </>
            }
          />
        ) : null}

        <PaperCard className="sub-table-card" serrated>
          <DataTable
            rows={filtered}
            columns={columns}
            rowKey={(row) => row.id}
            caption="Danh sách lịch thanh toán định kỳ"
            empty={
              <EmptyState
                icon="calendar"
                title={
                  visibleAll.length === 0
                    ? "Chưa có khoản định kỳ nào"
                    : "Không tìm thấy khoản định kỳ phù hợp"
                }
                description={
                  visibleAll.length === 0
                    ? "Thêm tiền nhà, internet, gói dịch vụ để PicKet nhắc lịch trước khi đến hạn."
                    : "Thử thay đổi từ khoá hoặc bộ lọc để xem các khoản khác."
                }
                action={
                  visibleAll.length === 0 ? (
                    <Button href="#new-subscription" icon="plus">
                      Thêm khoản đầu tiên
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setQuery("");
                        setFilter("all");
                      }}
                    >
                      Xoá bộ lọc
                    </Button>
                  )
                }
              />
            }
          />
        </PaperCard>

        {editingItem ? (
          <PaperCard
            className="sub-edit-card"
            ariaLabel={`Chỉnh sửa ${editingItem.title}`}
          >
            <div className="sub-card-head">
              <div className="sub-card-head-left">
                <IconTile icon="calendar" tone="lilac" />
                <div>
                  <h3>Chỉnh sửa: {editingItem.title}</h3>
                  <p>Cập nhật số tiền, chu kỳ hoặc tạm dừng nhắc nhở cho khoản này.</p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditingId(null)}
              >
                Đóng
              </Button>
            </div>

            <SubscriptionFieldsForm
              key={editingItem.id}
              mode="edit"
              defaults={editingItem}
              accounts={accounts}
              categories={categories}
              todayYmd={todayYmd}
              onCancel={() => setEditingId(null)}
            />

            <div className="sub-archive-bar">
              <form
                action={archiveSubscription}
                onSubmit={() =>
                  setFlashMessage(`Đã lưu trữ lịch "${editingItem.title}".`)
                }
              >
                <input name="id" type="hidden" value={editingItem.id} />
                <input name="version" type="hidden" value={editingItem.version} />
                <SubmitButton
                  className="uk-button uk-button-ghost uk-button-sm sub-archive-btn"
                  pendingLabel="Đang lưu trữ…"
                >
                  Lưu trữ lịch này
                </SubmitButton>
              </form>
            </div>
          </PaperCard>
        ) : null}
      </section>

      <PaperCard className="sub-create-card" ariaLabel="Thêm khoản định kỳ mới">
        <div id="new-subscription" className="sub-anchor" />
        <div className="sub-card-head">
          <div className="sub-card-head-left">
            <IconTile icon="plus" tone="peach" />
            <div>
              <h2>Thêm khoản định kỳ</h2>
              <p>Lên lịch cho các khoản thuê bao hoặc hoá đơn lặp lại trên web và mobile.</p>
            </div>
          </div>
        </div>

        <SubscriptionFieldsForm
          mode="create"
          accounts={accounts}
          categories={categories}
          todayYmd={todayYmd}
        />
      </PaperCard>
    </>
  );
}
