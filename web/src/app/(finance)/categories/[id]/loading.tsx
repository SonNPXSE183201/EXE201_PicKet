import { PaperCard, Skeleton } from "@/core/ui/kit";
import "../categories.css";

export default function CategoryDetailLoading() {
  return (
    <div className="cat-page" aria-busy="true" aria-label="Đang tải chi tiết danh mục">
      <Skeleton width="150px" height="14px" />
      <Skeleton width="220px" height="32px" shape="block" />
      <PaperCard className="cat-skeleton-card" aria-hidden="true">
        <Skeleton shape="circle" />
        <Skeleton width="45%" height="24px" />
        <Skeleton width="30%" />
      </PaperCard>
      <PaperCard className="cat-skeleton-card" aria-hidden="true">
        <Skeleton width="100%" height="180px" shape="block" />
      </PaperCard>
    </div>
  );
}
