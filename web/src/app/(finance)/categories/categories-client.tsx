"use client";

import Image from "next/image";
import Link from "next/link";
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
  Notice,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { Icon } from "@/core/ui/workspace-icon";
import { archiveCategory } from "../actions";
import {
  createCategoryWithIcon,
  updateCategoryWithIcon,
} from "./category-actions";
import {
  CATEGORY_COLOR_PRESETS,
  CATEGORY_ICON_OPTIONS,
  CATEGORY_KIND_LABELS,
  getCategoryPaperArt,
  normalizeCategoryIconId,
  normalizeHexColor,
  pickCategoryFallbackIcon,
  validateCategoryFormInput,
} from "./category-helpers";

const FLASH_KEY = "picket-flash:/categories";

const CATEGORY_KIND_OPTIONS: readonly Category["kind"][] = [
  "expense",
  "income",
  "both",
];

export function setCategoriesFlashMessage(message: string) {
  try {
    sessionStorage.setItem(FLASH_KEY, message);
  } catch {
    // Ignore storage restriction errors.
  }
}

export function CategoriesFlashNotice({ hasError }: { hasError: boolean }) {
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
    <div className="cat-notice-wrap">
      <Notice tone="success" title="Thành công">
        {message}
      </Notice>
    </div>
  );
}

function ColorSwatchPicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <div className="cat-color-controls">
      <div className="cat-swatches" role="group" aria-label="Chọn màu nhanh">
        {CATEGORY_COLOR_PRESETS.map((preset) => {
          const active = value.toUpperCase() === preset.hex;
          return (
            <button
              key={preset.hex}
              type="button"
              className={`cat-swatch${active ? " is-active" : ""}`}
              style={{ backgroundColor: preset.hex }}
              title={preset.label}
              aria-label={`Màu ${preset.label}`}
              aria-pressed={active}
              onClick={() => onChange(preset.hex)}
            />
          );
        })}
      </div>
      <label className="cat-color-native" htmlFor={id}>
        <input
          id={id}
          name="color"
          type="color"
          value={normalizeHexColor(value)}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
        />
        <span>{normalizeHexColor(value)}</span>
      </label>
    </div>
  );
}

export function CategoryTileVisual({
  name,
  kind,
  color,
  icon,
  size = "md",
}: {
  name: string;
  kind: Category["kind"];
  color: string | null | undefined;
  icon?: string | null;
  size?: "md" | "lg";
}) {
  const art = getCategoryPaperArt(name, icon);
  const safeColor = normalizeHexColor(color);
  const imgSize = size === "lg" ? 40 : 30;
  return (
    <span
      className={`cat-tile-icon${size === "lg" ? " is-lg" : ""}`}
      style={{
        backgroundColor: `color-mix(in srgb, ${safeColor} 22%, var(--surface))`,
        borderColor: `color-mix(in srgb, ${safeColor} 42%, var(--line))`,
        color: safeColor,
      }}
    >
      {art ? (
        <Image
          src={art}
          alt=""
          width={imgSize}
          height={imgSize}
          className="cat-tile-art"
        />
      ) : (
        <Icon name={pickCategoryFallbackIcon(kind, name)} />
      )}
    </span>
  );
}

