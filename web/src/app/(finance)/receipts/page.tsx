import { formatVnd } from "@picket/domain";
import Link from "next/link";
import { ReceiptCalendar } from "@/core/ui/receipt-calendar";
import { vietnamDate } from "@/core/finance/overview";
import { requireApiSession } from "@/core/auth/require-api-session";
import { SubmitButton } from "@/core/ui/submit-button";
import {
  Badge,
  Button,
  DateRangePill,
  DataTable,
  EmptyState,
  Field,
  FilterBar,
  KpiCard,
  Notice,
  PageHeader,
  PaperCard,
  SectionHeading,
  TableAmount,
  TableIdentity,
  type DataColumn,
} from "@/core/ui/kit";
import { checkReceiptDuplicate } from "../actions";
import { FormattedMoneyField } from "../transactions/formatted-money-field";
import {
  receiptStatusMeta,
  summarizeReceiptStatuses,
} from "./receipt-status-helpers";
import "./receipts.css";

function statusFilterHref(
  query: Record<string, string | undefined>,
  status?: string,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value && key !== "status" && key !== "duplicate") {
      params.set(key, value);
    }
  }
  if (status) params.set("status", status);
  const qs = params.toString();
  return qs ? `/receipts?${qs}` : "/receipts";
}

export default async function ReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{
    duplicate?: string;
    day?: string;
    q?: string;
    status?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const [query, { accessToken, api }] = await Promise.all([
    searchParams,
    requireApiSession(),
  ]);
  const { receipts } = await api.listReceipts(accessToken);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(query.day ?? "")
    ? query.day
    : undefined;
  const q = (query.q ?? "").trim().toLocaleLowerCase("vi");
  const visible = receipts.filter((receipt) => {
    const purchased = receipt.purchasedAt
      ? vietnamDate(receipt.purchasedAt)
      : "";
    return (
      (!day || purchased === day) &&
      (!q ||
        [receipt.merchant ?? "", ...receipt.lineItems.map((item) => item.name)]
          .join(" ")
          .toLocaleLowerCase("vi")
          .includes(q)) &&
      (!query.status || receipt.status === query.status) &&
      (!query.from || (Boolean(purchased) && purchased >= query.from)) &&
      (!query.to || (Boolean(purchased) && purchased <= query.to))
    );
  });

  const stats = summarizeReceiptStatuses(receipts);
  type ReceiptRow = (typeof receipts)[number];
  const columns: DataColumn<ReceiptRow>[] = [
    {
      key: "receipt",
      label: "Hóa đơn",
      render: (receipt) => {
        const meta = receiptStatusMeta(receipt.status);
        const hint =
          receipt.status === "failed"
            ? "Ảnh khó đọc · cần nhập tay hoặc chụp lại"
            : receipt.status === "processing"
              ? "Đang trích xuất nội dung OCR"
              : receipt.lineItems.length + " sản phẩm · " + receipt.ocrProvider;
        return (
          <TableIdentity
            title={receipt.merchant ?? "Hóa đơn chưa có cửa hàng"}
            secondary={hint}
            icon={meta.icon}
            tone={meta.tone}
          />
        );
      },
    },
    {
      key: "date",
      label: "Ngày mua",
      render: (receipt) =>
        receipt.purchasedAt
          ? vietnamDate(receipt.purchasedAt).split("-").reverse().join("/")
          : "Chưa có ngày",
    },
    {
      key: "amount",
      label: "Số tiền",
      align: "right",
      render: (receipt) => (
        <TableAmount tone="neutral">
          {receipt.detectedTotal === null
            ? "Chưa có tổng"
            : formatVnd(receipt.detectedTotal)}
        </TableAmount>
      ),
    },
    {
      key: "status",
      label: "Trạng thái OCR",
      render: (receipt) => {
        const meta = receiptStatusMeta(receipt.status);
        return <Badge status={meta.badge}>{meta.label}</Badge>;
      },
    },
    {
      key: "open",
      label: "Thao tác",
      render: (receipt) => (
        <Link className="receipt-open-link" href={"/receipts/" + receipt.id}>
          Xem chi tiết
        </Link>
      ),
    },
  ];

  const statusChips = [
    { key: "", label: `Tất cả (${stats.total})` },
    { key: "processing", label: `Đang xử lý (${stats.processing})` },
    { key: "review_required", label: `Cần xem lại (${stats.reviewRequired})` },
    { key: "failed", label: `Lỗi ảnh (${stats.failed})` },
    { key: "confirmed", label: `Đã xác nhận (${stats.confirmed})` },
  ];

  return (
    <div className="receipts-page">
      <PageHeader
        eyebrow="Kho lưu trữ"
        title="Hóa đơn & chứng từ"
        subtitle="Theo dõi trạng thái OCR, đối chiếu ảnh gốc và lưu chứng từ của bạn."
        actions={
          <Button href={day ? "/capture?date=" + day : "/capture"} icon="plus">
            Tải hóa đơn
          </Button>
        }
      />
      {query.duplicate === "none" ? (
        <Notice tone="success">Không tìm thấy hóa đơn tương tự.</Notice>
      ) : null}
      {query.duplicate === "check_failed" ? (
        <Notice tone="danger">
          Không kiểm tra được hóa đơn trùng. Hãy thử lại.
        </Notice>
      ) : null}

      <section className="receipt-kpis" aria-label="Tổng quan hóa đơn">
        <KpiCard
          label="Hóa đơn đã lưu"
          value={stats.total + " ảnh"}
          helper={stats.processing + " đang xử lý"}
          icon="receipt"
          tone="peach"
        />
        <KpiCard
          label="Đã xác nhận"
          value={stats.confirmed + " ảnh"}
          helper="Đã kiểm tra xong"
          icon="check"
          tone="mint"
        />
        <KpiCard
          label="Cần xem lại & lỗi"
          value={stats.reviewRequired + stats.failed + " ảnh"}
          helper={`${stats.reviewRequired} cần xem lại · ${stats.failed} lỗi ảnh`}
          icon="alert"
          tone="lilac"
        />
        <KpiCard
          label="Tổng giá trị"
          value={formatVnd(stats.totalValue)}
          helper="Theo tổng tiền đã nhận diện"
          icon="wallet"
          tone="blue"
        />
      </section>

      <PaperCard className="receipt-calendar-card">
        <SectionHeading title="Lịch hóa đơn" />
        <ReceiptCalendar
          dates={receipts.flatMap((receipt) =>
            receipt.purchasedAt ? [receipt.purchasedAt] : [],
          )}
          initialMonth={
            day?.slice(0, 7) ?? vietnamDate(new Date().toISOString()).slice(0, 7)
          }
          selectedDay={day}
        />
        {day ? (
          <div className="receipt-selected-day">
            <strong>Hóa đơn ngày {day.split("-").reverse().join("/")}</strong>
            <Link href="/receipts">Xem tất cả</Link>
          </div>
        ) : null}
      </PaperCard>

      <nav className="receipt-status-strip" aria-label="Lọc nhanh theo trạng thái OCR">
        {statusChips.map((chip) => {
          const active = (query.status ?? "") === chip.key;
          return (
            <Link
              key={chip.key || "all"}
              href={statusFilterHref(query, chip.key || undefined)}
              className={`uk-chip${active ? " is-active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              {chip.label}
            </Link>
          );
        })}
      </nav>

      <form method="get" role="search" className="receipt-filter-form">
        {day ? <input type="hidden" name="day" value={day} /> : null}
        <FilterBar
          search={
            <Field id="receipt-search" label="Tìm hóa đơn">
              <input
                name="q"
                defaultValue={query.q}
                placeholder="Cửa hàng hoặc sản phẩm"
              />
            </Field>
          }
          filters={
            <Field id="receipt-status-filter" label="Trạng thái OCR">
              <select name="status" defaultValue={query.status ?? ""}>
                <option value="">Tất cả hóa đơn</option>
                <option value="processing">Đang xử lý</option>
                <option value="review_required">Cần xem lại</option>
                <option value="failed">Lỗi ảnh</option>
                <option value="confirmed">Đã xác nhận</option>
              </select>
            </Field>
          }
          range={
            <div className="receipt-date-range">
              <DateRangePill>Khoảng ngày</DateRangePill>
              <Field id="receipt-from" label="Từ ngày">
                <input type="date" name="from" defaultValue={query.from} />
              </Field>
              <Field id="receipt-to" label="Đến ngày">
                <input type="date" name="to" defaultValue={query.to} />
              </Field>
            </div>
          }
          actions={
            <>
              <Button href="/receipts" variant="ghost" size="sm">
                Xóa lọc
              </Button>
              <SubmitButton className="uk-button uk-button-secondary uk-button-sm">
                Áp dụng
              </SubmitButton>
            </>
          }
        />
      </form>

      <PaperCard className="receipt-list-card" serrated>
        <SectionHeading title="Hóa đơn gần đây" />
        <DataTable
          rows={visible}
          columns={columns}
          rowKey={(receipt) => receipt.id}
          caption="Danh sách hóa đơn gần đây"
          empty={
            <EmptyState
              icon="receipt"
              title={
                day
                  ? "Chưa có hóa đơn trong ngày này"
                  : "Chưa có hóa đơn phù hợp"
              }
              description="Thử đổi bộ lọc hoặc tải ảnh hóa đơn đầu tiên để bắt đầu."
              action={
                <Button href="/capture" icon="plus">
                  Tải hóa đơn
                </Button>
              }
            />
          }
        />
        <p className="receipt-list-count" role="status">
          Hiển thị {visible.length} trong {receipts.length} hóa đơn
        </p>
      </PaperCard>

      <PaperCard className="receipt-duplicate-card">
        <SectionHeading title="Kiểm tra hóa đơn trùng" />
        <p>
          So khớp cửa hàng, ngày mua (sai lệch tối đa một ngày) và tổng tiền trên máy chủ.
        </p>
        <form action={checkReceiptDuplicate} className="receipt-duplicate-form">
          <Field id="duplicate-merchant" label="Cửa hàng">
            <input maxLength={160} name="merchant" required />
          </Field>
          <Field id="duplicate-date" label="Ngày mua">
            <input name="purchasedAt" required type="date" />
          </Field>
          <FormattedMoneyField
            id="duplicate-total"
            label="Tổng tiền"
            name="total"
            required
            min={1}
            max={9000000000000}
          />
          <SubmitButton className="uk-button uk-button-secondary">
            Kiểm tra trùng
          </SubmitButton>
        </form>
      </PaperCard>
    </div>
  );
}
