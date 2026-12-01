import { requireApiSession } from "@/core/auth/require-api-session";
import { vietnamDate } from "@/core/finance/overview";
import { Button, IconTile, PageHeader, PaperCard } from "@/core/ui/kit";

import { MutationError } from "../../finance-ui";
import { SubscriptionForm } from "../subscriptions-client";
import "../subscriptions.css";

interface PageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function NewSubscriptionPage({ searchParams }: PageProps) {
  const { accessToken, api } = await requireApiSession();
  const [{ accounts }, { categories }, { error }] = await Promise.all([
    api.listAccounts(accessToken),
    api.listCategories(accessToken),
    searchParams,
  ]);
  const todayYmd = vietnamDate(new Date().toISOString());

  return (
    <div className="sub-page">
      <PageHeader
        eyebrow="Giao dịch định kỳ"
        title="Thêm khoản định kỳ"
        subtitle="Lên lịch cho các khoản thuê bao, tiền nhà hoặc hóa đơn lặp lại để PicKet nhắc trước khi đến hạn."
        actions={
          <Button href="/subscriptions" variant="secondary" icon="arrowLeft">
            Về danh sách
          </Button>
        }
      />

      <MutationError visible={Boolean(error)} />

      <PaperCard className="sub-create-card" ariaLabel="Biểu mẫu thêm khoản định kỳ">
        <div className="sub-card-head">
          <div className="sub-card-head-left">
            <IconTile icon="calendar" tone="peach" />
            <div>
              <h2>Thông tin lịch định kỳ</h2>
              <p>Điền số tiền, chu kỳ và ngày đến hạn tiếp theo.</p>
            </div>
          </div>
        </div>

        <SubscriptionForm
          mode="create"
          accounts={accounts.filter((a) => !a.archived && !a.deletedAt)}
          categories={categories.filter((c) => !c.deletedAt)}
          todayYmd={todayYmd}
          cancelHref="/subscriptions"
        />
      </PaperCard>
    </div>
  );
}
