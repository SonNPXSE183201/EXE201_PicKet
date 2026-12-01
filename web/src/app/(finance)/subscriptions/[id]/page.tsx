import Link from "next/link";
import { notFound } from "next/navigation";
import { formatVnd } from "@picket/domain";

import { requireApiSession } from "@/core/auth/require-api-session";
import { vietnamDate } from "@/core/finance/overview";
import {
  Badge,
  Button,
  IconTile,
  PageHeader,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";

import { MutationError } from "../../finance-ui";
import {
  CADENCE_LABELS,
  dueStatusInfo,
  formatVietnamShortDate,
  pickSubscriptionIcon,
  upcomingDueDates,
} from "../subscription-helpers";
import {
  SubscriptionForm,
  SubscriptionStatusActions,
} from "../subscriptions-client";
import "../subscriptions.css";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function SubscriptionDetailPage({
  params,
  searchParams,
}: PageProps) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const { accessToken, api } = await requireApiSession();
  const [{ subscriptions }, { accounts }, { categories }] = await Promise.all([
    api.listSubscriptions(accessToken),
    api.listAccounts(accessToken),
    api.listCategories(accessToken),
  ]);

  const subscription = subscriptions.find(
    (item) => item.id === id && !item.deletedAt,
  );
  if (!subscription) notFound();

  const todayYmd = vietnamDate(new Date().toISOString());
  const status = dueStatusInfo(subscription, todayYmd);
  const wallet = accounts.find((a) => a.id === subscription.walletId) ?? null;
  const category =
    categories.find((c) => c.id === subscription.categoryId) ?? null;
  const upcoming = upcomingDueDates(
    subscription.nextDueAt,
    subscription.cadence,
    subscription.cycleMonths,
    3,
  );

  const relatedTxParams = new URLSearchParams();
  if (wallet) {
    relatedTxParams.set("wallet", wallet.id);
    relatedTxParams.set("account", wallet.id);
  }
  if (category) {
    relatedTxParams.set("category", category.id);
  }
  const relatedTxHref = relatedTxParams.size
    ? `/transactions?${relatedTxParams.toString()}`
    : "/transactions";

  return (
    <div className="sub-page">
      <PageHeader
        eyebrow="Giao dịch định kỳ"
        title={subscription.title}
        subtitle="Xem kỳ thanh toán sắp tới, tạm dừng hoặc cập nhật thông tin khoản định kỳ."
        actions={
          <Button href="/subscriptions" variant="secondary" icon="arrowLeft">
            Về danh sách
          </Button>
        }
      />

      <MutationError visible={Boolean(error)} />

      <div className="sub-detail-top">
        <PaperCard className="sub-detail-hero" serrated ariaLabel="Tổng quan khoản định kỳ">
          <div className="sub-detail-hero-head">
            <IconTile
              icon={pickSubscriptionIcon(subscription.title)}
              tone="lilac"
            />
            <div>
              <p className="sub-hero-label">
                {CADENCE_LABELS[subscription.cadence]}
                {subscription.cadence === "custom"
                  ? ` · ${subscription.cycleMonths} tháng/kỳ`
                  : ""}
              </p>
              <strong className="sub-hero-amount">
                {formatVnd(subscription.amount)}
              </strong>
            </div>
          </div>

          <div className="sub-hero-badges">
            <Badge status={status.status}>{status.label}</Badge>
            <Badge status="neutral">
              Kỳ tiếp theo: {formatVietnamShortDate(subscription.nextDueAt)}
            </Badge>
            <Badge status="neutral">
              Nhắc trước {subscription.alertDays} ngày
            </Badge>
          </div>

          <dl className="sub-detail-meta">
            <div>
              <dt>Ví thanh toán</dt>
              <dd>
                {wallet ? (
                  <Link href={`/accounts/${wallet.id}`} className="sub-inline-link">
                    {wallet.name}
                  </Link>
                ) : (
                  "Chưa chọn ví"
                )}
              </dd>
            </div>
            <div>
              <dt>Danh mục</dt>
              <dd>
                {category ? (
                  <Link href={`/categories/${category.id}`} className="sub-inline-link">
                    {category.name}
                  </Link>
                ) : (
                  "Chưa phân loại"
                )}
              </dd>
            </div>
            {subscription.note ? (
              <div className="sub-detail-meta-wide">
                <dt>Ghi chú</dt>
                <dd>{subscription.note}</dd>
              </div>
            ) : null}
          </dl>

          <SubscriptionStatusActions subscription={subscription} />
        </PaperCard>

        <PaperCard className="sub-schedule-preview" ariaLabel="Lịch dự kiến các kỳ tới">
          <SectionHeading title="Các kỳ dự kiến" />
          <p className="sub-preview-note">
            Tính từ kỳ tiếp theo theo chu kỳ {CADENCE_LABELS[subscription.cadence].toLowerCase()}.
          </p>
          <ol className="sub-upcoming-list">
            {upcoming.map((ymd, index) => (
              <li key={ymd} className="sub-upcoming-item">
                <span>{index === 0 ? "Kỳ kế tiếp" : `Kỳ +${index}`}</span>
                <strong>{formatVietnamShortDate(ymd)}</strong>
                <span>{formatVnd(subscription.amount)}</span>
              </li>
            ))}
          </ol>
          <p className="sub-preview-hint">
            Lịch sử từng kỳ đã trừ chưa có bảng riêng trên máy chủ. Bạn có thể xem các giao dịch đã ghi nhận theo ví hoặc danh mục liên quan.
          </p>
          <Button href={relatedTxHref} variant="secondary" size="sm" icon="arrowRight">
            Xem giao dịch liên quan
          </Button>
        </PaperCard>
      </div>

      <PaperCard className="sub-edit-card" ariaLabel={`Chỉnh sửa ${subscription.title}`}>
        <div className="sub-card-head">
          <div className="sub-card-head-left">
            <IconTile icon="calendar" tone="peach" />
            <div>
              <h2>Chỉnh sửa khoản định kỳ</h2>
              <p>Cập nhật số tiền, chu kỳ, ví thanh toán hoặc trạng thái hoạt động.</p>
            </div>
          </div>
        </div>

        <SubscriptionForm
          mode="edit"
          defaults={subscription}
          accounts={accounts.filter((a) => !a.deletedAt)}
          categories={categories.filter((c) => !c.deletedAt)}
          todayYmd={todayYmd}
          cancelHref="/subscriptions"
        />
      </PaperCard>
    </div>
  );
}
