import { redirect } from "next/navigation";
import { forecastAccess } from "@picket/domain";
import { requireApiSession } from "@/core/auth/require-api-session";
import { Badge, Button, EmptyState, PageHeader, PaperCard } from "@/core/ui/kit";
import { ForecastAccessScreen } from "@/features/forecast/forecast-access-screen";
import { ForecastDetail } from "@/features/forecast/forecast-detail";
import { ForecastError } from "@/features/forecast/forecast-error";
import { loadForecast, loadForecastSettings } from "@/features/forecast/load-forecast";
import { BalancePrivacyProvider, BalanceVisibilityToggle } from "../balance-privacy";
import "./forecast-page.css";

export const metadata = { title: "Dự báo cuối tháng" };

export default async function ForecastPage() {
  const { api, accessToken } = await requireApiSession();
  const settingsRequest = loadForecastSettings(api, accessToken);
  const [{ profile }, accounts, entitlements] = await Promise.all([
    api.currentProfile(accessToken),
    api
      .listAccounts(accessToken)
      .then((value) => value.accounts)
      .catch(() => null),
    api.currentEntitlements(accessToken).catch(() => null),
  ]);
  if (!profile?.onboardingCompleted) redirect("/onboarding");
  const { settings, forecast, currency, settingsError } = await loadForecast(
    api,
    accessToken,
    profile,
    accounts,
    undefined,
    settingsRequest,
  );
  const access = forecastAccess(settings);
  const planLabel = entitlements
    ? entitlements.tier === "pro"
      ? "Gói Pro"
      : entitlements.tier === "plus"
        ? "Gói Plus"
        : "Gói Free"
    : null;

  return (
    <BalancePrivacyProvider initialHidden={profile.hideBalance}>
      <div className="fc-page fcp-page">
        <PageHeader
          eyebrow="Phân tích dòng tiền"
          title="Dự báo cuối tháng"
          subtitle={
            access === "locked"
              ? "Tính năng dành cho gói Plus và Pro — ước tính số dư cuối tháng từ ghi chép của bạn."
              : "Ước tính số dư cuối tháng và tốc độ chi tiêu dựa trên ghi chép của bạn."
          }
          actions={
            <div className="fcp-header-actions">
              {access === "full" && planLabel ? (
                <Badge status={entitlements?.tier === "pro" ? "success" : "neutral"}>
                  {planLabel}
                </Badge>
              ) : null}
              {access === "full" ? <BalanceVisibilityToggle /> : null}
              <Button href="/dashboard" variant="secondary" size="sm">
                Về tổng quan
              </Button>
            </div>
          }
        />

        <div className="fcp-frame">
          {settingsError ? (
            <ForecastError />
          ) : access === "hidden" ? (
            <div role="status">
              <PaperCard>
                <EmptyState
                  icon="chart"
                  title="Dự báo tài chính đang tạm tắt"
                  description="Tính năng dự báo cuối tháng hiện đang tạm ngưng. Các giao dịch và báo cáo khác vẫn hoạt động bình thường."
                  action={
                    <Button href="/dashboard" variant="secondary">
                      Về tổng quan
                    </Button>
                  }
                />
              </PaperCard>
            </div>
          ) : access === "signIn" || access === "locked" ? (
            <ForecastAccessScreen signedOut={access === "signIn"} />
          ) : !forecast ? (
            <ForecastError />
          ) : (
            <ForecastDetail
              forecast={forecast}
              scenarioAllowed={settings.scenario}
              currency={currency}
            />
          )}
        </div>
      </div>
    </BalancePrivacyProvider>
  );
}
