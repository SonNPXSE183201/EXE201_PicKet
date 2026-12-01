import Image from "next/image";

import { requireApiSession } from "@/core/auth/require-api-session";
import { Badge, Button, PageHeader, PaperCard, SectionHeading } from "@/core/ui/kit";

import { MutationError } from "../../finance-ui";
import { CreateAccountForm } from "../accounts-client";
import "../accounts.css";

interface PageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function NewAccountPage({ searchParams }: PageProps) {
  const [, { error }] = await Promise.all([requireApiSession(), searchParams]);

  return (
    <div className="acc-page">
      <PageHeader
        eyebrow="Ví & tài khoản"
        title="Thêm ví mới"
        subtitle="Theo dõi riêng từng nguồn tiền mặt, tài khoản ngân hàng hoặc ví điện tử."
        actions={
          <Button href="/accounts" variant="secondary" icon="arrowLeft">
            Về danh sách ví
          </Button>
        }
      />

      <MutationError visible={Boolean(error)} />

      <div className="acc-new-layout">
        <CreateAccountForm cancelHref="/accounts" />

        <PaperCard className="acc-aside-card" serrated ariaLabel="Hướng dẫn tạo ví">
          <div className="acc-aside-art-wrap">
            <Image
              src="/paper/picket-money-bloom-v2.png"
              alt=""
              width={88}
              height={88}
              className="acc-aside-art"
            />
          </div>
          <SectionHeading title="Mẹo thiết lập ví" />
          <p className="acc-aside-copy">
            Nhập đúng số dư hiện có khi bắt đầu để số dư ứng dụng khớp với tiền mặt hoặc sao kê ngân hàng.
          </p>
          <ul className="acc-aside-list">
            <li>Các ví khác loại tiền tệ được tổng hợp riêng biệt.</li>
            <li>Bạn có thể đối soát số dư bất cứ lúc nào sau khi tạo.</li>
            <li>Khi không dùng nữa, hãy lưu trữ để vẫn giữ nguyên lịch sử giao dịch.</li>
          </ul>
          <Badge status="success">Đồng bộ với ứng dụng di động</Badge>
        </PaperCard>
      </div>
    </div>
  );
}
