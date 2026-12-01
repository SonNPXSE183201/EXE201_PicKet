import { PaperCard, Skeleton } from "@/core/ui/kit";
import "./reconcile.css";

export default function ReconcileLoading() {
  return (
    <div className="rec-page" aria-busy="true" aria-label="Đang tải dữ liệu đối soát">
      <div className="rec-top-grid" aria-hidden="true">
        <PaperCard className="uk-loading-card">
          <Skeleton width="150px" />
          <Skeleton width="220px" height="36px" shape="block" />
          <Skeleton shape="block" height="96px" />
        </PaperCard>
        <PaperCard className="uk-loading-card">
          <Skeleton width="180px" />
          <Skeleton shape="block" height="46px" />
          <Skeleton shape="block" height="46px" />
          <Skeleton shape="block" height="46px" />
        </PaperCard>
      </div>
      <PaperCard className="uk-loading-card" ariaLabel="Đang tải giao dịch trong ví">
        <Skeleton width="210px" />
        <Skeleton shape="block" height="52px" />
        <Skeleton shape="block" height="52px" />
      </PaperCard>
    </div>
  );
}
