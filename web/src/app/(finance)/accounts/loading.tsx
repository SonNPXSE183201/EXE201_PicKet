import { PaperCard, Skeleton } from "@/core/ui/kit";
import "./accounts.css";

export default function AccountsLoading() {
  return (
    <div className="acc-page" aria-busy="true" aria-label="Đang tải danh sách ví">
      <PaperCard className="uk-loading-card">
        <Skeleton width="130px" />
        <Skeleton width="240px" height="36px" shape="block" />
        <Skeleton width="160px" />
      </PaperCard>
      <div className="acc-skeleton-grid" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <PaperCard className="acc-skeleton-card" key={index}>
            <Skeleton shape="circle" />
            <Skeleton width="65%" />
            <Skeleton width="85%" height="28px" shape="block" />
            <Skeleton width="50%" />
          </PaperCard>
        ))}
      </div>
    </div>
  );
}
