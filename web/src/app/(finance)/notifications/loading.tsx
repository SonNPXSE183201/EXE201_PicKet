import { PageHeader, PaperCard, Skeleton } from "@/core/ui/kit";
import "./notifications.css";

export default function NotificationsLoading() {
  return (
    <div className="nt-page" aria-busy="true">
      <PageHeader
        title="Thông báo"
        subtitle="Đang tải hộp thư và lịch nhắc mới nhất…"
      />
      <PaperCard className="nt-settings-card">
        <Skeleton width="32%" height="20px" />
        <Skeleton shape="block" height="52px" />
        <div className="nt-category-grid">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} shape="block" height="68px" />
          ))}
        </div>
      </PaperCard>
      <PaperCard className="nt-feed-card">
        <div className="uk-loading-lines">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} shape="block" height="62px" />
          ))}
        </div>
      </PaperCard>
    </div>
  );
}
