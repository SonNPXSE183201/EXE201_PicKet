import Link from "next/link";
import {
  cloneElement,
  type InputHTMLAttributes,
  type MouseEventHandler,
  type ReactElement,
  type ReactNode,
} from "react";
import { Icon } from "@/core/ui/workspace-icon";

export type KitTone = "peach" | "mint" | "blue" | "lilac";
export type NoticeTone = "success" | "warning" | "danger" | "neutral";

const cx = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(" ");

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cx("uk-page-header", className)}>
      <div className="uk-page-copy">
        {eyebrow ? <p className="uk-eyebrow">{eyebrow}</p> : null}
        <h1 className="uk-page-title">{title}</h1>
        {subtitle ? <p className="uk-page-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="uk-page-actions">{actions}</div> : null}
    </header>
  );
}

export function PaperCard({
  children,
  className,
  serrated = false,
  ariaLabel,
  labelledBy,
}: {
  children: ReactNode;
  className?: string;
  serrated?: boolean;
  ariaLabel?: string;
  labelledBy?: string;
}) {
  return (
    <section
      className={cx("uk-card", serrated && "uk-card-serrated", className)}
      aria-label={ariaLabel}
      aria-labelledby={labelledBy}
    >
      {children}
    </section>
  );
}

export function SectionHeading({
  title,
  href,
  actionLabel = "Xem tất cả",
  action,
}: {
  title: string;
  href?: string;
  actionLabel?: string;
  action?: ReactNode;
}) {
  return (
    <div className="uk-section-heading">
      <h2>{title}</h2>
      {action ??
        (href ? (
          <Link className="uk-section-link" href={href}>
            {actionLabel} <span aria-hidden="true">→</span>
          </Link>
        ) : null)}
    </div>
  );
}

export function Button({
  href,
  variant = "primary",
  size = "md",
  icon,
  className,
  children,
  type = "button",
  disabled = false,
  onClick,
  title,
  ariaLabel,
  form,
}: {
  href?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "md" | "sm";
  icon?: string;
  className?: string;
  children: ReactNode;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  title?: string;
  ariaLabel?: string;
  form?: string;
}) {
  const classes = cx(
    "uk-button",
    `uk-button-${variant}`,
    `uk-button-${size}`,
    className,
  );
  const content = (
    <>
      {icon ? <Icon name={icon} /> : null}
      <span>{children}</span>
    </>
  );

  if (href) {
    return (
      <Link className={classes} href={href} title={title} aria-label={ariaLabel}>
        {content}
      </Link>
    );
  }

  return (
    <button
      className={classes}
      type={type}
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      form={form}
    >
      {content}
    </button>
  );
}

export function IconTile({
  icon,
  tone = "peach",
  className,
}: {
  icon: string;
  tone?: KitTone;
  className?: string;
}) {
  return (
    <span className={cx("uk-icon-tile", `uk-tone-${tone}`, className)}>
      <Icon name={icon} />
    </span>
  );
}

export function Badge({
  children,
  status = "neutral",
}: {
  children: ReactNode;
  status?: NoticeTone;
}) {
  return <span className={`uk-badge uk-badge-${status}`}>{children}</span>;
}

