import { PaperCard, Skeleton } from "@/core/ui/kit";
import "../subscriptions.css";

export default function SubscriptionDetailLoading() {
  return (
    <div className="sub-page" aria-busy="true" aria-label="Đang tải chi tiết giao dịch định kỳ">
      <Skeleton width="150px" height="14px" />
      <Skeleton width="240px" height="32px" shape="block" />
      <div className="sub-detail-top" aria-hidden="true">
        <PaperCard className="sub-skeleton-card">
          <Skeleton shape="circle" />
          <Skeleton width="180px" height="34px" shape="block" />
          <Skeleton width="80%" />
        </PaperCard>
        <PaperCard className="sub-skeleton-card">
          <Skeleton width="55%" height="20px" />
          <Skeleton width="100%" height="96px" shape="block" />
        </PaperCard>
      </div>
      <PaperCard className="sub-skeleton-card" aria-hidden="true">
        <Skeleton width="100%" height="200px" shape="block" />
      </PaperCard>
    </div>
  );
}
