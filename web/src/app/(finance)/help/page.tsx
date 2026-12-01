import { Button, IconTile, PageHeader, PaperCard, SectionHeading } from "@/core/ui/kit";
import "./help.css";

const topics = [
  { title: "Dữ liệu trên web", icon: "shield", tone: "lilac" as const, body: "Web dùng tài khoản để lưu và đồng bộ dữ liệu. Chỉ đăng nhập trên thiết bị bạn tin cậy và đăng xuất khi dùng máy chung. Không chia sẻ mật khẩu hoặc đường dẫn đặt lại mật khẩu.", action: <Button href="/data" variant="secondary">Sao lưu & dữ liệu</Button> },
  { title: "Camera và ảnh hóa đơn", icon: "camera", tone: "peach" as const, body: "Trình duyệt chỉ mở camera hoặc tệp ảnh khi bạn chủ động chọn. Ảnh gửi lên cloud cần được bạn đồng ý; hãy che thông tin không cần thiết trên hóa đơn trước khi tải lên." },
  { title: "Tính năng dành riêng cho Android", icon: "person", tone: "blue" as const, body: "Nhận diện hóa đơn trực tiếp bằng ML Kit, nhắc việc nền của hệ điều hành, khóa sinh trắc học và cập nhật APK thuộc ứng dụng Android. Trên web, bạn dùng nhắc việc trong ứng dụng, OCR cloud có sự đồng ý và phiên đăng nhập của trình duyệt. Không cần cấp quyền cài APK cho trình duyệt.", action: <Button href="/notifications" variant="secondary">Xem nhắc việc</Button> },
  { title: "Khi kết nối không ổn định", icon: "transfer", tone: "mint" as const, body: "Không tải lại trang khi đang lưu một thay đổi quan trọng. Nếu báo xung đột, hãy mở lại bản mới nhất trước khi sửa để không ghi đè dữ liệu từ thiết bị khác. Bạn có thể dùng ứng dụng Android ở chế độ riêng trên thiết bị khi cần ghi chép không có mạng.", action: <Button href="/sync-conflicts" variant="ghost">Cách xử lý xung đột</Button> },
];

export default function HelpPage() {
  return (
    <div className="help-page">
      <PageHeader title="Quyền riêng tư & trợ giúp" subtitle="Thông tin giúp bạn sử dụng PicKet an tâm trên web và Android." />
      <div className="help-grid">
        {topics.map((topic) => <PaperCard className="help-card" key={topic.title}><div className="help-card-heading"><IconTile icon={topic.icon} tone={topic.tone} /><SectionHeading title={topic.title} /></div><p>{topic.body}</p>{topic.action ?? null}</PaperCard>)}
      </div>
    </div>
  );
}
