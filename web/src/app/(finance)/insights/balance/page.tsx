import { formatVnd } from "@picket/domain";
import Link from "next/link";
import { requireApiSession } from "@/core/auth/require-api-session";
import {
  loadTransactionsInRange,
  loadWalletBalances,
  requestWalletBalances,
} from "@/core/finance/load-window";
import { vietnamDate } from "@/core/finance/overview";
import {
  Badge,
  Button,
  EmptyState,
  IconTile,
  PageHeader,
  PaperCard,
  SegmentedControl,
} from "@/core/ui/kit";
import { addCalendarDays, vietnamDayStart } from "../weekly/weekly-data";
import {
  BALANCE_WINDOWS,
  reconstructBalanceHistory,
  resolveBalanceDays,
} from "./balance-data";
import "./balance.css";

type SearchParams = { days?: string };

export default async function BalanceObservationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { api, accessToken } = await requireApiSession();
  const balanceRequest = requestWalletBalances(api, accessToken);
  const query = await searchParams;
  const days = resolveBalanceDays(query.days);
  const today = vietnamDate(new Date().toISOString());
  const startDay = addCalendarDays(today, -(days - 1));

  const [{ profile }, { accounts }, transactions] = await Promise.all([
    api.currentProfile(accessToken),
    api.listAccounts(accessToken),
    loadTransactionsInRange(api, accessToken, { from: vietnamDayStart(startDay) }),
  ]);

  const balances = await loadWalletBalances(api, accessToken, accounts, balanceRequest);
  const currency = profile?.currencyCode ?? "VND";
  const activeAccounts = accounts.filter(
    (account) => !account.archived && !account.deletedAt && account.currencyCode === currency,
  );
  const activeAccountIds = new Set(activeAccounts.map((account) => account.id));
  const currentTotalBalance = activeAccounts.reduce(
    (sum, account) => sum + (balances[account.id] ?? 0),
    0,
  );

  const money = (amount: number) =>
    currency === "VND"
      ? formatVnd(amount)
      : new Intl.NumberFormat("vi-VN", {
          style: "currency",
          currency,
        }).format(amount);

  const data = reconstructBalanceHistory({
    today,
    days,
    currentTotalBalance,
    activeAccountIds,
    transactions,
    dateInVietnam: vietnamDate,
  });

  const headline =
    data.periodChange > 0
      ? "Mỗi bước đều có ý nghĩa"
      : data.periodChange < 0
        ? "Số dư giảm trong kỳ này"
        : "Số dư ổn định qua từng ngày";

  const summaryLine =
    data.periodChange > 0
      ? `Tổng số dư đã tăng ${money(data.periodChange)} trong ${days} ngày qua.`
      : data.periodChange < 0
        ? `Tổng số dư đã giảm ${money(Math.abs(data.periodChange))} trong ${days} ngày qua.`
        : `Tổng số dư không thay đổi trong ${days} ngày qua.`;

  const insightTitle =
    data.averageDailyChange > 0
      ? "Số dư tăng đều"
      : data.averageDailyChange < 0
        ? "Số dư giảm nhẹ mỗi ngày"
        : "Số dư đi ngang";

  const insightCopy =
    data.averageDailyChange > 0
      ? `Bạn đã dành dụm trung bình ${money(data.averageDailyChange)} mỗi ngày.`
      : data.averageDailyChange < 0
        ? `Số dư giảm trung bình ${money(Math.abs(data.averageDailyChange))} mỗi ngày trong kỳ.`
        : `Chưa có biến động ròng theo ngày trong ${days} ngày qua.`;

  const percentFormatted =
    data.changePercent !== null
      ? `${data.changePercent > 0 ? "+" : data.changePercent < 0 ? "−" : ""}${Math.abs(data.changePercent).toLocaleString("vi-VN", {
          minimumFractionDigits: Math.abs(data.changePercent) % 1 === 0 ? 0 : 1,
          maximumFractionDigits: 1,
        })}%`
      : null;

  const percentBadgeStatus =
    data.changePercent === null
      ? "neutral"
      : data.changePercent > 0
        ? "success"
        : data.changePercent < 0
          ? "danger"
          : "neutral";

  const barsClass =
    days === 7 ? "bal-bars is-seven" : days === 90 ? "bal-bars is-dense" : "bal-bars";

  return (
    <div className="bal-page">
      <PageHeader
        title="Quan sát số dư"
        subtitle="Theo dõi thay đổi số dư của bạn qua thời gian."
        actions={
          <SegmentedControl label="Chọn khoảng thời gian quan sát">
            {BALANCE_WINDOWS.map((option) => (
              <Link
                key={option}
                href={`/insights/balance?days=${option}`}
                aria-current={days === option ? "true" : undefined}
              >
                {option} ngày
              </Link>
            ))}
          </SegmentedControl>
        }
      />

      {activeAccounts.length === 0 ? (
        <PaperCard>
          <EmptyState
            icon="wallet"
            title="Chưa có ví hoạt động"
            description={`Thêm một ví dùng ${currency} để PicKet theo dõi lịch sử biến động số dư mỗi ngày.`}
            action={
              <Button href="/accounts" icon="plus" size="sm">
                Quản lý ví
              </Button>
            }
          />
        </PaperCard>
      ) : (
        <>
          <div className="bal-intro">
            <p className="bal-intro-eyebrow">SỐ DƯ CỦA BẠN</p>
            <h2>{headline}</h2>
            <p>{summaryLine}</p>
          </div>

          <PaperCard className="bal-chart-card" ariaLabel="Lịch sử số dư">
            <div className="bal-chart-head">
              <h3>Lịch sử số dư</h3>
              <div className="bal-chart-head-right">
                <span className="bal-current-value">{money(data.todayBalance)}</span>
                <span className="bal-window-pill">{days} ngày</span>
              </div>
            </div>

            <figure
              className="bal-chart-figure"
              aria-label={`Biểu đồ số dư cuối ngày trong ${days} ngày qua`}
            >
              <div className={barsClass} aria-hidden="true">
                {data.points.map((point, index) => (
                  <span
                    key={point.date}
                    className={`bal-bar${index === data.points.length - 1 ? " is-latest" : ""}`}
                    style={{ height: `${point.heightPercent}%` }}
                    title={`${point.label}: ${money(point.balance)}`}
                  />
                ))}
              </div>
              <figcaption className="bal-axis">
                {data.axisLabels.map((label, index) => (
                  <span key={`${label}-${index}`}>{label}</span>
                ))}
              </figcaption>
              <ul className="sr-only">
                {data.points.map((point) => (
                  <li key={point.date}>
                    {point.label}: {money(point.balance)}
                  </li>
                ))}
              </ul>
            </figure>
          </PaperCard>

          <div className="bal-bottom-grid">
            <PaperCard className="bal-insight-card" ariaLabel="Nhận xét biến động số dư">
              <div className="bal-insight-top">
                <IconTile
                  icon={data.averageDailyChange < 0 ? "trendDown" : "trendUp"}
                  tone={data.averageDailyChange < 0 ? "peach" : "mint"}
                />
                <h3>{insightTitle}</h3>
              </div>
              <p className="bal-insight-body">{insightCopy}</p>
              <div className="bal-insight-range">
                <span>
                  Thấp nhất trong kỳ: <strong>{money(data.minBalance)}</strong>
                </span>
                <span>
                  Cao nhất trong kỳ: <strong>{money(data.maxBalance)}</strong>
                </span>
              </div>
            </PaperCard>

            <PaperCard className="bal-prev-card" ariaLabel="So sánh kỳ trước">
              <p className="bal-prev-label">Kỳ trước · {data.previousDayLabel}</p>
              <strong className="bal-prev-value">{money(data.previousPeriodBalance)}</strong>
              <div className="bal-prev-badge">
                <Badge status={percentBadgeStatus}>
                  {percentFormatted ?? (data.periodChange === 0 ? "0%" : "Kỳ trước 0 đ")}
                </Badge>
              </div>
            </PaperCard>
          </div>
        </>
      )}

      <div className="bal-nav-strip">
        <Button href="/insights" variant="secondary" size="sm" icon="chart">
          Thống kê tháng
        </Button>
        <Button href="/insights/weekly" variant="secondary" size="sm" icon="calendar">
          Tổng kết tuần
        </Button>
      </div>

      <p className="bal-foot-note">
        Số dư cuối mỗi ngày (giờ Việt Nam) được tính ngược từ số dư hiện tại của {activeAccounts.length} ví dùng {currency} trừ các giao dịch phát sinh sau ngày đó.
      </p>
    </div>
  );
}
