"use client";
import { useEffect } from "react";
import { Notice, PageHeader, PaperCard } from "@/core/ui/kit";

const APP_SCHEME = "com.picket.mobile";

/** Hands the customer back to the PicKet app after PayOS, then offers a manual button. */
export function AppHandoff({ orderId }: { orderId: string }) {
  const target = `${APP_SCHEME}://billing?orderId=${encodeURIComponent(orderId)}`;
  useEffect(() => {
    window.location.replace(target);
  }, [target]);
  return (
    <div className="bill-return">
      <PageHeader title="Đang quay lại ứng dụng PicKet…" subtitle="Ứng dụng sẽ kiểm tra thanh toán và cập nhật gói của bạn." />
      <PaperCard className="bill-return-info"><Notice tone="neutral">Nếu PicKet chưa tự mở, dùng nút bên dưới để quay lại ứng dụng.</Notice><a className="uk-button uk-button-primary" href={target}>Mở ứng dụng PicKet</a></PaperCard>
    </div>
  );
}
