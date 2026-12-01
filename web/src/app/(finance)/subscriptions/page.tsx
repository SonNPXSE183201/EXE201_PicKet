import { formatVnd } from "@picket/domain";

import { requireApiSession } from "@/core/auth/require-api-session";
import { vietnamDate } from "@/core/finance/overview";
import { Button, KpiCard, PageHeader } from "@/core/ui/kit";

import { MutationError } from "../finance-ui";
import { summarizeSubscriptions } from "./subscription-helpers";
import {
  SubscriptionsFlashNotice,
  SubscriptionsManager,
} from "./subscriptions-client";
import "./subscriptions.css";

interface PageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function SubscriptionsPage({ searchParams }: PageProps) {
  const { accessToken, api } = await requireApiSession();
  const [{ subscriptions }, { accounts }, { categories }] = await Promise.all([
    api.listSubscriptions(accessToken),
    api.listAccounts(accessToken),
    api.listCategories(accessToken),
  ]);
  const { error } = await searchParams;

  const todayYmd = vietnamDate(new Date().toISOString());
  const monthLabel = `Tháng ${Number(todayYmd.slice(5, 7))} · ${todayYmd.slice(0, 4)}`;
  const summary = summarizeSubscriptions(subscriptions, todayYmd);

  return (
    <div className="sub-page">
      <PageHeader
        eyebrow={monthLabel}
        title="Giao dịch định kỳ"
        subtitle="Theo dõi các khoản thuê bao, hóa đơn lặp lại và nhắc nhở sắp đến hạn."
        actions={
          <Button href="/subscriptions/new" icon="plus">
            Thêm giao dịch định kỳ
          </Button>
        }
      />

      <MutationError visible={Boolean(error)} />
      <SubscriptionsFlashNotice hasError={Boolean(error)} />

      <section className="sub-kpi-grid" aria-label="Tổng quan định kỳ">
        <KpiCard
          label="Tổng dự kiến"
          value={formatVnd(summary.next30Amount)}
          helper={`${summary.next30Count} khoản trong 30 ngày tới`}
          icon="calendar"
          tone="blue"
        />
        <KpiCard
          label="Đến hạn trong tuần"
          value={formatVnd(summary.next7Amount)}
          helper={`${summary.next7Count} khoản cần chú ý`}
          icon="bell"
          tone="peach"
          delta={summary.next7Count > 0 ? "expense" : "neutral"}
        />
        <KpiCard
          label="Đang hoạt động"
          value={`${summary.activeCount} khoản`}
          helper="Lặp theo tuần, tháng hoặc năm"
          icon="check"
          tone="mint"
          delta="income"
        />
      </section>

      <SubscriptionsManager
        subscriptions={subscriptions}
        accounts={accounts}
        categories={categories}
        todayYmd={todayYmd}
      />
    </div>
  );
}
