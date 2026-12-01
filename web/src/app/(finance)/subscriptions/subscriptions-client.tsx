"use client";

import Link from "next/link";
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

const CADENCE_OPTIONS: readonly SubscriptionCadence[] = [
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
  "custom",
];

export function setSubscriptionsFlashMessage(message: string) {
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

export function SubscriptionForm({
  mode,
  defaults,
  accounts,
  categories,
  todayYmd,
  cancelHref = "/subscriptions",
}: {
  mode: "create" | "edit";
  defaults?: FinanceSubscription;
  accounts: readonly FinancialAccount[];
  categories: readonly Category[];
  todayYmd: string;
  cancelHref?: string;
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

  function handleCadenceChange(next: SubscriptionCadence) {
    setCadence(next);
    if (next === "monthly") setCycleMonths("1");
    else if (next === "quarterly") setCycleMonths("3");
    else if (next === "yearly") setCycleMonths("12");
    else if (next === "weekly") setCycleMonths("1");
  }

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
    setSubscriptionsFlashMessage(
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

        <div className="uk-field sub-field-span">
          <label id={`${baseId}-cadence-label`}>Chu kỳ thanh toán</label>
          <div
            className="sub-cadence-chips"
            role="radiogroup"
            aria-labelledby={`${baseId}-cadence-label`}
          >
            {CADENCE_OPTIONS.map((option) => {
              const selected = cadence === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`uk-chip${selected ? " is-active" : ""}`}
                  onClick={() => handleCadenceChange(option)}
                >
                  {CADENCE_LABELS[option]}
                </button>
              );
            })}
          </div>
          <input type="hidden" name="cadence" value={cadence} />
        </div>

        <Field
          id={`${baseId}-cycle`}
          label="Số tháng/chu kỳ"
          helper="Dùng cho chu kỳ tùy chỉnh hoặc định kỳ theo tháng."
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
          rows={3}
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
        <Button href={cancelHref} variant="secondary">
          Huỷ
        </Button>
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

export function SubscriptionStatusActions({
  subscription,
}: {
  subscription: FinanceSubscription;
}) {
  const [confirmingArchive, setConfirmingArchive] = useState(false);

  return (
    <div className="sub-status-actions">
      <form
        action={updateSubscription}
        onSubmit={() =>
          setSubscriptionsFlashMessage(
            subscription.active
              ? `Đã tạm dừng lịch "${subscription.title}".`
              : `Đã bật lại lịch "${subscription.title}".`,
          )
        }
      >
        <input name="id" type="hidden" value={subscription.id} />
        <input name="version" type="hidden" value={subscription.version} />
        <input name="title" type="hidden" value={subscription.title} />
        <input name="amount" type="hidden" value={String(subscription.amount)} />
        <input name="cadence" type="hidden" value={subscription.cadence} />
        <input
          name="cycleMonths"
          type="hidden"
          value={String(subscription.cycleMonths)}
        />
        <input
          name="nextDueAt"
          type="hidden"
          value={dateValue(subscription.nextDueAt)}
        />
        <input
          name="alertDays"
          type="hidden"
          value={String(subscription.alertDays)}
        />
        <input name="walletId" type="hidden" value={subscription.walletId ?? ""} />
        <input
          name="categoryId"
          type="hidden"
          value={subscription.categoryId ?? ""}
        />
        <input name="note" type="hidden" value={subscription.note} />
        {!subscription.active ? (
          <input name="active" type="hidden" value="on" />
        ) : null}
        <SubmitButton
          className={`uk-button ${subscription.active ? "uk-button-secondary" : "uk-button-primary"} uk-button-sm`}
          pendingLabel="Đang cập nhật…"
        >
          {subscription.active ? "Tạm dừng nhắc lịch" : "Kích hoạt lại"}
        </SubmitButton>
      </form>

      {!confirmingArchive ? (
        <Button
          variant="danger"
          size="sm"
          onClick={() => setConfirmingArchive(true)}
        >
          Lưu trữ lịch này
        </Button>
      ) : (
        <div className="sub-archive-confirm" role="region" aria-label="Xác nhận lưu trữ khoản định kỳ">
          <Notice tone="warning" title={`Lưu trữ "${subscription.title}"?`}>
            Khoản định kỳ này sẽ ngừng nhắc lịch và ẩn khỏi danh sách đang theo dõi.
          </Notice>
          <div className="sub-archive-confirm-actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmingArchive(false)}
            >
              Huỷ
            </Button>
            <form
              action={archiveSubscription}
              onSubmit={() =>
                setSubscriptionsFlashMessage(
                  `Đã lưu trữ lịch "${subscription.title}".`,
                )
              }
            >
              <input name="id" type="hidden" value={subscription.id} />
              <input name="version" type="hidden" value={subscription.version} />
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
          <Link href={`/subscriptions/${row.id}`} className="sub-row-link">
            <TableIdentity
              title={row.title}
              secondary={parts.join(" · ")}
              icon={pickSubscriptionIcon(row.title)}
              tone={SUBSCRIPTION_TONES[Math.max(0, index) % SUBSCRIPTION_TONES.length]}
            />
          </Link>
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
        <Button href={`/subscriptions/${row.id}`} variant="secondary" size="sm">
          Chi tiết
        </Button>
      ),
    },
  ];

  return (
    <section className="sub-schedule-section" aria-label="Lịch thanh toán định kỳ">
      <SectionHeading title="Lịch thanh toán" />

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
                  <Button href="/subscriptions/new" icon="plus">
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
    </section>
  );
}
