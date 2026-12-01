import { PaperCard, Skeleton } from "@/core/ui/kit";
import "../accounts.css";

export default function NewAccountLoading() {
  return (
    <div className="acc-page" aria-busy="true" aria-label="Đang tải biểu mẫu thêm ví">
      <Skeleton width="140px" height="14px" />
      <Skeleton width="220px" height="32px" shape="block" />
      <div className="acc-new-layout" aria-hidden="true">
        <PaperCard className="acc-skeleton-card">
          <Skeleton width="55%" height="22px" />
          <Skeleton width="100%" height="92px" shape="block" />
          <Skeleton width="100%" height="46px" shape="block" />
          <Skeleton width="100%" height="46px" shape="block" />
        </PaperCard>
        <PaperCard className="acc-skeleton-card">
          <Skeleton width="88px" height="88px" shape="circle" />
          <Skeleton width="60%" />
          <Skeleton width="90%" />
          <Skeleton width="80%" />
        </PaperCard>
      </div>
    </div>
  );
}
