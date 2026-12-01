import { PaperCard, Skeleton } from "@/core/ui/kit";
import "../accounts.css";

export default function AccountDetailLoading() {
  return (
    <div className="acc-page" aria-busy="true" aria-label="Đang tải chi tiết ví">
      <Skeleton width="120px" height="14px" />
      <Skeleton width="240px" height="34px" shape="block" />
      <div className="acc-detail-top" aria-hidden="true">
        <PaperCard className="acc-skeleton-card">
          <Skeleton shape="circle" />
          <Skeleton width="200px" height="36px" shape="block" />
          <Skeleton width="150px" />
        </PaperCard>
        <PaperCard className="acc-skeleton-card">
          <Skeleton width="55%" height="20px" />
          <Skeleton width="100%" height="46px" shape="block" />
          <Skeleton width="140px" height="40px" shape="block" />
        </PaperCard>
      </div>
      <PaperCard className="acc-skeleton-card" aria-hidden="true">
        <Skeleton width="180px" height="22px" />
        <Skeleton width="100%" height="180px" shape="block" />
      </PaperCard>
    </div>
  );
}
