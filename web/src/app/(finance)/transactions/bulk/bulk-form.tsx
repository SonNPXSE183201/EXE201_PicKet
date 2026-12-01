"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatVnd, type Transaction } from "@picket/domain";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  Field,
  Notice,
  PaperCard,
  SectionHeading,
  TableIdentity,
  type DataColumn,
} from "@/core/ui/kit";
import { bulkArchive } from "./bulk-action";

export function BulkArchive({ rows }: { rows: Transaction[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [results, setResults] = useState<Array<{ id: string; ok: boolean }>>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const completed = new Set(results.filter((result) => result.ok).map((result) => result.id));
  const activeSelectionCount = selected.filter((id) => !completed.has(id)).length;
  const filteredRows = useMemo(
    () =>
      rows.filter((row) =>
        row.title.toLocaleLowerCase("vi").includes(q.toLocaleLowerCase("vi")),
      ),
    [rows, q],
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const items = rows.filter(
        (row) => selected.includes(row.id) && !completed.has(row.id),
      );
      const result = await bulkArchive(
        items.map((row) => ({ id: row.id, version: row.version })),
        confirmation,
      );
      setResults((previous) => [
        ...previous.filter((item) => !result.some((next) => next.id === item.id)),
        ...result,
      ]);
      const failed = result.filter((item) => !item.ok).length;
      setMessage(
        "Đã lưu trữ " +
          (result.length - failed) +
          "/" +
          result.length +
          " giao dịch." +
          (failed
            ? " Các khoản lỗi được giữ lại; mở chi tiết mới nhất trước khi thử lại."
            : ""),
      );
    } catch {
      setMessage(
        "Chưa xác nhận được toàn bộ kết quả. Mở lại danh sách mới nhất trước khi thử lại; không chọn lại khoản đã lưu trữ.",
      );
    } finally {
      setBusy(false);
    }
  }

  const columns: DataColumn<Transaction>[] = [
    {
      key: "select",
      label: "Chọn",
      render: (row) => (
        <label className="uk-checkbox bulk-checkbox">
          <input
            id={"bulk-" + row.id}
            type="checkbox"
            checked={selected.includes(row.id)}
            disabled={
              busy ||
              completed.has(row.id) ||
              (!selected.includes(row.id) && activeSelectionCount >= 100)
            }
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              setSelected((current) =>
                checked
                  ? [...current, row.id]
                  : current.filter((id) => id !== row.id),
              );
            }}
          />
          <span className="sr-only">Chọn {row.title}</span>
        </label>
      ),
    },
    {
      key: "transaction",
      label: "Giao dịch",
      render: (row) => (
        <TableIdentity
          title={row.title}
          secondary={
            new Date(row.occurredAt).toLocaleDateString("vi-VN") +
            " · " +
            formatVnd(row.amount)
          }
          icon="receipt"
          tone="lilac"
        />
      ),
    },
    {
      key: "status",
      label: "Trạng thái",
      render: (row) =>
        completed.has(row.id) ? (
          <Badge status="success">Đã lưu trữ</Badge>
        ) : results.some((item) => item.id === row.id && !item.ok) ? (
          <Badge status="danger">Chưa lưu trữ</Badge>
        ) : (
          <Badge status="neutral">Đang hoạt động</Badge>
        ),
    },
    {
      key: "detail",
      label: "Thao tác",
      render: (row) => <Link href={"/transactions/" + row.id}>Chi tiết</Link>,
    },
  ];

  return (
    <PaperCard className="bulk-archive-card">
      <SectionHeading title="Chọn giao dịch cần lưu trữ" />
      <p className="bulk-description">
        Có thể chọn tối đa 100 khoản. Mỗi giao dịch được kiểm tra phiên bản riêng.
      </p>
      <Field id="bulk-search" label="Tìm trong danh sách">
        <input
          value={q}
          onChange={(event) => setQ(event.currentTarget.value)}
          placeholder="Tên giao dịch"
        />
      </Field>
      <form onSubmit={submit} className="bulk-archive-form">
        <p className="bulk-selected" role="status">
          Đã chọn {activeSelectionCount}/100 giao dịch
        </p>
        <DataTable
          rows={filteredRows}
          columns={columns}
          rowKey={(row) => row.id}
          caption="Chọn giao dịch cần lưu trữ"
          empty={
            <EmptyState
              icon="receipt"
              title={rows.length ? "Không tìm thấy giao dịch" : "Không có giao dịch để lưu trữ"}
              description={rows.length ? "Thử tìm bằng tên khác." : "Giao dịch đang hoạt động sẽ xuất hiện ở đây."}
            />
          }
        />
        <Field
          id="bulk-confirmation"
          label="Nhập ARCHIVE để xác nhận"
          helper="Việc lưu trữ sẽ loại các giao dịch khỏi số dư và thống kê."
        >
          <input
            value={confirmation}
            onChange={(event) => setConfirmation(event.currentTarget.value)}
            required
            pattern="ARCHIVE"
            autoComplete="off"
          />
        </Field>
        {message ? (
          <Notice tone={message.startsWith("Đã lưu trữ") && !message.includes("lỗi") ? "success" : "danger"}>
            {message}
          </Notice>
        ) : null}
        <div className="bulk-actions">
          <Button
            type="submit"
            variant="danger"
            disabled={
              busy ||
              confirmation !== "ARCHIVE" ||
              !selected.some((id) => !completed.has(id))
            }
          >
            {busy ? "Đang xử lý…" : "Lưu trữ giao dịch đã chọn"}
          </Button>
          <Button href="/transactions" variant="secondary">Hủy</Button>
        </div>
      </form>
    </PaperCard>
  );
}
