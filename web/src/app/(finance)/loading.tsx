import { PaperCard, Skeleton } from "@/core/ui/kit";

export default function Loading() {
  return (
    <PaperCard className="uk-loading-card" ariaLabel="Đang tải dữ liệu của bạn">
      <div className="uk-loading-heading" role="status" aria-busy="true">
        <span className="sr-only">Đang tải dữ liệu của bạn…</span>
        <Skeleton shape="circle" />
        <div>
          <Skeleton width="190px" />
          <Skeleton width="140px" />
        </div>
      </div>
      <Skeleton shape="block" height="82px" />
      <div className="uk-loading-lines" aria-hidden="true">
        <Skeleton width="92%" />
        <Skeleton width="68%" />
      </div>
    </PaperCard>
  );
}