export function CategoryForm({
  mode,
  category,
}: {
  mode: "create" | "edit";
  category?: Category;
}) {
  const baseId = useId();
  const [name, setName] = useState(category?.name ?? "");
  const [kind, setKind] = useState<Category["kind"]>(category?.kind ?? "expense");
  const [color, setColor] = useState(normalizeHexColor(category?.color));
  const [iconId, setIconId] = useState(
    normalizeCategoryIconId(category?.icon),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const nextErrors = validateCategoryFormInput({ name, color });
    if (Object.keys(nextErrors).length > 0) {
      event.preventDefault();
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setCategoriesFlashMessage(
      mode === "create"
        ? `Đã tạo danh mục "${name.trim()}".`
        : `Đã cập nhật danh mục "${name.trim()}".`,
    );
  }

  return (
    <PaperCard
      className="cat-create-card"
      ariaLabel={mode === "create" ? "Tạo danh mục mới" : `Chỉnh sửa ${category?.name ?? "danh mục"}`}
    >
      <div className="cat-create-header">
        <div>
          <h2>{mode === "create" ? "Thông tin danh mục" : "Chỉnh sửa danh mục"}</h2>
          <p>
            Chọn tên, biểu tượng, loại áp dụng và màu nhận diện cho danh mục.
          </p>
        </div>
        <div className="cat-create-preview" aria-label="Xem trước danh mục">
          <CategoryTileVisual
            name={name || "Danh mục mới"}
            kind={kind}
            color={color}
            icon={iconId}
          />
          <div>
            <strong>{name.trim() || "Tên danh mục"}</strong>
            <span>{CATEGORY_KIND_LABELS[kind]}</span>
          </div>
        </div>
      </div>

      <form
        action={mode === "create" ? createCategoryWithIcon : updateCategoryWithIcon}
        onSubmit={handleSubmit}
        className="cat-create-form"
        noValidate
      >
        {mode === "edit" && category ? (
          <>
            <input name="id" type="hidden" value={category.id} />
            <input name="version" type="hidden" value={category.version} />
          </>
        ) : null}

        <div className="cat-create-fields">
          <Field
            id={`${baseId}-name`}
            label="Tên danh mục"
            error={errors.name}
          >
            <input
              name="name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
              }}
              placeholder="Ví dụ: Cà phê sáng, Thú cưng"
              maxLength={80}
              required
            />
          </Field>

          <div className="uk-field">
            <label id={`${baseId}-kind-label`}>Áp dụng cho</label>
            <div
              className="cat-kind-chips"
              role="radiogroup"
              aria-labelledby={`${baseId}-kind-label`}
            >
              {CATEGORY_KIND_OPTIONS.map((option) => {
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
                    {CATEGORY_KIND_LABELS[option]}
                  </button>
                );
              })}
            </div>
            <input type="hidden" name="kind" value={kind} />
          </div>
        </div>

        <div className="uk-field">
          <label id={`${baseId}-icon-label`}>Biểu tượng minh họa</label>
          <div
            className="cat-icon-grid"
            role="radiogroup"
            aria-labelledby={`${baseId}-icon-label`}
          >
            {CATEGORY_ICON_OPTIONS.map((option) => {
              const selected = iconId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`cat-icon-chip${selected ? " is-selected" : ""}`}
                  onClick={() => setIconId(option.id)}
                >
                  <span className="cat-icon-chip-art">
                    <Image
                      src={option.src}
                      alt=""
                      width={32}
                      height={32}
                      className="cat-tile-art"
                    />
                  </span>
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
          <input type="hidden" name="icon" value={iconId} />
        </div>

        <div className="uk-field">
          <label htmlFor={`${baseId}-color`}>Màu nhận diện</label>
          <ColorSwatchPicker
            id={`${baseId}-color`}
            value={color}
            onChange={setColor}
          />
          {errors.color ? (
            <small className="uk-field-error">{errors.color}</small>
          ) : null}
        </div>

        <div className="cat-create-actions">
          <Button href="/categories" variant="secondary">
            Huỷ
          </Button>
          <SubmitButton
            className="uk-button uk-button-primary uk-button-md"
            pendingLabel={mode === "create" ? "Đang tạo danh mục…" : "Đang lưu…"}
          >
            <Icon name={mode === "create" ? "plus" : "check"} />
            <span>{mode === "create" ? "Tạo danh mục" : "Lưu thay đổi"}</span>
          </SubmitButton>
        </div>
      </form>
    </PaperCard>
  );
}

