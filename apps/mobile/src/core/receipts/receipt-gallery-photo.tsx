import { useEffect, useState } from "react";
import { useAppTheme } from "@/features/settings/appearance-provider";
import { useTranslation } from "react-i18next";
import { loadCloudReceiptImage, type GalleryEntry } from "./cloud-receipt-gallery";
import { ReceiptImage } from "@/core/ui/receipt-image";

/** Mounted only inside the selected day's sheet. Owner/month changes remount it. */
export function ReceiptGalleryPhoto({ owner, entry }: { owner?: string; entry: GalleryEntry }) {
  const { colors } = useAppTheme();
  const { t } = useTranslation("calendar");
  const [uri, setUri] = useState(entry.uri);
  const [fetching, setFetching] = useState(!entry.uri);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const forceRefresh = retry > 0;
    const image = entry.uri && (!forceRefresh || !owner)
      ? Promise.resolve(entry.uri)
      : owner && entry.path
        ? loadCloudReceiptImage(owner, entry.path, controller.signal, { forceRefresh })
        : Promise.resolve(null);
    void image
      .then((value) => {
        if (!active) return;
        setUri(value ?? undefined);
        setFetchFailed(!value);
      })
      .catch(() => {
        if (!active) return;
        setUri(undefined);
        setFetchFailed(true);
      })
      .finally(() => {
        if (active) setFetching(false);
      });
    return () => { active = false; controller.abort(); };
  }, [owner, entry.path, entry.uri, retry]);

  function handleRetry() {
    setFetching(true);
    setFetchFailed(false);
    setRetry((value) => value + 1);
  }

  return (
    <ReceiptImage
      uri={uri}
      loading={fetching}
      failed={fetchFailed}
      attempt={retry}
      resizeMode="contain"
      resizeMethod="resize"
      style={{ height: 320, width: "100%", borderRadius: 16, backgroundColor: colors.canvas }}
      accessibilityLabel={t("receiptPhoto", { title: entry.title })}
      loadingLabel={t("openingReceipt")}
      errorLabel={t("photoError")}
      retryLabel={t("reloadPhoto")}
      onRetry={handleRetry}
    />
  );
}
