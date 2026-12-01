import Link from "next/link";
import { notFound } from "next/navigation";
import type { Transaction } from "@picket/domain";

import { requireApiSession } from "@/core/auth/require-api-session";
import { loadWalletBalances, requestWalletBalances } from "@/core/finance/load-window";
import { loadTransactionPage } from "@/core/finance/transaction-page";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  IconTile,
  PageHeader,
  PaperCard,
  SectionHeading,
  TableAmount,
  TableIdentity,
  type DataColumn,
  type KitTone,
} from "@/core/ui/kit";

import { MutationError } from "../../finance-ui";
import {
  AccountArchiveControl,
  AccountEditForm,
  QuickReconcilePreview,
} from "../accounts-client";
import {
  ACCOUNT_KIND_DESCRIPTIONS,
  ACCOUNT_KIND_ICONS,
  ACCOUNT_KIND_LABELS,
  ACCOUNT_KIND_TONES,
  accountTransactionsHref,
  formatCurrencyAmount,
} from "../wallet-helpers";
import "../accounts.css";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}

const TX_KIND_LABEL: Record<Transaction["kind"], string> = {
  income: "Thu nhập",
  expense: "Chi tiêu",
  transfer: "Chuyển tiền",
  refund: "Hoàn tiền",
};

const TX_KIND_TONE: Record<Transaction["kind"], KitTone> = {
  income: "mint",
  expense: "peach",
  transfer: "blue",
  refund: "lilac",
};

const TX_KIND_ICON: Record<Transaction["kind"], string> = {
  income: "transfer",
  expense: "receipt",
  transfer: "wallet",
  refund: "check",
};

