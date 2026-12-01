import Image from "next/image";

import { requireApiSession } from "@/core/auth/require-api-session";
import { loadWalletBalances, requestWalletBalances } from "@/core/finance/load-window";
import { Badge, Button, PageHeader, PaperCard } from "@/core/ui/kit";

import { MutationError } from "../finance-ui";
import {
  AccountsFlashNotice,
  CreateAccountForm,
  WalletGridSection,
} from "./accounts-client";
import {
  formatCurrencyAmount,
  summarizeWalletTotals,
} from "./wallet-helpers";
import "./accounts.css";

interface PageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function AccountsPage({ searchParams }: PageProps) {
  const { accessToken, api } = await requireApiSession();
  const balanceRequest = requestWalletBalances(api, accessToken);
  const { accounts } = await api.listAccounts(accessToken);
  const balances = await loadWalletBalances(api, accessToken, accounts, balanceRequest);
  const { error } = await searchParams;

  const totals = summarizeWalletTotals(accounts, balances);
  const primaryTotal = totals[0];
  const secondaryTotals = totals.slice(1);
  const activeWalletCount = accounts.filter((a) => !a.archived && !a.deletedAt).length;

  return (
    <div className="acc-page">
      <PageHeader
        eyebrow="Tài sản cá nhân"
        title="Ví & tài khoản"
        subtitle="Quản lý số dư tiền mặt, ngân hàng và ví điện tử. Số dư được tính từ các giao dịch đang hoạt động."
        actions={
          <>
            <Button href="/reconcile" variant="secondary" icon="check">
              Đối soát ví
            </Button>
            <Button href="#new-account" icon="plus">
              Thêm ví
            </Button>
          </>
        }
      />

      <MutationError visible={Boolean(error)} />
      <AccountsFlashNotice hasError={Boolean(error)} />

      <PaperCard className="acc-hero" serrated ariaLabel="Tổng số dư">
        <div className="acc-hero-copy">
          <p className="acc-hero-label">
            Tổng số dư{primaryTotal ? ` · ${primaryTotal.currencyCode}` : ""}
          </p>
          <strong className="acc-hero-amount">
            {primaryTotal
              ? formatCurrencyAmount(primaryTotal.total, primaryTotal.currencyCode)
              : formatCurrencyAmount(0, "VND")}
          </strong>
          <div className="acc-hero-meta">
            <Badge status="success">
              {activeWalletCount} ví đang hoạt động
            </Badge>
            {secondaryTotals.map((entry) => (
              <Badge status="neutral" key={entry.currencyCode}>
                {entry.currencyCode}: {formatCurrencyAmount(entry.total, entry.currencyCode)}
              </Badge>
            ))}
          </div>
          {secondaryTotals.length > 0 ? (
            <p className="acc-hero-note">
              Các ví khác tiền tệ được hiển thị riêng, không cộng gộp hoặc tự quy đổi.
            </p>
          ) : null}
        </div>
        <Image
          src="/paper/picket-money-bloom-v2.png"
          alt=""
          width={112}
          height={112}
          priority
          className="acc-hero-art"
        />
      </PaperCard>

      <WalletGridSection accounts={accounts} balances={balances} />

      <CreateAccountForm />
    </div>
  );
}
