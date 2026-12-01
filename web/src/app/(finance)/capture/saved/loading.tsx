import { PaperCard, Skeleton } from "@/core/ui/kit";
import "../capture.css";

export default function CaptureSavedLoading() {
  return (
    <div className="capture-page" aria-busy="true" aria-label="Đang tải hóa đơn vừa lưu">
      <Skeleton width="150px" height="14px" />
      <Skeleton width="220px" height="32px" shape="block" />
      <div className="capture-saved-grid" aria-hidden="true">
        <PaperCard className="capture-saved-skeleton">
          <Skeleton width="160px" height="20px" />
          <Skeleton width="100%" height="320px" shape="block" />
        </PaperCard>
        <PaperCard className="capture-saved-skeleton">
          <Skeleton width="72px" height="72px" shape="circle" />
          <Skeleton width="65%" height="26px" />
          <Skeleton width="45%" height="34px" shape="block" />
          <Skeleton width="100%" height="90px" shape="block" />
        </PaperCard>
      </div>
    </div>
  );
}
