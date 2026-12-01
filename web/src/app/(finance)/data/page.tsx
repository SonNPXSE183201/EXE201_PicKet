import Link from "next/link";
import { requireApiSession } from "@/core/auth/require-api-session";
import { Button, Field, IconTile, Notice, PageHeader, PaperCard, SectionHeading } from "@/core/ui/kit";
import { SubmitButton } from "@/core/ui/submit-button";
import { deleteAccount } from "./actions";
import { RestoreForm } from "./restore-form";
import { EncryptedBackup } from "./encrypted-backup";
import { ExportJsonButton } from "./export-json-button";
import "./data.css";

interface PageProps { searchParams: Promise<{ error?: string }> }

export default async function DataPage({ searchParams }: PageProps) {
  const { error } = await searchParams;
  const { claims } = await requireApiSession();
  return (
    <div className="data-page">
      <PageHeader title="Sao lưu & dữ liệu" subtitle="Giữ dữ liệu của bạn an toàn và trong tầm kiểm soát." />
      {error === "confirmation" ? <Notice tone="danger">Nhập chính xác DELETE để xác nhận xóa tài khoản.</Notice> : null}
      {error === "delete_failed" ? <Notice tone="danger">Không thể xóa tài khoản. Đăng nhập lại rồi thử trong vòng 5 phút.</Notice> : null}

      <section className="data-section" aria-labelledby="data-backup-heading">
        <div className="data-section-heading"><div><p className="uk-eyebrow">Dữ liệu tài khoản</p><h2 id="data-backup-heading">Sao lưu & đồng bộ</h2><p>Web yêu cầu đăng nhập để đồng bộ; dữ liệu không lưu ở chế độ khách.</p></div></div>
        <EncryptedBackup owner={String(claims.sub)} />
        <Notice tone="warning">Bản sao hiện tại chỉ giữ ảnh được gắn vào giao dịch hoặc đồ dùng. Ảnh hóa đơn riêng, kết quả OCR chi tiết và bản ghi đã lưu trữ không nằm trong bản sao này. Hãy lưu riêng những ảnh quan trọng trước khi khôi phục.</Notice>
      </section>

      <div className="data-tools-grid">
        <PaperCard className="data-tool-card">
          <SectionHeading title="Export PicKet JSON" />
          <p>Bản export gồm hồ sơ tài chính, ví, giao dịch, phân bổ, ngân sách và dữ liệu kế hoạch hiện có. File không bao gồm mật khẩu hoặc access token.</p>
          <ExportJsonButton />
          <p className="data-sensitive-note">File có thể chứa dữ liệu tài chính nhạy cảm. Chỉ lưu tại thiết bị hoặc dịch vụ lưu trữ mà bạn tin cậy.</p>
          <Link className="data-text-link" href="/profile">Quay lại hồ sơ</Link>
        </PaperCard>
        <PaperCard className="data-tool-card">
          <SectionHeading title="Khôi phục backup" />
          <p>File được kiểm tra trước. Nếu dữ liệu hiện tại đã thay đổi hoặc bản ghi gặp lỗi, toàn bộ thao tác sẽ được hoàn tác.</p>
          <RestoreForm />
        </PaperCard>
      </div>

      <section className="data-delete-grid" id="delete-account" aria-labelledby="data-delete-heading">
        <PaperCard className="data-danger-card">
          <div className="data-danger-heading"><IconTile icon="alert" tone="peach" /><div><p className="uk-eyebrow">Vùng nguy hiểm</p><h2 id="data-delete-heading">Xóa tài khoản PicKet</h2></div></div>
          <p className="data-danger-copy">Hồ sơ, giao dịch, hóa đơn, ví, kế hoạch và bản sao lưu gắn với tài khoản sẽ bị xóa theo quy trình xác nhận. Thao tác không thể hoàn tác.</p>
          <div className="data-delete-actions"><Button href="#data-export-actions" variant="secondary" icon="download">Tải dữ liệu</Button></div>
          <form action={deleteAccount} className="data-delete-form">
            <div className="data-delete-scopes"><label className="uk-checkbox"><input type="checkbox" required /><span>Tôi đã tải dữ liệu cần giữ lại</span></label><label className="uk-checkbox"><input type="checkbox" required /><span>Tôi hiểu dữ liệu tài khoản sẽ bị xóa</span></label></div>
            <Field id="delete-confirmation" label="Nhập DELETE để xác nhận xóa tài khoản">
              <input autoComplete="off" name="confirmation" pattern="DELETE" required />
            </Field>
            <div><p>Cần đăng nhập lại trong vòng 5 phút để tiếp tục.</p><SubmitButton className="uk-button uk-button-danger" pendingLabel="Đang xóa tài khoản…">Xác nhận xóa</SubmitButton></div>
          </form>
        </PaperCard>
        <PaperCard className="data-support-card">
          <SectionHeading title="Cần hỗ trợ?" />
          <p>Bạn có thể liên hệ đội ngũ PicKet nếu cần trợ giúp về dữ liệu trước khi xóa tài khoản.</p>
          <Button href="/help" variant="ghost">Xem trợ giúp</Button>
        </PaperCard>
      </section>
    </div>
  );
}
