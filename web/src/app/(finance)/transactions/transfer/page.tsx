import { requireApiSession } from "@/core/auth/require-api-session";
import { Notice, PageHeader, Button } from "@/core/ui/kit";
import "./../transactions.css";
import { TransferForm } from "./transfer-form";

export default async function TransferPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { accessToken, api } = await requireApiSession();
  const { accounts } = await api.listAccounts(accessToken);
  const activeAccounts = accounts.filter((account) => !account.archived);
  const { error } = await searchParams;

  return (
    <div className="tx-page tx-operation-page">
      <PageHeader
        eyebrow="Thao tác giao dịch"
        title="Chuyển tiền"
        subtitle="Chọn ví nguồn, ví nhận và xác nhận khoản chuyển."
        actions={<Button href="/transactions" variant="secondary">Về giao dịch</Button>}
      />
      {error ? (
        <Notice tone="danger" title="Chưa chuyển được tiền">
          Kiểm tra hai ví và số tiền rồi thử lại.
        </Notice>
      ) : null}
      <TransferForm accounts={activeAccounts} hasError={Boolean(error)} />
    </div>
  );
}
