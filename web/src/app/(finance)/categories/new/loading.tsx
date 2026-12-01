import { PaperCard, Skeleton } from "@/core/ui/kit";
import "../categories.css";

export default function NewCategoryLoading() {
  return (
    <div className="cat-page" aria-busy="true" aria-label="Đang tải biểu mẫu danh mục">
      <Skeleton width="150px" height="14px" />
      <Skeleton width="220px" height="32px" shape="block" />
      <PaperCard className="cat-skeleton-card" aria-hidden="true">
        <Skeleton width="45%" height="22px" />
        <Skeleton width="100%" height="46px" shape="block" />
        <Skeleton width="100%" height="140px" shape="block" />
        <Skeleton width="240px" height="40px" shape="block" />
      </PaperCard>
    </div>
  );
}
