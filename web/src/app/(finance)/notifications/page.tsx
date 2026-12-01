import { Notice, PageHeader } from "@/core/ui/kit";
import { loadNotificationFeed } from "@/core/finance/load-notification-feed";
import { NotificationFeed } from "./notification-feed";
import "./notifications.css";

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ owner, rows, hasPartialData }, params] = await Promise.all([loadNotificationFeed(), searchParams]);
  const requestedId = params.notificationId;
  const selectedId = Array.isArray(requestedId) ? requestedId[0] ?? null : requestedId ?? null;
  return (
    <div className="nt-page">
      <PageHeader title="Thông báo" subtitle="Nhắc nhở, cập nhật và hoạt động gần đây trong tài khoản." />
      {hasPartialData ? <Notice tone="warning">Chưa tải được một phần thông tin hệ thống hoặc đối tác. Các nhắc việc hiện có vẫn hiển thị bên dưới.</Notice> : null}
      <div className="nt-section-intro"><p className="uk-eyebrow">Hộp thư của bạn</p><h2>Thông báo mới nhất</h2><p>Bạn có thể mở từng thông báo để xem chi tiết.</p></div>
      <NotificationFeed rows={rows} owner={owner} selectedId={selectedId} />
    </div>
  );
}
