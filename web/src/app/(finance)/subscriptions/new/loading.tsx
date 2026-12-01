import { PaperCard, Skeleton } from "@/core/ui/kit";
import "../subscriptions.css";

export default function NewSubscriptionLoading() {
  return (
    <div className="sub-page" aria-busy="true" aria-label="Đang tải biểu mẫu giao dịch định kỳ">
      <Skeleton width="150px" height="14px" />
      <Skeleton width="240px" height="32px" shape="block" />
      <PaperCard className="sub-skeleton-card" aria-hidden="true">
        <Skeleton width="50%" height="22px" />
        <Skeleton width="100%" height="46px" shape="block" />
        <Skeleton width="100%" height="46px" shape="block" />
        <Skeleton width="100%" height="88px" shape="block" />
      </PaperCard>
    </div>
  );
}
