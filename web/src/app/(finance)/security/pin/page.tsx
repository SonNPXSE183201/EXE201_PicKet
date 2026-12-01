import { PageHeader, PaperCard } from "@/core/ui/kit";
import { requireApiSession } from "@/core/auth/require-api-session";
import { PinManager } from "@/features/auth/components/pin-form";
import { hasPinDevice } from "@/features/auth/pin-device";
import "@/features/auth/paper-auth.css";
import "./pin.css";

export default async function PinSettings() {
  await requireApiSession();
  const hasDevicePin = await hasPinDevice();
  return (
    <div className="pin-page">
      <PageHeader eyebrow="Bảo mật" title="Đăng nhập nhanh bằng PIN" subtitle="Mở lại PicKet bằng PIN 6 số trên trình duyệt này." />
      <PaperCard className="pin-settings-card pa-root is-inline">
        <PinManager enabled={hasDevicePin} />
        {!hasDevicePin ? <ol className="pa-steps"><li><b>Đặt PIN 6 số</b> và nhập lại để xác nhận.</li><li>PicKet <b>khóa phiên hiện tại</b> và chuyển sang màn mở khóa.</li><li>Lần sau, chọn <b>Mở khóa nhanh bằng PIN</b> ở trang đăng nhập (hiệu lực 30 ngày).</li></ol> : null}
        <p className="pa-meta pin-note">Bật hoặc đổi PIN cần đăng nhập bằng mật khẩu trong 10 phút gần đây. Chỉ bật trên máy tính riêng; đăng xuất sẽ thu hồi PIN của trình duyệt này.</p>
      </PaperCard>
    </div>
  );
}
