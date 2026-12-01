import { Button, IconTile, Notice, PageHeader, PaperCard, SectionHeading } from "@/core/ui/kit";
import "./sync-conflicts.css";

export default function SyncConflicts() {
  return (
    <div className="sc-page">
      <PageHeader title="Kiểm tra đồng bộ" subtitle="Giữ dữ liệu mới nhất khi dùng PicKet trên nhiều thiết bị." />
      <Notice tone="warning">Nếu một thay đổi bị từ chối, hãy tải bản ghi mới nhất trước khi thử lại.</Notice>
      <PaperCard className="sc-guidance-card">
        <div className="sc-heading"><IconTile icon="transfer" tone="blue" /><SectionHeading title="Khi một thay đổi bị từ chối" /></div>
        <p>Web không tự ghi đè phiên bản mới từ điện thoại. Mở lại bản ghi để lấy dữ liệu mới nhất, đối chiếu nội dung bạn định sửa rồi lưu lại. Không tạo lại giao dịch nếu chưa biết yêu cầu trước đã thành công hay chưa.</p>
        <nav className="sc-actions" aria-label="Mở các mục cần kiểm tra">
          <Button href="/transactions" variant="secondary" icon="receipt">Kiểm tra giao dịch</Button>
          <Button href="/review-inbox" variant="secondary" icon="alert">Kiểm tra nghi trùng</Button>
          <Button href="/reconcile" variant="secondary" icon="wallet">Tiếp tục đối soát</Button>
        </nav>
        <div className="sc-footnote"><IconTile icon="person" tone="lilac" /><p>Các thay đổi offline đang chờ trong ứng dụng Android phải được xử lý trên điện thoại đó. Trang web không hiển thị hoặc xóa hàng đợi riêng của điện thoại.</p></div>
      </PaperCard>
    </div>
  );
}
