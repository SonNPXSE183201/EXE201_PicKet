"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Button, Field, IconTile, SectionHeading } from "@/core/ui/kit";
import { SubmitButton } from "@/core/ui/submit-button";
import { updateReceipt } from "../actions";
import { FormattedMoneyField } from "../transactions/formatted-money-field";

export interface ReceiptEditorLine {
  name: string;
  quantity: string;
  unitPrice: string;
  total: string;
  persisted: boolean;
}

export function ReceiptReviewForm({
  receiptId,
  version,
  merchant,
  detectedTotal,
  purchasedAt,
  rows,
}: {
  receiptId: string;
  version: number;
  merchant: string;
  detectedTotal: number | null;
  purchasedAt: string;
  rows: ReceiptEditorLine[];
}) {
  const [deletedIndexes, setDeletedIndexes] = useState<number[]>([]);
  const [confirmLineIndex, setConfirmLineIndex] = useState<number | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirmLineIndex === null) return;
    cancelBtnRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setConfirmLineIndex(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmLineIndex]);

  function confirmDeleteLine(index: number) {
    setDeletedIndexes((current) =>
      current.includes(index) ? current : [...current, index],
    );
    setConfirmLineIndex(null);
  }

  function restoreLine(index: number) {
    setDeletedIndexes((current) => current.filter((item) => item !== index));
  }

  const pendingDeleteLine =
    confirmLineIndex !== null ? rows[confirmLineIndex] : null;

  return (
    <>
      <form
        id="receipt-review-form"
        action={updateReceipt}
        className="receipt-review-form-new"
      >
        <input name="receiptId" type="hidden" value={receiptId} />
        <input name="version" type="hidden" value={version} />
        <div className="receipt-metadata-new">
          <Field id="receipt-merchant" label="Cửa hàng">
            <input defaultValue={merchant} maxLength={160} name="merchant" />
          </Field>
          <FormattedMoneyField
            id="receipt-total"
            label="Tổng hóa đơn"
            name="detectedTotal"
            defaultValue={detectedTotal ?? ""}
            min={1}
            max={9_000_000_000_000}
            helper="Để trống nếu hóa đơn chưa có tổng tiền."
          />
          <Field id="receipt-purchased-at" label="Ngày mua">
            <input defaultValue={purchasedAt} name="purchasedAt" type="date" />
          </Field>
        </div>

        <div className="receipt-lines-heading">
          <SectionHeading title="Chi tiết dòng hàng" />
          <span>Tối đa 100 dòng · 3 dòng trống để thêm mới.</span>
        </div>

        <div className="receipt-line-editors">
          {rows.map((row, index) => {
            const markedForDelete = deletedIndexes.includes(index);
            return (
              <fieldset
                className={`receipt-line-editor-new${markedForDelete ? " is-marked-delete" : ""}`}
                key={index}
              >
                <legend>
                  Sản phẩm {index + 1}
                  {markedForDelete ? " · Sẽ xóa khi lưu" : ""}
                </legend>
                {markedForDelete ? (
                  <input type="hidden" name={`lineDelete:${index}`} value="on" />
                ) : null}
                <Field id={`line-name-${index}`} label="Tên sản phẩm">
                  <input
                    defaultValue={row.name}
                    maxLength={200}
                    name={`lineName:${index}`}
                    readOnly={markedForDelete}
                  />
                </Field>
                <Field id={`line-quantity-${index}`} label="Số lượng">
                  <input
                    defaultValue={row.quantity}
                    min="0.000001"
                    name={`lineQuantity:${index}`}
                    step="any"
                    type="number"
                    readOnly={markedForDelete}
                  />
                </Field>
                <FormattedMoneyField
                  id={`line-unit-price-${index}`}
                  label="Đơn giá"
                  name={`lineUnitPrice:${index}`}
                  defaultValue={row.unitPrice}
                  min={0}
                  max={9_000_000_000_000}
                />
                <FormattedMoneyField
                  id={`line-total-${index}`}
                  label="Thành tiền"
                  name={`lineTotal:${index}`}
                  defaultValue={row.total}
                  required={Boolean(row.name) && !markedForDelete}
                  min={1}
                  max={9_000_000_000_000}
                />
                {row.persisted ? (
                  <div className="receipt-line-delete">
                    {markedForDelete ? (
                      <>
                        <Badge status="danger">Sẽ xóa khi lưu</Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => restoreLine(index)}
                        >
                          Hoàn tác
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmLineIndex(index)}
                      >
                        Xóa dòng này
                      </Button>
                    )}
                  </div>
                ) : null}
              </fieldset>
            );
          })}
        </div>

        <div className="receipt-review-actions">
          {deletedIndexes.length > 0 ? (
            <span className="receipt-delete-summary" role="status">
              Sẽ xóa {deletedIndexes.length} dòng sản phẩm khi lưu.
            </span>
          ) : null}
          <Button href="/receipts" variant="secondary">
            Hủy
          </Button>
          <SubmitButton
            className="uk-button uk-button-primary"
            pendingLabel="Đang lưu…"
          >
            Lưu kết quả kiểm tra
          </SubmitButton>
        </div>
      </form>

      {confirmLineIndex !== null && pendingDeleteLine ? (
        <div
          className="receipt-confirm-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setConfirmLineIndex(null);
          }}
        >
          <div
            className="receipt-confirm-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-delete-dialog-title"
            aria-describedby="receipt-delete-dialog-desc"
          >
            <IconTile icon="alert" tone="peach" />
            <h3 id="receipt-delete-dialog-title">Xóa dòng sản phẩm?</h3>
            <p id="receipt-delete-dialog-desc">
              Dòng “{pendingDeleteLine.name || `Sản phẩm ${confirmLineIndex + 1}`}” sẽ được gỡ khỏi
              hóa đơn khi bạn bấm Lưu kết quả kiểm tra.
            </p>
            <div className="receipt-confirm-actions">
              <button
                ref={cancelBtnRef}
                type="button"
                className="uk-button uk-button-secondary uk-button-sm"
                onClick={() => setConfirmLineIndex(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="uk-button uk-button-danger uk-button-sm"
                onClick={() => confirmDeleteLine(confirmLineIndex)}
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