export function CategoryArchiveControl({ category }: { category: Category }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="cat-archive-box">
      <p>
        Danh mục đang được giao dịch sử dụng sẽ được lưu trữ mềm; lịch sử giao dịch cũ vẫn giữ nguyên.
      </p>
      {!confirming ? (
        <div>
          <Button
            variant="danger"
            size="sm"
            onClick={() => setConfirming(true)}
          >
            Lưu trữ danh mục
          </Button>
        </div>
      ) : (
        <div className="cat-archive-confirm" role="region" aria-label="Xác nhận lưu trữ danh mục">
          <Notice tone="warning" title={`Lưu trữ danh mục "${category.name}"?`}>
            Danh mục này sẽ không còn xuất hiện trong danh sách chọn khi thêm giao dịch mới.
          </Notice>
          <div className="cat-archive-actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirming(false)}
            >
              Huỷ
            </Button>
            <form
              action={archiveCategory}
              onSubmit={() =>
                setCategoriesFlashMessage(`Đã lưu trữ danh mục "${category.name}".`)
              }
            >
              <input name="id" type="hidden" value={category.id} />
              <input name="version" type="hidden" value={category.version} />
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

export function CategoriesWorkspace({
  categories,
}: {
  categories: readonly Category[];
}) {
  const [tab, setTab] = useState<"expense" | "income" | "all">("expense");
  const [search, setSearch] = useState("");

  const visibleAll = categories.filter((c) => !c.deletedAt);
  const expenseCount = visibleAll.filter(
    (c) => c.kind === "expense" || c.kind === "both",
  ).length;
  const incomeCount = visibleAll.filter(
    (c) => c.kind === "income" || c.kind === "both",
  ).length;
  const customCount = visibleAll.filter((c) => c.custom).length;

  const filtered = visibleAll.filter((category) => {
    if (tab === "expense" && category.kind !== "expense" && category.kind !== "both") {
      return false;
    }
    if (tab === "income" && category.kind !== "income" && category.kind !== "both") {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return category.name.toLowerCase().includes(q);
  });

  return (
    <>
      <section className="cat-grid-section" aria-label="Danh sách danh mục">
        <SectionHeading
          title={
            tab === "expense"
              ? `Danh mục chi tiêu (${expenseCount})`
              : tab === "income"
                ? `Danh mục thu nhập (${incomeCount})`
                : `Tất cả danh mục (${visibleAll.length})`
          }
        />

        <FilterBar
          search={
            <Field id="category-search" label="Tìm danh mục" icon="search">
              <input
                type="search"
                placeholder="Tìm tên danh mục…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </Field>
          }
          filters={
            <>
              <FilterChip active={tab === "expense"} onClick={() => setTab("expense")}>
                Chi tiêu ({expenseCount})
              </FilterChip>
              <FilterChip active={tab === "income"} onClick={() => setTab("income")}>
                Thu nhập ({incomeCount})
              </FilterChip>
              <FilterChip active={tab === "all"} onClick={() => setTab("all")}>
                Tất cả ({visibleAll.length})
              </FilterChip>
            </>
          }
        />

        {filtered.length === 0 ? (
          <PaperCard>
            <EmptyState
              icon="grid"
              title={
                visibleAll.length === 0
                  ? "Chưa có danh mục nào"
                  : "Không tìm thấy danh mục phù hợp"
              }
              description={
                visibleAll.length === 0
                  ? "Tạo danh mục đầu tiên để phân loại các khoản thu chi rõ ràng hơn."
                  : "Thử đổi từ khóa tìm kiếm hoặc chuyển sang bộ lọc Tất cả."
              }
              action={
                visibleAll.length === 0 ? (
                  <Button href="/categories/new" icon="plus">
                    Tạo danh mục đầu tiên
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSearch("");
                      setTab("all");
                    }}
                  >
                    Xem tất cả danh mục
                  </Button>
                )
              }
            />
          </PaperCard>
        ) : (
          <div className="cat-tiles-grid">
            {filtered.map((category) => {
              const safeColor = normalizeHexColor(category.color);
              return (
                <PaperCard className="cat-tile" key={category.id}>
                  <Link href={`/categories/${category.id}`} className="cat-tile-link">
                    <div className="cat-tile-top">
                      <CategoryTileVisual
                        name={category.name}
                        kind={category.kind}
                        color={safeColor}
                        icon={category.icon}
                      />
                      <Badge status={category.custom ? "success" : "neutral"}>
                        {category.custom ? "Tùy chỉnh" : "Mặc định"}
                      </Badge>
                    </div>

                    <div className="cat-tile-copy">
                      <h3>{category.name}</h3>
                      <div className="cat-tile-meta">
                        <span
                          className="cat-color-dot"
                          style={{ backgroundColor: safeColor }}
                          aria-hidden="true"
                        />
                        <span>{CATEGORY_KIND_LABELS[category.kind]}</span>
                      </div>
                    </div>
                  </Link>
                </PaperCard>
              );
            })}
          </div>
        )}
      </section>

      <PaperCard className="cat-custom-cta" ariaLabel="Danh mục tùy chỉnh của bạn">
        <div className="cat-custom-cta-copy">
          <h2>Danh mục của bạn</h2>
          <p>
            Tạo danh mục riêng để phản ánh thói quen chi tiêu của bạn ({customCount} danh mục tùy chỉnh).
          </p>
        </div>
        <Button href="/categories/new" variant="secondary" icon="plus">
          Thêm danh mục tuỳ chỉnh
        </Button>
      </PaperCard>
    </>
  );
}
