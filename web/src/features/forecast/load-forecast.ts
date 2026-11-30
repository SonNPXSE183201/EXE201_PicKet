import type { PicketApiClient } from "@picket/api-client";
import { defaultForecastSettings, forecastAccess, forecastMonthEnd, parseForecastSettings, type ForecastSettings, type MonthForecast } from "@picket/domain";

import { vietnamDate } from "@/core/finance/overview";
import { loadTransactionsInRange, loadWalletBalances, monthStart, rebaseAccounts, shiftMonth } from "@/core/finance/load-window";

export type WebForecast = { settings: ForecastSettings; forecast: MonthForecast | null; currency: string; settingsError?: boolean };

/** Forecast settings, or null when the API cannot be reached. Never rejects, so a
 * page can start it early and await it after its other reads. */
export function loadForecastSettings(api: PicketApiClient, token: string): Promise<ForecastSettings | null> {
  return api.forecastSettings(token).then(value => parseForecastSettings(value, !!token)).catch(() => null);
}

/** Settings from the API (defaults when it cannot be reached), then the forecast from the user's own records. */
export async function loadForecast(
  api: PicketApiClient,
  token: string,
  profile: { currencyCode: string; timezone?: string | null },
  accounts: Parameters<typeof forecastMonthEnd>[0]["accounts"] | null,
  /** Already-loaded records (the dashboard has them); fetched here when omitted. */
  loaded?: Parameters<typeof forecastMonthEnd>[0]["transactions"],
  /** Started by the caller in parallel with its other reads (see loadForecastSettings). */
  settingsRequest?: Promise<ForecastSettings | null>,
): Promise<WebForecast> {
  const settings = await (settingsRequest ?? loadForecastSettings(api, token));
  const currency = profile.currencyCode || "VND";
  if (!settings) return { settings: defaultForecastSettings, forecast: null, currency, settingsError: true };
  if (forecastAccess(settings) !== "full") return { settings, forecast: null, currency };
  if (!accounts) return { settings, forecast: null, currency };
  try {
    let transactions = loaded;
    let wallets = accounts;
    if (!transactions) {
      // Lookback is at most 6 months: read 7 (one as a margin), and let the
      // database supply the balances the older records would have added up to.
      const from = monthStart(shiftMonth(vietnamDate(new Date().toISOString()).slice(0, 7), -7));
      const [rows, balances] = await Promise.all([
        loadTransactionsInRange(api, token, { from }),
        loadWalletBalances(api, token, accounts),
      ]);
      transactions = rows;
      wallets = rebaseAccounts(accounts, balances, rows);
    }
    const forecast = forecastMonthEnd({
      accounts: wallets,
      transactions,
      currency,
      timeZone: profile.timezone || "Asia/Ho_Chi_Minh",
      now: new Date(),
      lookbackMonths: settings.lookbackMonths,
      minHistoryDays: settings.minHistoryDays,
    });
    return { settings, forecast, currency };
  } catch {
    return { settings, forecast: null, currency };
  }
}
