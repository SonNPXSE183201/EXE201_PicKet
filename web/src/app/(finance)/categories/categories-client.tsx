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
  Notice,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { Icon } from "@/core/ui/workspace-icon";
import { archiveCategory, createCategory, updateCategory } from "../actions";
import {
  CATEGORY_COLOR_PRESETS,
  CATEGORY_KIND_LABELS,
  getCategoryPaperArt,
  normalizeHexColor,
  pickCategoryFallbackIcon,
  validateCategoryFormInput,
} from "./category-helpers";

const FLASH_KEY = "picket-flash:/categories";

function setFlashMessage(message: string) {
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

function CategoryTileVisual({
  name,
  kind,
  color,
}: {
  name: string;
  kind: Category["kind"];
  color: string;
}) {
  const art = getCategoryPaperArt(name);
  const safeColor = normalizeHexColor(color);
  return (
    <span
      className="cat-tile-icon"
      style={{
        backgroundColor: `color-mix(in srgb, ${safeColor} 22%, var(--surface))`,
        borderColor: `color-mix(in srgb, ${safeColor} 42%, var(--line))`,
        color: safeColor,
      }}
    >
      {art ? (
        <Image src={art} alt="" width={30} height={30} className="cat-tile-art" />
      ) : (
        <Icon name={pickCategoryFallbackIcon(kind, name)} />
      )}
    </span>
  );
}

function CategoryEditForm({
  category,
  onCancel,
}: {
  category: Category;
  onCancel: () => void;
}) {
  const baseId = useId();
  const [name, setName] = useState(category.name);
  const [kind, setKind] = useState<Category["kind"]>(category.kind);
  const [color, setColor] = useState(normalizeHexColor(category.color));
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const nextErrors = validateCategoryFormInput({ name, color });
    if (Object.keys(nextErrors).length > 0) {
      event.preventDefault();
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setFlashMessage(`Đã cập nhật danh mục "${name.trim()}".`);
  }

  return (
    <form
      action={updateCategory}
      onSubmit={handleSubmit}
      className="cat-edit-form"
      noValidate
    >
      <input name="id" type="hidden" value={category.id} />
      <input name="version" type="hidden" value={category.version} />

      <Field id={`${baseId}-name`} label="Tên danh mục" error={errors.name}>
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

      <Field id={`${baseId}-kind`} label="Áp dụng cho">
        <select
          name="kind"
          value={kind}
          onChange={(event) => setKind(event.target.value as Category["kind"])}
        >
          <option value="expense">Khoản chi</option>
          <option value="income">Khoản thu</option>
          <option value="both">Cả hai</option>
        </select>
      </Field>

      <div className="uk-field">
        <label htmlFor={`${baseId}-color`}>Màu hiển thị</label>
        <ColorSwatchPicker
          id={`${baseId}-color`}
          value={color}
          onChange={setColor}
        />
      </div>

      <div className="cat-edit-actions">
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

export function CategoriesWorkspace({
  categories,
}: {
  categories: readonly Category[];
}) {
  const createId = useId();
  const [tab, setTab] = useState<"expense" | "income" | "both" | "all">("expense");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<Category["kind"]>("expense");
  const [newColor, setNewColor] = useState("#96606D");
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});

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
    if (tab === "both" && category.kind !== "both") {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return category.name.toLowerCase().includes(q);
  });

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    const nextErrors = validateCategoryFormInput({
      name: newName,
      color: newColor,
    });
    if (Object.keys(nextErrors).length > 0) {
      event.preventDefault();
      setCreateErrors(nextErrors);
      return;
    }
    setCreateErrors({});
    setFlashMessage(`Đã tạo danh mục "${newName.trim()}".`);
  }

  return (
    <>
      <section className="cat-grid-section" aria-label="Danh sách danh mục">
        <SectionHeading
          title={
            tab === "expense"
              ? `Danh mục chi tiêu (${expenseCount})`
              : tab === "income"
                ? `Danh mục thu nhập (${incomeCount})`
                : tab === "both"
                  ? "Danh mục dùng cho cả thu và chi"
                  : `Tất cả danh mục (${visibleAll.length})`
          }
          action={
            <Button href="#new-category" icon="plus" size="sm">
              Thêm danh mục
            </Button>
          }
        />

        <FilterBar
          search={
            <div className="uk-field-control has-icon">
              <span className="uk-field-icon" aria-hidden="true">
                <Icon name="search" />
              </span>
              <input
                className="uk-input"
                type="search"
                aria-label="Tìm danh mục"
                placeholder="Tìm tên danh mục…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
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
                  <Button href="#new-category" icon="plus">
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
              const isEditing = editingId === category.id;
              return (
                <PaperCard className="cat-tile" key={category.id}>
                  <div className="cat-tile-top">
                    <CategoryTileVisual
                      name={category.name}
                      kind={category.kind}
                      color={safeColor}
                    />
                    {category.custom ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setEditingId(isEditing ? null : category.id)
                        }
                      >
                        {isEditing ? "Đóng" : "Chỉnh sửa"}
                      </Button>
                    ) : (
                      <Badge status="neutral">Mặc định</Badge>
                    )}
                  </div>

                  <div className="cat-tile-copy">
                    <h3>{category.name}</h3>
                    <div className="cat-tile-meta">
                      <span
                        className="cat-color-dot"
                        style={{ backgroundColor: safeColor }}
                        aria-hidden="true"
                      />
                      <span>
                        {CATEGORY_KIND_LABELS[category.kind]}
                        {category.custom ? " · Tùy chỉnh" : ""}
                      </span>
                    </div>
                  </div>

                  {category.custom && isEditing ? (
                    <div className="cat-tile-drawer">
                      <CategoryEditForm
                        category={category}
                        onCancel={() => setEditingId(null)}
                      />
                      <form
                        action={archiveCategory}
                        className="cat-archive-form"
                        onSubmit={() =>
                          setFlashMessage(`Đã lưu trữ danh mục "${category.name}".`)
                        }
                      >
                        <input name="id" type="hidden" value={category.id} />
                        <input
                          name="version"
                          type="hidden"
                          value={category.version}
                        />
                        <SubmitButton
                          className="uk-button uk-button-ghost uk-button-sm cat-archive-btn"
                          pendingLabel="Đang lưu trữ…"
                        >
                          Lưu trữ danh mục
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

      <PaperCard className="cat-create-card" ariaLabel="Tạo danh mục tùy chỉnh">
        <div id="new-category" className="cat-anchor" />
        <div className="cat-create-header">
          <div>
            <h2>Danh mục của bạn</h2>
            <p>
              Tạo danh mục riêng để phản ánh thói quen chi tiêu của bạn ({customCount} danh mục tùy chỉnh).
            </p>
          </div>
          <div className="cat-create-preview" aria-label="Xem trước danh mục">
            <CategoryTileVisual
              name={newName || "Danh mục mới"}
              kind={newKind}
              color={newColor}
            />
            <div>
              <strong>{newName.trim() || "Tên danh mục"}</strong>
              <span>{CATEGORY_KIND_LABELS[newKind]}</span>
            </div>
          </div>
        </div>

        <form
          action={createCategory}
          onSubmit={handleCreateSubmit}
          className="cat-create-form"
          noValidate
        >
          <div className="cat-create-fields">
            <Field
              id={`${createId}-name`}
              label="Tên danh mục"
              error={createErrors.name}
            >
              <input
                name="name"
                value={newName}
                onChange={(event) => {
                  setNewName(event.target.value);
                  if (createErrors.name) {
                    setCreateErrors((prev) => ({ ...prev, name: "" }));
                  }
                }}
                placeholder="Ví dụ: Cà phê sáng, Thú cưng"
                maxLength={80}
                required
              />
            </Field>

            <Field id={`${createId}-kind`} label="Áp dụng cho">
              <select
                name="kind"
                value={newKind}
                onChange={(event) =>
                  setNewKind(event.target.value as Category["kind"])
                }
              >
                <option value="expense">Khoản chi</option>
                <option value="income">Khoản thu</option>
                <option value="both">Cả hai</option>
              </select>
            </Field>
          </div>

          <div className="uk-field">
            <label htmlFor={`${createId}-color`}>Màu nhận diện</label>
            <ColorSwatchPicker
              id={`${createId}-color`}
              value={newColor}
              onChange={setNewColor}
            />
            {createErrors.color ? (
              <small className="uk-field-error">{createErrors.color}</small>
            ) : null}
          </div>

          <div className="cat-create-actions">
            <SubmitButton
              className="uk-button uk-button-primary uk-button-md"
              pendingLabel="Đang tạo danh mục…"
            >
              <Icon name="plus" />
              <span>Tạo danh mục</span>
            </SubmitButton>
          </div>
        </form>
      </PaperCard>
    </>
  );
}
