"use client";

import { useId, useState, type FormEvent } from "react";
import { formatVnd, type Budget, type BudgetMethod } from "@picket/domain";
import { SubmitButton } from "@/core/ui/submit-button";
import {
  Badge,
  Field,
  IconTile,
  MoneyInput,
  Notice,
  PaperCard,
} from "@/core/ui/kit";
import { Icon } from "@/core/ui/workspace-icon";
import { changeMethod, closeMonth, transferLimit } from "./planning-actions";
import {
  BUDGET_METHOD_META,
  extractPlanningDigits,
  formatPlanningMoneyInput,
  validateCloseMonthInput,
  validateTransferLimitInput,
} from "./planning-helpers";

export function PlanningMonthPicker({ month }: { month: string }) {
  return (
    <form className="pln-month-jump" action="/planning" method="get">
      <label className="sr-only" htmlFor="pln-month-input">
        Chọn tháng
      </label>
      <input
        id="pln-month-input"
        type="month"
        name="month"
        value={month}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
      />
    </form>
  );
}

export function PlanningMethodCard({
  month,
  currentMethod,
}: {
  month: string;
  currentMethod: BudgetMethod;
}) {
  const id = useId();
  const [method, setMethod] = useState<BudgetMethod>(currentMethod);
  const meta = BUDGET_METHOD_META[method] ?? BUDGET_METHOD_META.simple;

  return (
    <PaperCard className="pln-panel" ariaLabel="Phương pháp lập kế hoạch">
      <div className="pln-panel-head">
        <IconTile icon="sparkle" tone="lilac" />
        <div>
          <h2>Phương pháp</h2>
          <p>Chọn cách phân bổ ngân sách phù hợp với thói quen của bạn.</p>
        </div>
      </div>

      <form action={changeMethod} className="pln-form">
        <input type="hidden" name="month" value={month} />
        <Field
          id={`${id}-method`}
          label="Cách lập kế hoạch"
          helper={meta.description}
        >
          <select
            name="method"
            value={method}
            onChange={(event) => setMethod(event.target.value as BudgetMethod)}
          >
            <option value="simple">Đơn giản</option>
            <option value="envelope">Phong bì</option>
            <option value="zero_based">Zero-based</option>
            <option value="fifty_thirty_twenty">50 / 30 / 20</option>
            <option value="event">Theo sự kiện</option>
          </select>
        </Field>
        <div className="pln-form-actions">
          <SubmitButton
            className="uk-button uk-button-primary uk-button-md"
            pendingLabel="Đang lưu phương pháp…"
          >
            <Icon name="check" />
            <span>Lưu phương pháp</span>
          </SubmitButton>
        </div>
      </form>
    </PaperCard>
  );
}

