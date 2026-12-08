"use client";
import type { AdminAiUsageDay } from "@picket/api-client";
import { formatAiUsd, formatTokens } from "../ai-settings-form";
import { RevenueLineChart } from "./revenue-line-chart";

const num = new Intl.NumberFormat("vi-VN");
const shortDay = (key: string) => `${Number(key.slice(8, 10))}/${Number(key.slice(5, 7))}`;
const axisUsd = (v: number) => (v === 0 ? "$0" : v < 0.01 ? `$${v.toFixed(4).replace(".", ",")}` : formatAiUsd(v));
const weekday = new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" });

/** Daily Gemini cost as the finance line chart; the tooltip is a small receipt for the day. */
export function AiCostChart({ daily }: { daily: AdminAiUsageDay[] }) {
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const columns = daily.map((d) => ({
    key: d.day, label: shortDay(d.day),
    title: `${weekday.format(new Date(`${d.day}T00:00:00Z`))}, ${shortDay(d.day)}/${d.day.slice(0, 4)}`,
    parts: [{ source: "ocr", amount: d.costUsd }], total: d.costUsd,
  }));
  return (
    <>
      <RevenueLineChart columns={columns} series={[{ source: "ocr", name: "Chi phí OCR hoá đơn", color: "var(--ap-mauve)" }]}
        format={formatAiUsd} axisFormat={axisUsd} emptyMax={0.01} label="chi phí Gemini" showTotal={false} tipClassName="aic-tip"
        tip={(key) => {
          const d = byDay.get(key);
          if (!d) return null;
          const quiet = d.scans === 0 && d.failed === 0 && d.learningRequests === 0;
          return <>
            <div className="aic-tip-cost">
              <b>{formatAiUsd(d.costUsd)}</b>
              <small>chi phí ước tính</small>
            </div>
            {quiet ? <p className="aic-tip-empty">Không có lượt gọi Gemini</p> : (
              <dl className="aic-tip-stats">
                <div><dt>Lượt quét</dt><dd>{num.format(d.scans)}</dd></div>
                <div className={d.failed ? "is-bad" : undefined}><dt>Lỗi</dt><dd>{num.format(d.failed)}</dd></div>
                <div><dt>Token vào</dt><dd>{formatTokens(d.inputTokens)}</dd></div>
                <div><dt>Token ra</dt><dd>{formatTokens(d.outputTokens)}</dd></div>
                {d.learningRequests > 0 && <div className="is-wide"><dt>Học tài chính</dt><dd>{num.format(d.learningRequests)} lượt</dd></div>}
              </dl>
            )}
          </>;
        }} />
      <ul className="am-legend"><li><i style={{ background: "var(--ap-mauve)" }} />Chi phí OCR hoá đơn (USD ước tính)</li></ul>
    </>
  );
}
