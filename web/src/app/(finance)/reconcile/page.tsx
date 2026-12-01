import { requireApiSession } from "@/core/auth/require-api-session";
import { loadAllTransactions } from "@/core/finance/load-transactions";
import { latestStatementDay } from "@/core/finance/reconciliation-policy";
import { Button, PageHeader } from "@/core/ui/kit";
import { ReconcileForm } from "./reconcile-form";
import "./reconcile.css";

interface PageProps {
  searchParams: Promise<{ wallet?: string }>;
}

export default async function ReconcilePage({ searchParams }: PageProps) {
  const { api, accessToken, claims } = await requireApiSession();
  const [{ accounts }, transactions, query] = await Promise.all([
    api.listAccounts(accessToken),
    loadAllTransactions(api, accessToken),
    searchParams,
  ]);
  return (
    <div className="rec-page">
      <PageHeader
        eyebrow="Ví cá nhân"
        title="Đối soát ví"
        subtitle="So số dư trong PicKet với sao kê ngân hàng hoặc tiền mặt và ghi điều chỉnh khi cần."
        actions={
          <Button href="/accounts" variant="secondary" icon="wallet">
            Ví & tài khoản
          </Button>
        }
      />
      <ReconcileForm
        accounts={accounts.filter((a) => !a.archived && !a.deletedAt)}
        transactions={transactions}
        owner={String(claims.sub)}
        requestId={crypto.randomUUID()}
        maxDate={latestStatementDay()}
        initialWalletId={query.wallet}
      />
    </div>
  );
}
