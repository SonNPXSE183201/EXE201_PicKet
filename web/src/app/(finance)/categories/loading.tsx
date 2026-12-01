import { PaperCard, Skeleton } from "@/core/ui/kit";
import "./categories.css";

export default function CategoriesLoading() {
  return (
    <div className="cat-page" aria-busy="true" aria-label="Đang tải danh mục">
      <div className="cat-tiles-grid" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
          <PaperCard className="uk-loading-card" key={index}>
            <Skeleton shape="circle" />
            <Skeleton width="70%" />
            <Skeleton width="50%" />
          </PaperCard>
        ))}
      </div>
    </div>
  );
}
