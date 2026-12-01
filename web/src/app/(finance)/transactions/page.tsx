import { formatVnd, type Transaction } from "@picket/domain";
import Link from "next/link";
import { requireApiSession } from "@/core/auth/require-api-session";
import { type TransactionFilters } from "@/core/finance/transaction-filter";
import { loadTransactionPage } from "@/core/finance/transaction-page";
import { vietnamDate } from "@/core/finance/overview";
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
  Pagination,
  PaperCard,
  SectionHeading,
  TableAmount,
  TableIdentity,
  type DataColumn,
  type KitTone,
} from "@/core/ui/kit";
import { createTransaction } from "../actions";
import { FeedbackForm } from "./feedback-form";
import { ActionNotice } from "./action-notice";
import { FormattedMoneyField } from "./formatted-money-field";
import { TransactionExport } from "./transaction-export";
import { TransactionPeriodChips } from "./transaction-period-chips";
import "./transactions.css";

interface PageProps {
  searchParams: Promise<
    TransactionFilters & {
      error?: string;
      page?: string;
      period?: string;
    }
  >;
}

const kindLabel: Record<Transaction["kind"], string> = {
  income: "Thu nhập",
  expense: "Chi tiêu",
  transfer: "Chuyển tiền",
  refund: "Hoàn tiền",
};
const toneByKind: Record<Transaction["kind"], KitTone> = {
  income: "mint",
  expense: "peach",
  transfer: "blue",
  refund: "lilac",
};
const iconByKind: Record<Transaction["kind"], string> = {
  income: "transfer",
  expense: "receipt",
  transfer: "wallet",
  refund: "check",
};

