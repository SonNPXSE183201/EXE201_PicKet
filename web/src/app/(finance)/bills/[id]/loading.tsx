import { PaperCard, Skeleton } from "@/core/ui/kit";
import "../bills.css";

export default function BillDetailLoading() {
  return (
    <div className="bills-page" aria-busy="true" aria-label="Đang tải chi tiết kỳ thanh toán">
      <Skeleton width="140px" height="14px" />
      <Skeleton width="240px" height="32px" shape="block" />
      <PaperCard className="bill-skeleton-card" aria-hidden="true">
        <Skeleton shape="circle" />
        <Skeleton width="200px" height="36px" shape="block" />
        <Skeleton width="160px" />
      </PaperCard>
      <PaperCard className="bill-skeleton-card" aria-hidden="true">
        <Skeleton width="100%" height="200px" shape="block" />
      </PaperCard>
    </div>
  );
}