function formatTxDate(value: string) {
  return new Date(value).toLocaleDateString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

export default async function AccountDetailPage({
  params,
  searchParams,
}: PageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { accessToken, api } = await requireApiSession();
  const balanceRequest = requestWalletBalances(api, accessToken);
  const [{ accounts }, { categories }, txPage] = await Promise.all([
    api.listAccounts(accessToken),
    api.listCategories(accessToken),
    loadTransactionPage(api, accessToken, { account: id }, 1),
  ]);

  const account = accounts.find((item) => item.id === id && !item.deletedAt);
  if (!account) notFound();

  const balances = await loadWalletBalances(api, accessToken, accounts, balanceRequest);
  const currentBalance = balances[account.id] ?? account.openingBalance;
  const recentRows = txPage.rows.filter((row) => !row.deletedAt).slice(0, 10);
  const categoryMap = new Map(categories.map((cat) => [cat.id, cat.name]));
  const allTxHref = accountTransactionsHref(account.id);

  const columns: DataColumn<Transaction>[] = [
    {
      key: "title",
      label: "Giao dịch",
      render: (row) => (
        <Link href={`/transactions/${row.id}`} className="acc-tx-link">
          <TableIdentity
            title={row.title}
            secondary={TX_KIND_LABEL[row.kind] ?? "Giao dịch"}
            icon={TX_KIND_ICON[row.kind]}
            tone={TX_KIND_TONE[row.kind]}
          />
        </Link>
      ),
    },
    {
      key: "category",
      label: "Danh mục",
      render: (row) =>
        row.categoryId
          ? categoryMap.get(row.categoryId) ?? "Chưa phân loại"
          : "Chưa phân loại",
    },
    {
      key: "date",
      label: "Ngày",
      render: (row) => (
        <span className="acc-tx-date">{formatTxDate(row.occurredAt)}</span>
      ),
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
        const tone =
          row.kind === "income" || row.kind === "refund"
            ? "income"
            : row.kind === "expense"
              ? "expense"
              : "neutral";
        return (
          <TableAmount tone={tone}>
            {sign}
            {formatCurrencyAmount(row.amount, account.currencyCode)}
          </TableAmount>
        );
      },
    },
  ];

  return (
    <div className="acc-page">
      <PageHeader
        eyebrow="Ví cá nhân"
        title={account.name}
        subtitle={`${ACCOUNT_KIND_LABELS[account.kind]} · ${ACCOUNT_KIND_DESCRIPTIONS[account.kind]} · Số dư và lịch sử giao dịch của ví.`}
        actions={
          <>
            <Button href="/accounts" variant="secondary" icon="arrowLeft">
              Ví & tài khoản
            </Button>
            {!account.archived ? (
              <Button href="/transactions/transfer" variant="secondary" icon="transfer">
                Chuyển tiền
              </Button>
            ) : null}
          </>
        }
      />

      <MutationError visible={Boolean(query.error)} />

      <div className="acc-detail-top">
        <PaperCard className="acc-detail-hero" serrated ariaLabel="Số dư hiện tại của ví">
          <div className="acc-detail-hero-main">
            <div className="acc-detail-hero-head">
              <IconTile
                icon={ACCOUNT_KIND_ICONS[account.kind]}
                tone={ACCOUNT_KIND_TONES[account.kind]}
              />
              <div>
                <p className="acc-hero-label">
                  Số dư hiện tại · {account.currencyCode}
                </p>
                <strong
                  className={`acc-hero-amount${currentBalance < 0 ? " is-negative" : ""}`}
                >
                  {formatCurrencyAmount(currentBalance, account.currencyCode)}
                </strong>
              </div>
            </div>

            <div className="acc-hero-meta">
              <Badge status={account.archived ? "neutral" : "success"}>
                {account.archived ? "Đã lưu trữ" : "Đang hoạt động"}
              </Badge>
              <Badge status="neutral">
                Số dư đầu: {formatCurrencyAmount(account.openingBalance, account.currencyCode)}
              </Badge>
              <Badge status="neutral">
                {txPage.total.toLocaleString("vi-VN")} giao dịch
              </Badge>
            </div>
          </div>

          <div className="acc-detail-hero-actions">
            {!account.archived ? (
              <Button href={`/reconcile?wallet=${account.id}`} variant="secondary" icon="check">
                Đối soát số dư
              </Button>
            ) : null}
            <Button href="#edit-wallet" variant="secondary">
              Chỉnh sửa ví
            </Button>
            <Button href={allTxHref} variant="ghost" icon="arrowRight">
              Xem giao dịch
            </Button>
          </div>
        </PaperCard>

        <PaperCard className="acc-reconcile-card" ariaLabel="Đối soát nhanh">
          <SectionHeading title="Đối soát nhanh" />
          <QuickReconcilePreview
            accountId={account.id}
            currencyCode={account.currencyCode}
            currentBalance={currentBalance}
            archived={account.archived}
          />
        </PaperCard>
      </div>

      <section className="acc-list-section" aria-label="Giao dịch gần đây trong ví">
        <SectionHeading
          title="Giao dịch trong ví"
          href={allTxHref}
          actionLabel="Xem tất cả"
        />
        <PaperCard className="acc-tx-card" serrated>
          <DataTable
            rows={recentRows}
            columns={columns}
            rowKey={(row) => row.id}
            caption={`Giao dịch gần đây của ${account.name}`}
            empty={
              <EmptyState
                icon="receipt"
                title="Chưa có giao dịch nào trong ví này"
                description="Ghi nhận một khoản thu chi hoặc chuyển tiền vào ví để theo dõi số dư tự động."
                action={
                  <Button href="/transactions#new" icon="plus">
                    Thêm giao dịch
                  </Button>
                }
              />
            }
          />
          {txPage.total > recentRows.length ? (
            <div className="acc-tx-footer">
              <span>
                Hiển thị {recentRows.length} giao dịch gần nhất trong tổng số{" "}
                {txPage.total.toLocaleString("vi-VN")} giao dịch.
              </span>
              <Link href={allTxHref} className="acc-wallet-link">
                <span>Mở toàn bộ danh sách</span>
              </Link>
            </div>
          ) : null}
        </PaperCard>
      </section>

      <div className="acc-detail-bottom" id="edit-wallet">
        <PaperCard className="acc-edit-card" ariaLabel="Chỉnh sửa thông tin ví">
          <SectionHeading title="Chỉnh sửa ví" />
          <AccountEditForm account={account} />
        </PaperCard>

        <PaperCard className="acc-archive-card" ariaLabel="Lưu trữ ví">
          <SectionHeading title="Lưu trữ tài khoản" />
          <AccountArchiveControl account={account} />
        </PaperCard>
      </div>
    </div>
  );
}
