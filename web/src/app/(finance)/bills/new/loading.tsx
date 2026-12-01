import { PaperCard, Skeleton } from "@/core/ui/kit";
import "../bills.css";

export default function NewBillLoading() {
  return (
    <div className="bills-page" aria-busy="true" aria-label="Đang tải biểu mẫu kỳ thanh toán">
      <Skeleton width="140px" height="14px" />
      <Skeleton width="240px" height="32px" shape="block" />
      <div className="bill-new-layout" aria-hidden="true">
        <PaperCard className="bill-skeleton-card">
          <Skeleton width="50%" height="22px" />
          <Skeleton width="100%" height="46px" shape="block" />
          <Skeleton width="100%" height="46px" shape="block" />
        </PaperCard>
        <PaperCard className="bill-skeleton-card">
          <Skeleton width="60%" height="20px" />
          <Skeleton width="90%" />
        </PaperCard>
      </div>
    </div>
  );
}