export function PlanningTransferCard({
  month,
  options,
  periodLimits,
  closed,
}: {
  month: string;
  options: readonly Budget[];
  periodLimits: Record<string, number>;
  closed: boolean;
}) {
  const id = useId();
  const [source, setSource] = useState(options[0]?.id ?? "");
  const [destination, setDestination] = useState(
    options[1]?.id ?? options[0]?.id ?? "",
  );
  const [amountDigits, setAmountDigits] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const sourceLimit = periodLimits[source] ?? 0;
  const disabled = options.length < 2 || closed;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const nextErrors = validateTransferLimitInput({
      source,
      destination,
      amountDigits,
    });
    if (Object.keys(nextErrors).length > 0) {
      event.preventDefault();
      setErrors(nextErrors);
      return;
    }
    setErrors({});
  }

  return (
    <PaperCard className="pln-panel" ariaLabel="Điều chuyển ngân sách">
      <div className="pln-panel-head">
        <IconTile icon="transfer" tone="blue" />
        <div>
          <h2>Điều chuyển ngân sách</h2>
          <p>Chuyển bớt hạn mức giữa hai túi ngân sách trong cùng tháng.</p>
        </div>
      </div>

      {closed ? (
        <Notice tone="neutral">
          Tháng này đã chốt sổ nên không thể điều chuyển hạn mức.
        </Notice>
      ) : options.length < 2 ? (
        <Notice tone="neutral">
          Cần ít nhất 2 túi ngân sách đang bật để điều chuyển hạn mức.
        </Notice>
      ) : null}

      <form
        action={transferLimit}
        onSubmit={handleSubmit}
        className="pln-form"
        noValidate
      >
        <input type="hidden" name="month" value={month} />

        <div className="pln-two-col">
          <Field
            id={`${id}-source`}
            label="Từ túi ngân sách"
            helper={
              source && sourceLimit > 0
                ? `Hạn mức hiện tại: ${formatVnd(sourceLimit)}`
                : undefined
            }
            error={errors.source}
          >
            <select
              name="source"
              value={source}
              disabled={disabled}
              onChange={(event) => {
                setSource(event.target.value);
                if (errors.source || errors.destination) {
                  setErrors((prev) => ({ ...prev, source: "", destination: "" }));
                }
              }}
              required
            >
              {options.map((budget) => (
                <option key={budget.id} value={budget.id}>
                  {budget.name}
                </option>
              ))}
            </select>
          </Field>

          <Field
            id={`${id}-destination`}
            label="Sang túi ngân sách"
            error={errors.destination}
          >
            <select
              name="destination"
              value={destination}
              disabled={disabled}
              onChange={(event) => {
                setDestination(event.target.value);
                if (errors.destination) {
                  setErrors((prev) => ({ ...prev, destination: "" }));
                }
              }}
              required
            >
              {options.map((budget) => (
                <option key={budget.id} value={budget.id}>
                  {budget.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field
          id={`${id}-amount`}
          label="Số tiền điều chuyển"
          helper="Chỉ nhập số nguyên dương, tự động thêm dấu chấm hàng nghìn."
          error={errors.amount}
        >
          <MoneyInput
            currency="đ"
            inputMode="numeric"
            autoComplete="off"
            placeholder="500.000"
            disabled={disabled}
            value={formatPlanningMoneyInput(amountDigits)}
            onChange={(event) => {
              const digits = extractPlanningDigits(event.target.value);
              setAmountDigits(digits);
              if (errors.amount) setErrors((prev) => ({ ...prev, amount: "" }));
            }}
            required
          />
        </Field>
        <input type="hidden" name="amount" value={amountDigits} />

        <div className="pln-form-actions">
          <SubmitButton
            disabled={disabled}
            className="uk-button uk-button-primary uk-button-md"
            pendingLabel="Đang điều chuyển…"
          >
            <Icon name="transfer" />
            <span>Điều chuyển</span>
          </SubmitButton>
        </div>
      </form>
    </PaperCard>
  );
}

export function PlanningCloseMonthCard({
  month,
  closeInfo,
}: {
  month: string;
  closeInfo: {
    income: number;
    expense: number;
    rollover: boolean;
    note: string;
  } | null;
}) {
  const id = useId();
  const [rollover, setRollover] = useState(false);
  const [note, setNote] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const nextErrors = validateCloseMonthInput({ note, confirmation });
    if (Object.keys(nextErrors).length > 0) {
      event.preventDefault();
      setErrors(nextErrors);
      return;
    }
    setErrors({});
  }

  return (
    <PaperCard className="pln-panel pln-close-panel" ariaLabel="Chốt tháng">
      <div className="pln-panel-head">
        <IconTile icon="lock" tone={closeInfo ? "mint" : "peach"} />
        <div className="pln-panel-head-row">
          <div>
            <h2>Chốt tháng {month}</h2>
            <p>Khóa sửa giao dịch trong tháng và tổng kết thu chi.</p>
          </div>
          <Badge status={closeInfo ? "success" : "warning"}>
            {closeInfo ? "Đã chốt" : "Đang mở"}
          </Badge>
        </div>
      </div>

      {closeInfo ? (
        <div className="pln-closed-summary" role="status">
          <Notice tone="success" title="Tháng này đã chốt">
            Thu nhập {formatVnd(closeInfo.income)}, chi tiêu{" "}
            {formatVnd(closeInfo.expense)}.
          </Notice>
          <div className="pln-closed-grid">
            <div className="pln-closed-stat">
              <span>Tổng thu nhập</span>
              <strong className="pln-income">{formatVnd(closeInfo.income)}</strong>
            </div>
            <div className="pln-closed-stat">
              <span>Tổng chi tiêu</span>
              <strong className="pln-expense">{formatVnd(closeInfo.expense)}</strong>
            </div>
            <div className="pln-closed-stat">
              <span>Chuyển phần dư</span>
              <strong>{closeInfo.rollover ? "Có chuyển sang tháng sau" : "Không"}</strong>
            </div>
          </div>
          {closeInfo.note ? (
            <p className="pln-closed-note">Ghi chú: {closeInfo.note}</p>
          ) : null}
        </div>
      ) : (
        <form
          action={closeMonth}
          onSubmit={handleSubmit}
          className="pln-form"
          noValidate
        >
          <input type="hidden" name="month" value={month} />

          <label className="uk-switch" htmlFor={`${id}-rollover`}>
            <input
              id={`${id}-rollover`}
              type="checkbox"
              role="switch"
              name="rollover"
              checked={rollover}
              onChange={(event) => setRollover(event.target.checked)}
            />
            <span aria-hidden="true" />
            <span>Chuyển phần dư sang tháng sau</span>
          </label>

          <Field
            id={`${id}-note`}
            label="Ghi chú chốt tháng (tuỳ chọn)"
            error={errors.note}
          >
            <textarea
              name="note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                if (errors.note) setErrors((prev) => ({ ...prev, note: "" }));
              }}
              placeholder="Ghi lại tổng kết hoặc lưu ý cho tháng này"
              maxLength={1000}
              rows={2}
            />
          </Field>

          <Notice tone="warning" title="Lưu ý">
            Giao dịch trong tháng đã chốt sẽ bị khóa sửa. Nhập CLOSE để xác nhận.
          </Notice>

          <Field
            id={`${id}-confirm`}
            label="Nhập CLOSE để xác nhận"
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
              placeholder="CLOSE"
              required
              pattern="CLOSE"
              autoComplete="off"
            />
          </Field>

          <div className="pln-form-actions">
            <SubmitButton
              className="uk-button uk-button-primary uk-button-md"
              pendingLabel="Đang chốt tháng…"
            >
              <Icon name="lock" />
              <span>Chốt tháng {month}</span>
            </SubmitButton>
          </div>
        </form>
      )}
    </PaperCard>
  );
}