function previousMonth(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

function dateLabel(value: string) {
  return new Date(value).toLocaleDateString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

export default async function TransactionsPage({ searchParams }: PageProps) {
  const { accessToken, api } = await requireApiSession();
  const query = await searchParams;
  const today = vietnamDate(new Date().toISOString());
  const currentMonth = today.slice(0, 7);
  const lastMonth = previousMonth(currentMonth);
  const range =
    query.period === "this-month"
      ? { from: currentMonth + "-01", to: today }
      : query.period === "last-month"
        ? {
            from: lastMonth + "-01",
            to: new Date(
              Date.UTC(
                Number(currentMonth.slice(0, 4)),
                Number(currentMonth.slice(5)) - 1,
                0,
              ),
            )
              .toISOString()
              .slice(0, 10),
          }
        : {};
  const filters: TransactionFilters = {
    ...query,
    ...(query.period ? range : {}),
  };
  const [{ accounts }, { categories }, listed] = await Promise.all([
    api.listAccounts(accessToken),
    api.listCategories(accessToken),
    loadTransactionPage(api, accessToken, filters, Number(query.page) || 1),
  ]);
  const { rows, total, page, pages } = listed;
  const activeRows = rows.filter((row) => !row.deletedAt);
  const byAccount = Object.fromEntries(
    accounts.map((account) => [account.id, account.name]),
  );
  const byCategory = Object.fromEntries(
    categories.map((category) => [category.id, category.name]),
  );
  const income = activeRows
    .filter((row) => row.kind === "income" || row.kind === "refund")
    .reduce((sum, row) => sum + row.amount, 0);
  const expense = activeRows
    .filter((row) => row.kind === "expense")
    .reduce((sum, row) => sum + row.amount, 0);
  const net = income - expense;
  const pageHref = (nextPage: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value && key !== "error") params.set(key, value);
    }
    params.set("page", String(nextPage));
    return "/transactions?" + params.toString();
  };
  const columns: DataColumn<Transaction>[] = [
    {
      key: "transaction",
      label: "Giao dịch",
      render: (row) => (
        <Link className="tx-identity-link" href={"/transactions/" + row.id}>
          <TableIdentity
            title={row.title}
            secondary={
              (kindLabel[row.kind] ?? "Giao dịch") +
              " · " +
              (byAccount[row.accountId] ?? "Ví")
            }
            icon={iconByKind[row.kind]}
            tone={toneByKind[row.kind]}
          />
        </Link>
      ),
    },
    {
      key: "category",
      label: "Danh mục",
      render: (row) =>
        row.categoryId
          ? byCategory[row.categoryId] ?? "Chưa phân loại"
          : "Chưa phân loại",
    },
    {
      key: "date",
      label: "Ngày",
      render: (row) => dateLabel(row.occurredAt),
    },
    {
      key: "amount",
      label: "Số tiền",
      align: "right",
      render: (row) => {
        const sign =
          row.kind === "income" || row.kind === "refund"
            ? "+"
            : row.kind === "expense"
              ? "−"
              : "↔ ";
        return (
          <TableAmount
            tone={
              row.kind === "income" || row.kind === "refund"
                ? "income"
                : row.kind === "expense"
                  ? "expense"
                  : "neutral"
            }
          >
            {sign}
            {formatVnd(row.amount)}
          </TableAmount>
        );
      },
    },
  ];
  const period =
    query.period === "this-month"
      ? "this-month"
      : query.period === "last-month"
        ? "last-month"
        : "all";

  return (
    <div className="tx-page">
      <PageHeader
        eyebrow={
          query.period === "last-month"
            ? "Tháng " + Number(lastMonth.slice(5)) + " · " + lastMonth.slice(0, 4)
            : query.period === "this-month"
              ? "Tháng " + Number(currentMonth.slice(5)) + " · " + currentMonth.slice(0, 4)
              : "Theo dõi thu chi"
        }
        title="Giao dịch"
        subtitle="Theo dõi, tìm và lọc mọi khoản thu chi."
        actions={
          <>
            <Button href="/transactions/transfer" variant="secondary" icon="transfer">
              Chuyển tiền
            </Button>
            <Button href="/transactions/bulk" variant="ghost">
              Chọn nhiều
            </Button>
            <Button href="/transactions#new" icon="plus">
              Thêm giao dịch
            </Button>
          </>
        }
      />
      {query.error ? (
        <Notice tone="danger" title="Chưa lưu được giao dịch">
          Dữ liệu có thể đã được cập nhật trên thiết bị khác. Tải lại trang rồi thử lại.
        </Notice>
      ) : null}
      <ActionNotice />

      <section className="tx-overview" aria-label="Tổng quan giao dịch">
        <KpiCard
          label="Tổng thu"
          value={formatVnd(income)}
          helper="Trong trang hiện tại"
          icon="transfer"
          tone="mint"
          delta="income"
        />
        <KpiCard
          label="Tổng chi"
          value={formatVnd(expense)}
          helper="Trong trang hiện tại"
          icon="receipt"
          tone="peach"
          delta="expense"
        />
        <KpiCard
          label="Giao dịch"
          value={total.toLocaleString("vi-VN") + " khoản"}
          helper={"Trang " + page + " / " + pages}
          icon="grid"
          tone="blue"
        />
        <KpiCard
          label="Số dư ròng"
          value={(net > 0 ? "+" : net < 0 ? "−" : "") + formatVnd(Math.abs(net))}
          helper="Thu trừ chi trên trang"
          icon="wallet"
          tone="lilac"
          delta={net >= 0 ? "income" : "expense"}
        />
      </section>

      <form className="tx-filter-form" method="get" role="search">
        <FilterBar
          search={
            <Field id="transaction-search" label="Tìm giao dịch">
              <input
                name="q"
                defaultValue={query.q}
                placeholder="Tên, nội dung hoặc ghi chú"
                maxLength={160}
              />
            </Field>
          }
          filters={
            <>
              <TransactionPeriodChips active={period} />
              <Field id="transaction-category-filter" label="Danh mục">
                <select name="category" defaultValue={query.category ?? ""}>
                  <option value="">Tất cả danh mục</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="transaction-wallet-filter" label="Ví">
                <select name="account" defaultValue={query.account ?? ""}>
                  <option value="">Tất cả ví</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="transaction-kind-filter" label="Loại giao dịch">
                <select name="kind" defaultValue={query.kind ?? ""}>
                  <option value="">Tất cả loại</option>
                  <option value="expense">Chi tiêu</option>
                  <option value="income">Thu nhập</option>
                  <option value="transfer">Chuyển tiền</option>
                  <option value="refund">Hoàn tiền</option>
                </select>
              </Field>
            </>
          }
          range={
            <div className="tx-date-range">
              <DateRangePill>Khoảng ngày</DateRangePill>
              <Field id="transaction-from" label="Từ ngày">
                <input type="date" name="from" defaultValue={filters.from} />
              </Field>
              <Field id="transaction-to" label="Đến ngày">
                <input type="date" name="to" defaultValue={filters.to} />
              </Field>
            </div>
          }
          actions={
            <>
              <Button href="/transactions" variant="ghost" size="sm">
                Xóa lọc
              </Button>
              <SubmitButton className="uk-button uk-button-secondary uk-button-sm">
                Áp dụng
              </SubmitButton>
              <TransactionExport
                rows={activeRows}
                categories={byCategory}
                accounts={byAccount}
              />
              <Button href="/transactions#new" icon="plus" size="sm">
                Thêm giao dịch
              </Button>
            </>
          }
        />
      </form>

      <PaperCard className="tx-table-card" serrated>
        <div className="tx-table-heading">
          <SectionHeading title="Danh sách giao dịch" />
          <p role="status">
            {total.toLocaleString("vi-VN")} giao dịch · Trang {page}/{pages}
          </p>
        </div>
        <DataTable
          rows={activeRows}
          columns={columns}
          rowKey={(row) => row.id}
          caption="Danh sách giao dịch"
          empty={
            <EmptyState
              icon="receipt"
              title="Chưa có giao dịch phù hợp"
              description="Thử đổi bộ lọc hoặc ghi một khoản thu, chi mới."
              action={
                <Button href="#new" icon="plus">
                  Thêm giao dịch
                </Button>
              }
            />
          }
        />
        <div className="tx-table-footer">
          <span>
            Hiển thị {activeRows.length ? (page - 1) * 30 + 1 : 0}–
            {Math.min(page * 30, total)} trong {total} giao dịch
          </span>
          <Pagination page={page} pageCount={pages} hrefForPage={pageHref} />
        </div>
      </PaperCard>

      <section className="tx-create-layout" id="new" aria-labelledby="tx-create-title">
        <PaperCard className="tx-create-card">
          <SectionHeading title="Tạo giao dịch" />
          <p className="tx-create-intro">
            Ghi lại một khoản thu hoặc chi mới. Các trường bắt buộc được đánh dấu trong biểu mẫu.
          </p>
          <FeedbackForm
            action={createTransaction}
            className="tx-create-form"
            error={Boolean(query.error)}
            successMessage="Đã lưu giao dịch."
            successTarget="/transactions"
          >
            <Field id="transaction-kind" label="Loại giao dịch">
              <select defaultValue="expense" name="kind">
                <option value="expense">Chi tiêu</option>
                <option value="income">Thu nhập</option>
              </select>
            </Field>
            <div className="tx-wide-field">
              <Field id="transaction-title" label="Nội dung">
                <input maxLength={160} name="title" required />
              </Field>
            </div>
            <FormattedMoneyField
              id="transaction-amount"
              label="Số tiền"
              name="amount"
              required
              min={1}
              max={9_000_000_000_000}
            />
            <Field id="transaction-account" label="Ví thanh toán">
              <select
                name="accountId"
                required
                defaultValue={accounts.find((account) => !account.archived)?.id ?? ""}
              >
                {accounts
                  .filter((account) => !account.archived)
                  .map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} · {account.currencyCode}
                    </option>
                  ))}
              </select>
            </Field>
            <Field id="transaction-new-category" label="Danh mục">
              <select name="categoryId" defaultValue="">
                <option value="">Chưa phân loại</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="transaction-date" label="Ngày giao dịch">
              <input defaultValue={today} name="occurredAt" required type="date" />
            </Field>
            <div className="tx-wide-field">
              <Field id="transaction-note" label="Ghi chú">
                <textarea maxLength={1000} name="note" rows={3} />
              </Field>
            </div>
            <div className="tx-create-actions">
              <SubmitButton
                className="uk-button uk-button-primary"
                disabled={!accounts.some((account) => !account.archived)}
                pendingLabel="Đang lưu giao dịch…"
              >
                Lưu giao dịch
              </SubmitButton>
            </div>
          </FeedbackForm>
        </PaperCard>
        <PaperCard className="tx-create-aside">
          <SectionHeading title="Sau khi lưu" />
          <Badge status="success">Riêng tư và an toàn</Badge>
          <p>Giao dịch được ghi vào ví đã chọn và sẽ xuất hiện trong danh sách của bạn.</p>
          <Button href="/transactions/transfer" variant="secondary" icon="transfer">
            Chuyển tiền giữa các ví
          </Button>
        </PaperCard>
      </section>
    </div>
  );
}
