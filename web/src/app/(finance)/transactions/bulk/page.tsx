import { requireApiSession } from "@/core/auth/require-api-session";
import { loadAllTransactions } from "@/core/finance/load-transactions";
import { Button, PageHeader } from "@/core/ui/kit";
import { BulkArchive } from "./bulk-form";
import "../transactions.css";
export default async function BulkPage() {
  const { api, accessToken } = await requireApiSession();
  const rows = await loadAllTransactions(api, accessToken);
  return (
    <div className="tx-page tx-bulk-page">
      <PageHeader
        eyebrow="Quản lý giao dịch"
        title="Quản lý nhiều giao dịch"
        subtitle="Chọn tối đa 100 giao dịch để lưu trữ. Mỗi khoản được kiểm tra phiên bản và có kết quả riêng."
        actions={<Button href="/transactions" variant="secondary">Về giao dịch</Button>}
      />
      <BulkArchive rows={rows.filter((r) => !r.deletedAt)} />
    </div>
  );
}
