import { PaperCard, Skeleton } from "@/core/ui/kit";
import "./subscriptions.css";

export default function SubscriptionsLoading() {
  return (
    <div className="sub-page" aria-busy="true" aria-label="Đang tải giao dịch định kỳ">
      <div className="sub-kpi-grid" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <PaperCard className="uk-loading-card" key={index}>
            <Skeleton shape="circle" />
            <Skeleton width="70%" height="28px" shape="block" />
            <Skeleton width="55%" />
          </PaperCard>
        ))}
      </div>
      <PaperCard className="uk-loading-card">
        <Skeleton width="180px" />
        <Skeleton shape="block" height="52px" />
        <Skeleton shape="block" height="52px" />
      </PaperCard>
    </div>
  );
}