export function ProgressBar({
  value,
  max,
  label,
  tone = "peach",
}: {
  value: number;
  max: number;
  label: string;
  tone?: KitTone;
}) {
  const safeMax = Math.max(1, max);
  const current = Math.min(safeMax, Math.max(0, value));
  const percent = Math.round((current / safeMax) * 100);
  return (
    <div
      className={`uk-progress uk-tone-${tone}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={current}
      aria-valuetext={`${percent}%`}
    >
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

export function Skeleton({
  width,
  height,
  shape = "line",
  className,
}: {
  width?: string;
  height?: string;
  shape?: "line" | "block" | "circle";
  className?: string;
}) {
  return (
    <span
      className={cx("uk-skeleton", `uk-skeleton-${shape}`, className)}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

export function EmptyState({
  icon = "receipt",
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="uk-state uk-empty-state">
      <IconTile icon={icon} tone="lilac" />
      <h3>{title}</h3>
      <p>{description}</p>
      {action ? <div className="uk-state-action">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "Không thể tải dữ liệu",
  description,
  action,
}: {
  title?: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="uk-state uk-error-state" role="alert">
      <IconTile icon="alert" tone="peach" />
      <h1>{title}</h1>
      <p>{description}</p>
      {action ? <div className="uk-state-action">{action}</div> : null}
    </div>
  );
}

export function Notice({
  title,
  children,
  tone = "success",
}: {
  title?: string;
  children: ReactNode;
  tone?: NoticeTone;
}) {
  return (
    <div className={`uk-notice uk-notice-${tone}`} role={tone === "danger" ? "alert" : "status"}>
      {title ? <strong>{title}</strong> : null}
      <span>{children}</span>
    </div>
  );
}

export function FilterBar({
  search,
  filters,
  range,
  actions,
}: {
  search?: ReactNode;
  filters?: ReactNode;
  range?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="uk-filter-bar">
      {search ? <div className="uk-filter-search">{search}</div> : null}
      {filters ? <div className="uk-filter-chips">{filters}</div> : null}
      {range ? <div className="uk-filter-range">{range}</div> : null}
      {actions ? <div className="uk-filter-actions">{actions}</div> : null}
    </div>
  );
}

export function FilterChip({
  children,
  active = false,
  icon,
  onClick,
  type = "button",
}: {
  children: ReactNode;
  active?: boolean;
  icon?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  type?: "button" | "submit";
}) {
  return (
    <button
      className={`uk-chip${active ? " is-active" : ""}`}
      type={type}
      aria-pressed={active}
      onClick={onClick}
    >
      {icon ? <Icon name={icon} /> : null}
      <span>{children}</span>
    </button>
  );
}

export function DateRangePill({
  children,
  icon = "calendar",
}: {
  children: ReactNode;
  icon?: string;
}) {
  return (
    <span className="uk-range-pill">
      <Icon name={icon} />
      <span>{children}</span>
    </span>
  );
}

export function Pagination({
  page,
  pageCount,
  hrefForPage,
}: {
  page: number;
  pageCount: number;
  hrefForPage: (page: number) => string;
}) {
  const lastPage = Math.max(1, pageCount);
  const currentPage = Math.min(lastPage, Math.max(1, page));
  const visiblePages = new Set(
    [1, lastPage, currentPage - 1, currentPage, currentPage + 1].filter(
      (value) => value >= 1 && value <= lastPage,
    ),
  );
  const pages = [...visiblePages].sort((left, right) => left - right);
  const pageEntries = pages.map((value, index) => ({
    value,
    gap: index > 0 && value - pages[index - 1] > 1,
  }));

  return (
    <nav className="uk-pagination" aria-label="Phân trang">
      {currentPage > 1 ? (
        <Link href={hrefForPage(currentPage - 1)} aria-label="Trang trước">
          <Icon name="arrowLeft" />
        </Link>
      ) : (
        <span className="is-disabled" aria-disabled="true" aria-label="Trang trước">
          <Icon name="arrowLeft" />
        </span>
      )}
      {pageEntries.map(({ value, gap }) => (
          <span className="uk-pagination-page" key={value}>
            {gap ? <span className="uk-pagination-gap" aria-hidden="true">…</span> : null}
            <Link
              href={hrefForPage(value)}
              aria-current={value === currentPage ? "page" : undefined}
              aria-label={`Trang ${value}`}
            >
              {value}
            </Link>
          </span>
      ))}
      {currentPage < lastPage ? (
        <Link href={hrefForPage(currentPage + 1)} aria-label="Trang sau">
          <Icon name="arrowRight" />
        </Link>
      ) : (
        <span className="is-disabled" aria-disabled="true" aria-label="Trang sau">
          <Icon name="arrowRight" />
        </span>
      )}
    </nav>
  );
}

type ControlAttributes = {
  id?: string;
  className?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
};

export function Field({
  id,
  label,
  icon,
  helper,
  error,
  children,
}: {
  id: string;
  label: string;
  icon?: string;
  helper?: string;
  error?: string;
  children: ReactElement<ControlAttributes>;
}) {
  const helperId = helper ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [children.props["aria-describedby"], helperId, errorId]
    .filter(Boolean)
    .join(" ");
  const control = cloneElement(children, {
    id,
    className: cx("uk-input", children.props.className),
    "aria-describedby": describedBy || undefined,
    "aria-invalid": error ? true : children.props["aria-invalid"],
  });

  return (
    <div className="uk-field">
      <label htmlFor={id}>{label}</label>
      <div className={cx("uk-field-control", icon && "has-icon")}>
        {icon ? (
          <span className="uk-field-icon" aria-hidden="true">
            <Icon name={icon} />
          </span>
        ) : null}
        {control}
      </div>
      {helper ? (
        <small className="uk-field-helper" id={helperId}>
          {helper}
        </small>
      ) : null}
      {error ? (
        <small className="uk-field-error" id={errorId}>
          {error}
        </small>
      ) : null}
    </div>
  );
}

export function MoneyInput({
  currency = "đ",
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { currency?: string }) {
  return (
    <span className="uk-money-input">
      <input
        {...props}
        className={cx("uk-input", className)}
        inputMode={props.inputMode ?? "decimal"}
      />
      <span aria-hidden="true">{currency}</span>
    </span>
  );
}

export function SegmentedControl({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="uk-segmented" role="group" aria-label={label}>
      {children}
    </div>
  );
}

export function Switch({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked?: boolean;
  onChange?: InputHTMLAttributes<HTMLInputElement>["onChange"];
}) {
  return (
    <label className="uk-switch" htmlFor={id}>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={onChange}
      />
      <span aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

export function Checkbox({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked?: boolean;
  onChange?: InputHTMLAttributes<HTMLInputElement>["onChange"];
}) {
  return (
    <label className="uk-checkbox" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={onChange} />
      <span>{label}</span>
    </label>
  );
}
