import { PicketScrollView as ScrollView } from "@/core/ui/picket-scroll-view";
import { PicketText as Text } from "@/core/ui/picket-text";

import { useMobileStyles } from "@/core/theme/use-mobile-styles";
import type { MobileThemeColors } from "@/core/theme/mobile-theme-adapter";
import * as Crypto from "expo-crypto";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PicketTextInput as TextInput } from "@/core/ui/picket-text-input";
import { ActivityIndicator, Alert, Image, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { prepareCapture } from "@/core/ocr/capture-work";
import { recognizeReceipt } from "@/core/ocr/mlkit-receipt-ocr";
import { canAttachReceipt } from "@/core/ocr/receipt-eligibility";
import { receiptCurrencyWarning } from "@/core/ocr/receipt-currency";
import { receiptImagePickerOptions } from "@/core/ocr/image-picker-policy";
import { captureJournal, cleanupCaptureImages, persistCaptureImage, pickerRecovery } from "@/core/ocr/capture-storage";
import type { CaptureSnapshot } from "@/core/ocr/capture-journal";
import { AccessiblePressable as Pressable } from "@/core/ui/accessible-pressable";
import { AppIcon } from "@/core/ui/app-icon";
import { ReceiptCamera } from "@/features/capture/capture-camera";
import { CaptureReading } from "@/features/capture/capture-reading";
import { receiptArt } from "@/features/capture/capture-art";
import { figmaType } from "@picket/design-tokens";
import { Chip, Notice, Overline, ReceiptDivider, ReceiptSheet, figmaShadow } from "@/core/ui/figma-ui";
import { TopAppBar } from "@/core/ui/picket-ui";
import type { ReceiptDraftLine } from "@/core/ocr/receipt-parser";
import { aiErrorMessage, aiResultToDraft, itemsMismatchReason, needsAiReading } from "@/core/ocr/receipt-ai";
import { readAiConsent, readReceiptWithAi, receiptAiAllowance, receiptAiEnabled, saveAiConsent } from "@/core/ocr/receipt-ai-client";
import { ReceiptLineEditor } from "@/features/capture/receipt-line-editor";
import { lineMismatch } from "@/features/capture/receipt-line-math";
import { savePendingReceiptDraft } from "@/core/receipts/pending-receipt";
import { guestOwnerId } from "@/core/local/guest-finance";
import { useAuth } from "@/features/auth/auth-context";
import { receiptCalendarDate, receiptCaptureDate } from "@/core/ui/receipt-flow-policy";
import { calendarReceiptDay } from "@/core/ui/receipt-calendar";

/** Asks once per account before a receipt photo is sent to Gemini; the answer is remembered. */
function askAiConsent() {
  return new Promise<boolean>((resolve) => Alert.alert(
    "Đọc kỹ hơn bằng AI?",
    "Khi máy đọc chưa đủ thông tin, PicKet gửi ảnh hóa đơn lên máy chủ để AI đọc lại tên cửa hàng, ngày, từng món và tổng tiền. Ảnh không được lưu lại ở bước này. Mỗi lần đọc trừ 1 lượt của gói (Plus 30, Pro 100 lượt/tháng).",
    [
      { text: "Không, chỉ đọc trên máy", style: "cancel", onPress: () => resolve(false) },
      { text: "Đồng ý", onPress: () => resolve(true) },
    ],
    { cancelable: false },
  ));
}

export default function CaptureReceiptScreen() {
  const { colors, styles } = useMobileStyles(createStyles);
  const { session, localMode } = useAuth();
  const ownerId = session?.user.id ?? (localMode ? guestOwnerId : null);
  const params = useLocalSearchParams<{ date?: string }>();
  const explicitDate = useRef(receiptCalendarDate(params.date));
  const localOcrController = useRef<AbortController | null>(null);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  // Android scrolls an unfocused single-line input to its end; keep a long store name readable from its start.
  const [titleFocused, setTitleFocused] = useState(false);
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isRecognizing, setIsRecognizing] = useState(false);
  const [ocrDurationMs, setOcrDurationMs] = useState<number | null>(null);
  const [needsFallback, setNeedsFallback] = useState(false);
  const [localConfidence, setLocalConfidence] = useState(0);
  const [readingLabel, setReadingLabel] = useState("Đang đọc hóa đơn…");
  const [aiQuota, setAiQuota] = useState<{ limit: number; remaining: number } | null>(null);
  const [rawText, setRawText] = useState<string | null>(null);
  const [currencyEvidence, setCurrencyEvidence] = useState<string | null>(null);
  const [lineItems, setLineItems] = useState<ReceiptDraftLine[]>([]);
  const [purchasedAt, setPurchasedAt] = useState(() => receiptCaptureDate(params.date, null));
  const [hasObservedDate, setHasObservedDate] = useState(() => Boolean(params.date));
  const [provider, setProvider] = useState<"ml-kit" | "pp-ocr" | "gemini" | "manual">("manual");
  // Snapshots keep this field for drafts written by older builds; Gemini stores no image.
  const fallbackStoragePath = null;
  const [attachReceipt, setAttachReceipt] = useState(true);
  const [isContinuing, setIsContinuing] = useState(false);
  const [hydratedOwner, setHydratedOwner] = useState<string | null>(null);
  const hydrated = ownerId !== null && hydratedOwner === ownerId;
  const [cameraOpen, setCameraOpen] = useState(true);
  const [hasDraft, setHasDraft] = useState(false);
  const captureRef = useRef<{ id: string; imageRef: string } | null>(null);
  const imageGeneration = useRef(0);
  const pickerBusy = useRef(false);
  const mounted = useRef(true);
  const activeOwner = useRef(ownerId);
  const receiptEligible = useMemo(() => hasDraft && !isRecognizing && (provider === "gemini" || canAttachReceipt({ rawText })), [hasDraft, isRecognizing, provider, rawText]);
  const currencyWarning = useMemo(() => receiptCurrencyWarning(rawText) ?? currencyEvidence, [rawText, currencyEvidence]);

  useFocusEffect(useCallback(() => {
    setCameraOpen(true); setIsRecognizing(false);
    return () => {
      imageGeneration.current++;
      localOcrController.current?.abort();
    };
  }, []));

  useEffect(() => {
    activeOwner.current = ownerId;
    imageGeneration.current++;
    localOcrController.current?.abort();
    captureRef.current = null;
    const generation = imageGeneration.current;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active || activeOwner.current !== ownerId || generation !== imageGeneration.current) return;
      setCameraOpen(true); setHasDraft(false); setImageUri(null);
      setTitle(""); setAmount(""); setRawText(null); setLineItems([]);
      setCurrencyEvidence(null);
      setIsRecognizing(false); setIsContinuing(false);
      setNeedsFallback(false); setLocalConfidence(0); setProvider("manual");
      setAiQuota(null); setMessage(null);
      setHydratedOwner(ownerId);
    });
    return () => { active = false; };
  }, [ownerId]);

  useEffect(() => {
    // Keep manual edits durable; process death must not lose them.
    if (!hydrated || !ownerId || !captureRef.current || isRecognizing) return;
    const snapshot: CaptureSnapshot = {
      version: 1, ...captureRef.current, title, amount, purchasedAt,
      explicitDate: explicitDate.current, attachReceipt, provider,
      localConfidence, needsFallback, rawText, lineItems, fallbackStoragePath,
    };
    void captureJournal.save(ownerId, snapshot).catch(() => {
      if (mounted.current && activeOwner.current === ownerId) setMessage("Chưa lưu được thay đổi bản nháp. Giữ màn hình này và thử lại trước khi thoát.");
    });
  }, [hydrated, ownerId, imageUri, title, amount, purchasedAt, attachReceipt, provider, localConfidence, needsFallback, rawText, lineItems, fallbackStoragePath, isRecognizing]);

  useEffect(
    () => { mounted.current = true; return () => {
      mounted.current = false;
      localOcrController.current?.abort();
    }; },
    [],
  );

  async function acceptImage(uri: string) {
    if (!ownerId || activeOwner.current !== ownerId) return;
    const generation = ++imageGeneration.current;
    setIsRecognizing(true); setCameraOpen(false); setImageUri(uri);
    setHasDraft(false); captureRef.current = null;
    setAttachReceipt(true); setAiQuota(null);
    try {
      const managed = await prepareCapture(
        () => runOcr(uri, generation),
        async () => {
          const stored = await persistCaptureImage(ownerId, uri);
          if (!mounted.current || activeOwner.current !== ownerId || generation !== imageGeneration.current) throw new Error("CAPTURE_CANCELLED");
          await captureJournal.save(ownerId, {
            version: 1, ...stored, title: "", amount: "",
            purchasedAt: receiptCaptureDate(explicitDate.current, null), explicitDate: explicitDate.current,
            attachReceipt: true, provider: "manual", localConfidence: 0,
            needsFallback: false, rawText: null, lineItems: [], fallbackStoragePath: null,
          });
          return stored;
        },
      );
      if (!mounted.current || activeOwner.current !== ownerId || generation !== imageGeneration.current) return;
      captureRef.current = managed; setHasDraft(true);
    } catch {
      if (mounted.current && activeOwner.current === ownerId && generation === imageGeneration.current) {
        setHasDraft(false);
        setMessage("Chưa lưu được ảnh. Hãy thử lại.");
      }
    } finally {
      if (mounted.current && activeOwner.current === ownerId && generation === imageGeneration.current) {
        setIsRecognizing(false);
        void cleanupCaptureImages(ownerId).catch(() => undefined);
      }
    }
  }

  async function runOcr(uri: string, generation: number) {
    localOcrController.current?.abort();
    const controller = new AbortController();
    localOcrController.current = controller;
    setIsRecognizing(true);
    setReadingLabel("Đang đọc hóa đơn…");
    setMessage(null);
    setOcrDurationMs(null);
    setTitle("");
    setAmount("");
    setNeedsFallback(false);
    setLocalConfidence(0);
    setRawText(null);
    setCurrencyEvidence(null);
    setLineItems([]);
    setPurchasedAt(receiptCaptureDate(explicitDate.current, null));
    setHasObservedDate(Boolean(explicitDate.current));
    setProvider("manual");

    try {
      const result = await recognizeReceipt(uri, controller.signal).catch(async error => {
        if (controller.signal.aborted || /OCR_BUSY|OCR_CANCELLED/.test(String(error)) ||
            !mounted.current || activeOwner.current !== ownerId || generation !== imageGeneration.current) throw error;
        if (!session || !receiptAiEnabled) throw error;
        setMessage("Máy chưa đọc được ảnh. Hãy kiểm tra hóa đơn hoặc chụp lại.");
        await readWithAi(uri, generation, controller.signal, { merchant: null, amount: null, date: null, lineItems: [] });
        return null;
      });
      if (!result) return;
      if (!mounted.current || activeOwner.current !== ownerId || generation !== imageGeneration.current) return;
      const { draft } = result;
      setCurrencyEvidence(receiptCurrencyWarning(draft.rawText));
      if (!canAttachReceipt(draft)) {
        setRawText(draft.rawText || null);
        setMessage("Không đọc được hóa đơn. Chụp lại hoặc chọn ảnh khác.");
        if (session && receiptAiEnabled) await readWithAi(uri, generation, controller.signal, { merchant: null, amount: null, date: null, lineItems: [] });
        return;
      }
      setOcrDurationMs(result.durationMs);
      setNeedsFallback(draft.needsReview || !draft.date);
      setLocalConfidence(draft.amountConfidence ?? 0);
      setRawText(draft.rawText || null);
      setLineItems(draft.lineItems);
      setPurchasedAt(receiptCaptureDate(explicitDate.current, draft.date));
      setHasObservedDate(Boolean(explicitDate.current || draft.date));
      setProvider("ml-kit");
      if (draft.merchant) setTitle(draft.merchant);
      if (draft.amount) setAmount(String(draft.amount));
      setMessage(result.budgetExceeded ? "Chưa đọc hết ảnh. Hãy kiểm tra hoặc chụp lại."
        : draft.amount === null ? "Chưa đọc được tổng tiền."
        : draft.needsReview ? draft.reviewReason ?? "Có thông tin cần kiểm tra."
        : !draft.date ? "Chưa đọc được ngày hóa đơn."
        : draft.lineItems.length === 0 ? "Chưa đọc được chi tiết sản phẩm." : null);
      // Tier 2: Gemini reads the receipt again only when the device reading is incomplete.
      if (session && receiptAiEnabled && needsAiReading(draft, result.budgetExceeded)) {
        await readWithAi(uri, generation, controller.signal, draft);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      if (!mounted.current || activeOwner.current !== ownerId || generation !== imageGeneration.current) return;
      setMessage(
        String(error).includes("OCR_BUSY")
          ? "Lượt quét trước đang kết thúc."
          : "Chưa đọc được ảnh. Hãy thử lại.",
      );
    } finally {
      if (localOcrController.current === controller) localOcrController.current = null;
    }
  }

  async function readWithAi(uri: string, generation: number, signal: AbortSignal, local: { merchant: string | null; amount: number | null; date: string | null; lineItems: ReceiptDraftLine[] }) {
    if (!session) return;
    const current = () => mounted.current && activeOwner.current === ownerId && generation === imageGeneration.current && !signal.aborted;
    const userId = session.user.id;
    const allowance = await receiptAiAllowance(session.access_token, signal);
    if (!current() || !allowance || allowance.limit === 0) return;
    if (allowance.remaining === 0) {
      setMessage(aiErrorMessage("OCR_QUOTA_EXCEEDED"));
      return;
    }
    let consent = await readAiConsent(userId);
    if (!current()) return;
    if (consent === null) {
      consent = await askAiConsent();
      await saveAiConsent(userId, consent).catch(() => undefined);
    }
    if (!consent || !current()) return;
    setReadingLabel("Đang đọc kỹ hơn bằng AI…");
    const outcome = await readReceiptWithAi({ accessToken: session.access_token, imageUri: uri, allowance, signal });
    if (!current()) return;
    if (outcome.kind === "skipped") {
      if (outcome.quota) setAiQuota(outcome.quota);
      if (outcome.reason === "quota") setMessage(aiErrorMessage("OCR_QUOTA_EXCEEDED"));
      return;
    }
    if (outcome.kind === "error") {
      setMessage(aiErrorMessage(outcome.code));
      return;
    }
    setAiQuota(outcome.quota);
    if (!outcome.result.isPurchaseDocument) {
      setMessage("AI không nhận ra đây là hóa đơn mua hàng (không trừ lượt). Hãy kiểm tra thông tin bên dưới.");
      return;
    }
    const ai = aiResultToDraft(outcome.result);
    // Gemini replaces the device reading field by field; a field it could not read keeps the
    // device value. The payable total is never derived from the items.
    const merchant = ai.merchant ?? local.merchant;
    const total = ai.amount ?? local.amount;
    const date = ai.date ?? local.date;
    setTitle(merchant ?? "");
    setAmount(total ? String(total) : "");
    setPurchasedAt(receiptCaptureDate(explicitDate.current, date));
    setHasObservedDate(Boolean(explicitDate.current || date));
    setLineItems(ai.lineItems.length ? ai.lineItems : local.lineItems);
    setCurrencyEvidence((evidence) => ai.currencyWarning ?? evidence);
    setProvider("gemini");
    setLocalConfidence(ai.needsReview ? 0.6 : 0.9);
    setNeedsFallback(ai.needsReview || total === null || !date);
    setMessage(ai.reviewReason ?? (total === null ? "Chưa đọc được tổng tiền." : null));
  }

  async function choose(source: "camera" | "library") {
    if (pickerBusy.current || isContinuing || isRecognizing) return;
    // A ref closes the gap before React renders or the native picker returns.
    // Rapid taps must not launch competing native activities or recovery rows.
    pickerBusy.current = true;
    const generation = imageGeneration.current;
    let pickerOperation: string | null = null;
    // Keep the current draft intact until a new image was actually selected.
    try {
      // Keep the native picker lazy so a stale development-client rebuild never
      // prevents login, finance, or offline data from starting.
      const ImagePicker = await import("expo-image-picker");
      // The system photo picker grants access to the selected URI. Broad
      // media-library permission is neither required nor declared by the APK.
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (activeOwner.current !== ownerId || generation !== imageGeneration.current) return;
        if (!permission.granted) {
          Alert.alert("Quyền camera", "Cần quyền camera để chụp hóa đơn.");
          return;
        }
      }

      const picker =
        source === "camera"
          ? ImagePicker.launchCameraAsync
          : ImagePicker.launchImageLibraryAsync;
      if (!ownerId) return;
      pickerOperation = Crypto.randomUUID();
      await pickerRecovery.begin(ownerId, pickerOperation);
      if (!mounted.current || activeOwner.current !== ownerId || generation !== imageGeneration.current) return;
      const result = await picker(receiptImagePickerOptions);
      if (activeOwner.current !== ownerId || generation !== imageGeneration.current) return;
      if (result.canceled) return;

      const uri = result.assets[0]?.uri;
      if (!uri) {
        setMessage("Không đọc được ảnh đã chọn.");
        return;
      }
      await acceptImage(uri);
    } catch {
      if (activeOwner.current !== ownerId || generation !== imageGeneration.current) return;
      const errorMessage = source === "library" ? "Chưa mở được thư viện ảnh. Hãy thử lại." : "Chưa mở được camera. Bạn có thể chọn ảnh từ thư viện hoặc thử lại.";
      setMessage(errorMessage);
      Alert.alert("Quét hóa đơn", errorMessage);
    } finally {
      if (ownerId && pickerOperation) await pickerRecovery.complete(ownerId, pickerOperation).catch(() => undefined);
      pickerBusy.current = false;
    }
  }

  async function continueToTransaction() {
    if (isContinuing || isRecognizing) return;
    if (currencyWarning) { setMessage(currencyWarning); return; }
    if (!receiptEligible) { setMessage("Ảnh chưa được nhận diện là hóa đơn. Hãy chụp lại hoặc chọn ảnh khác."); return; }
    const generation = imageGeneration.current;
    if (!imageUri) {
      setMessage("Hãy chụp hoặc chọn ảnh hóa đơn trước.");
      return;
    }
    const parsedAmount = Number.parseInt(amount, 10);
    if (!title.trim()) {
      setMessage("Nhập tên cửa hàng hoặc nội dung giao dịch.");
      return;
    }
    if (!/^\d+$/.test(amount) || parsedAmount <= 0) {
      setMessage("Nhập tổng tiền hợp lệ trước khi tiếp tục.");
      return;
    }
    if (lineItems.some(item => !item.name.trim() || item.total <= 0 || lineMismatch(item))) {
      setMessage("Hãy kiểm tra tên, số lượng, đơn giá và thành tiền của từng món hoặc xoá dòng thừa.");
      return;
    }
    setIsContinuing(true);
    setMessage(null);
    try {
      if (!attachReceipt && !localMode) {
        router.push({
          pathname: "/transactions/new",
          params: { title: title.trim(), amount: String(parsedAmount), occurredAt: purchasedAt, fromCapture: "1", captureDraftId: captureRef.current?.id },
        });
        return;
      }
      const draft = await savePendingReceiptDraft({
        id: captureRef.current?.id,
        userId: session?.user.id ?? guestOwnerId,
        imageUri,
        merchant: title.trim(),
        amount: parsedAmount,
        purchasedAt,
        confidence: provider === "manual" ? null : localConfidence,
        provider,
        reviewRequired: needsFallback,
        rawText,
        lineItems: lineItems.filter((item) => item.name.trim() && item.total > 0),
        // The transaction flow uploads its own durable receipt image from this local original.
        storagePath: null,
        transactionId: null,
      });
      if (activeOwner.current !== ownerId || generation !== imageGeneration.current) return;
      router.push({
        pathname: "/transactions/new",
        params: {
          title: title.trim(),
          amount: String(parsedAmount),
          receiptDraftId: draft.id,
          captureDraftId: captureRef.current?.id,
        },
      });
    } catch {
      if (mounted.current && activeOwner.current === ownerId && generation === imageGeneration.current) setMessage("Không lưu được bản nháp hóa đơn trên thiết bị. Hãy thử lại.");
    } finally {
      if (mounted.current && activeOwner.current === ownerId && generation === imageGeneration.current) setIsContinuing(false);
    }
  }

  const cameraScreen = <ReceiptCamera
    disabled={!hydrated}
    onCancel={() => router.back()}
    onLibrary={() => void choose("library")}
    onManual={() => router.replace("/transactions/new")}
    onCapture={(uri) => { void acceptImage(uri); }}
  />;
  if (cameraOpen && !isRecognizing) return cameraScreen;
  if (!hydrated) return <SafeAreaView style={styles.safe}><ActivityIndicator accessibilityLabel="Đang mở camera" color={colors.link} /></SafeAreaView>;
  if (!imageUri && !hasDraft && !isRecognizing) return cameraScreen;

  if (isRecognizing) return <CaptureReading statusLabel={readingLabel} onCancel={() => { localOcrController.current?.abort(); router.replace("/transactions/new"); }} />;

  const receiptTotal = Number(amount.replace(/\D/g, "")) || null;
  // The item editor shows a live sum check, so the scan-time mismatch reason would go stale after edits.
  const reviewMessage = message === itemsMismatchReason ? null : message;
  const reviewCount = (currencyWarning ? 1 : 0) + (hasObservedDate ? 0 : 1) + (needsFallback ? 1 : 0);
  const busyAny = isRecognizing || isContinuing;
  const pinnedPhoto = imageUri ? (
    <Image
      key={imageUri}
      accessibilityLabel="Ảnh hóa đơn đang được kiểm tra"
      source={{ uri: imageUri }}
      style={receiptEligible ? styles.pinnedImage : styles.bigImage}
      resizeMode="cover"
    />
  ) : <Image accessible={false} source={receiptArt} style={receiptEligible ? styles.pinnedArt : styles.bigArt} resizeMode="contain" />;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <TopAppBar title="Kiểm tra hoá đơn" />

        {!receiptEligible && (
          <View style={styles.notReceipt}>
            <View style={styles.bigPhoto}>{pinnedPhoto}</View>
            <View style={styles.tape} />
          </View>
        )}

        {message && !receiptEligible && <Text accessibilityLiveRegion="polite" role="alert" style={[figmaType.bodySmall, styles.message, styles.centerText]}>{message}</Text>}

        {!receiptEligible && (
          <>
            <ReceiptSheet style={styles.tips}>
              <Overline>Mẹo chụp lại</Overline>
              {["Đặt trọn tờ hoá đơn trong khung", "Đủ sáng, tránh bóng loá", "Giữ máy thẳng, không nghiêng"].map((tip) => (
                <View key={tip} style={styles.tip}>
                  <View style={styles.tipCheck}><AppIcon name="check" size={14} color={colors.success} /></View>
                  <Text style={[figmaType.bodySmall, { color: colors.text, flex: 1 }]}>{tip}</Text>
                </View>
              ))}
            </ReceiptSheet>
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busyAny }}
                disabled={busyAny}
                onPress={() => { setCameraOpen(true); }}
                style={[styles.primary, busyAny && styles.disabled]}
              >
                <AppIcon name="camera-outline" size={20} color={colors.onPrimary} /><Text style={styles.primaryText}>Chụp lại</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busyAny }}
                disabled={busyAny}
                onPress={() => void choose("library")}
                style={[styles.secondary, busyAny && styles.disabled]}
              >
                <AppIcon name="image-outline" size={20} color={colors.primary} /><Text style={styles.secondaryText}>Chọn từ thư viện</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => router.replace("/transactions/new")} style={styles.textButton}>
                <Text style={styles.secondaryText}>Nhập tay thay vì chụp</Text>
              </Pressable>
            </View>
          </>
        )}

        {currencyWarning && <Text role="alert" style={[figmaType.bodySmall, styles.message]}>{currencyWarning}</Text>}
        {receiptEligible && <>
        <View style={styles.intro}>
          {reviewCount > 0 && <Chip tone="warning" label={`${reviewCount} thông tin cần kiểm tra`} />}
          {reviewMessage
            ? <Notice tone="warning" liveRegion="polite" title="Cần xem lại" body={reviewMessage} />
            : provider === "gemini"
              ? <Notice tone="info" title="Đã đọc kỹ bằng AI" body={`${aiQuota ? `Còn ${aiQuota.remaining}/${aiQuota.limit} lượt tháng này. ` : ""}Xem lại một lượt trước khi lưu nhé.`} />
              : <Text style={[figmaType.bodySmall, { color: colors.muted }]}>PicKet đã đọc xong. Xem lại một lượt trước khi lưu nhé.</Text>}
        </View>

        <View style={styles.sheetWrap}>
        <ReceiptSheet style={styles.sheet}>
        <View style={styles.storeBlock}>
        <Text style={[figmaType.bodySmall, styles.fieldLabel]}>Tên cửa hàng / nội dung</Text>
        <TextInput
          accessibilityLabel="Tên cửa hàng hoặc nội dung hóa đơn"
          editable={receiptEligible}
          value={title}
          onChangeText={setTitle}
          onFocus={() => setTitleFocused(true)}
          onBlur={() => setTitleFocused(false)}
          selection={titleFocused ? undefined : { start: 0, end: 0 }}
          placeholder="Ví dụ: Cà phê sáng"
          placeholderTextColor={colors.muted}
          borderless
          style={styles.storeInput}
        />
        <Text style={[figmaType.bodySmall, styles.fieldLabel, currencyWarning && { color: colors.warning }]}>{currencyWarning ? "Số tiền đọc được (chưa xác nhận tiền tệ)" : "Tổng tiền (VND)"}</Text>
        <TextInput money
          accessibilityLabel="Tổng tiền hóa đơn"
          editable={receiptEligible}
          value={amount}
          onChangeText={setAmount}
          keyboardType="number-pad"
          placeholder="Ví dụ: 45000"
          placeholderTextColor={colors.muted}
          style={styles.amountInput}
        />
        </View>
        <ReceiptDivider />
        <Text style={[figmaType.bodySmall, styles.fieldLabel, !hasObservedDate && { color: colors.warning }]}>{typeof hasObservedDate === "boolean" && !hasObservedDate ? "Ngày hóa đơn (chưa đọc được trên ảnh — tạm điền hôm nay)" : "Ngày hóa đơn"}</Text>
        <TextInput date accessibilityLabel="Ngày hóa đơn" value={calendarReceiptDay({ purchasedAt }) ?? ""} onChangeText={(day) => { explicitDate.current = receiptCalendarDate(day); setHasObservedDate(Boolean(explicitDate.current)); setPurchasedAt(receiptCaptureDate(day, null)); }} style={[styles.input, !hasObservedDate && styles.inputWarning]} />
        <ReceiptDivider />

        {__DEV__ && ocrDurationMs !== null && (
          <Text style={figmaType.bodySmall}>Thời gian OCR: {ocrDurationMs} ms</Text>
        )}
        <ReceiptLineEditor items={lineItems} onChange={setLineItems} currencyCode={currencyWarning ? "ngoại tệ" : null} receiptTotal={receiptTotal} />
        </ReceiptSheet>
        <View style={styles.pinned}>{pinnedPhoto}</View>
        <View style={styles.tapeSmall} />
        </View>

        {provider === "gemini" && reviewMessage && (
          <View style={styles.aiNote}>
            <AppIcon name="shimmer" size={16} color={colors.primary} />
            <Text style={[figmaType.bodySmall, { color: colors.muted, flex: 1 }]}>
              Đã đọc kỹ bằng AI{aiQuota ? ` · còn ${aiQuota.remaining}/${aiQuota.limit} lượt tháng này` : ""}.
            </Text>
          </View>
        )}

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busyAny }}
            disabled={busyAny}
            onPress={() => { setCameraOpen(true); }}
            style={[styles.secondary, busyAny && styles.disabled]}
          >
            <AppIcon name="camera-outline" size={20} color={colors.primary} /><Text style={styles.secondaryText}>Chụp lại</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busyAny }}
            disabled={busyAny}
            onPress={() => void choose("library")}
            style={[styles.secondary, busyAny && styles.disabled]}
          >
            <AppIcon name="image-outline" size={20} color={colors.primary} /><Text style={styles.secondaryText}>Chọn từ thư viện</Text>
          </Pressable>
        </View>

        {!localMode && <Pressable
          accessibilityLabel="Đính kèm ảnh hóa đơn vào giao dịch"
          accessibilityRole="checkbox"
          disabled={!receiptEligible}
          accessibilityState={{ checked: attachReceipt }}
          onPress={() => setAttachReceipt((current) => !current)}
          style={styles.consent}
        >
          <View style={[styles.checkbox, attachReceipt && styles.checkboxSelected]}>
            {attachReceipt && <Text style={styles.checkmark}>✓</Text>}
          </View>
          <View style={styles.consentCopy}>
            <Text style={[figmaType.bodyStrong, { color: colors.text }]}>Đính kèm ảnh vào giao dịch</Text>
            <Text style={[figmaType.bodySmall, { color: colors.muted }]}>
              Chỉ tải ảnh khi bạn lưu giao dịch.
            </Text>
          </View>
        </Pressable>}
        </>}
      </ScrollView>
      {receiptEligible && (
        <View style={styles.sticky}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: isContinuing, disabled: !receiptEligible || !!currencyWarning || isContinuing }}
            disabled={!receiptEligible || !!currencyWarning || isContinuing}
            onPress={() => void continueToTransaction()}
            style={[styles.primary, (isRecognizing || !!currencyWarning || isContinuing) && styles.disabled]}
          >
            {isContinuing ? (
              <ActivityIndicator accessibilityLabel="Đang chuẩn bị giao dịch từ hóa đơn" color={colors.onPrimary} />
            ) : (
              <Text style={styles.primaryText}>Kiểm tra và tạo giao dịch</Text>
            )}
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: MobileThemeColors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { maxWidth: 720, width: "100%", alignSelf: "center", paddingHorizontal: 20, paddingTop: 8, gap: 20, paddingBottom: 124 },
  centerText: { textAlign: "center" },
  intro: { gap: 6, alignItems: "flex-start" },
  notReceipt: { height: 262, alignItems: "center", marginTop: 4 },
  bigPhoto: { width: 200, height: 250, marginTop: 10, borderRadius: 8, padding: 8, backgroundColor: colors.paper, transform: [{ rotate: "3deg" }], ...figmaShadow("paper") },
  bigImage: { flex: 1, borderRadius: 4, backgroundColor: colors.elevated },
  bigArt: { flex: 1, borderRadius: 4, backgroundColor: colors.elevated },
  tape: { position: "absolute", top: -2, alignSelf: "center", width: 54, height: 16, borderRadius: 3, backgroundColor: colors.pocketCoral, transform: [{ rotate: "-4deg" }] },
  tips: { gap: 12, backgroundColor: colors.surface },
  tip: { flexDirection: "row", alignItems: "center", gap: 10 },
  tipCheck: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.successSurface, alignItems: "center", justifyContent: "center" },
  sheetWrap: { paddingTop: 14 },
  sheet: { gap: 8, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 14 },
  storeBlock: { gap: 2, paddingRight: 80 },
  fieldLabel: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  storeInput: { ...figmaType.titleSection, color: colors.text, paddingVertical: 0, paddingHorizontal: 0, minHeight: 32 },
  amountInput: { ...figmaType.amountHero, color: colors.text, paddingVertical: 0, minHeight: 42 },
  pinned: { position: "absolute", top: -7, right: 8, width: 91, height: 114, padding: 5, paddingBottom: 14, borderRadius: 6, backgroundColor: colors.paper, transform: [{ rotate: "-5deg" }], ...figmaShadow("paper") },
  pinnedImage: { width: 72, height: 88, borderRadius: 3, backgroundColor: colors.elevated },
  pinnedArt: { width: 72, height: 88, borderRadius: 3, backgroundColor: colors.elevated },
  tapeSmall: { position: "absolute", top: -6, right: 40, width: 46, height: 14, backgroundColor: colors.pocketCoral, transform: [{ rotate: "10deg" }] },
  item: { gap: 2 },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  actions: { gap: 8 },
  primary: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 24,
    justifyContent: "center",
    height: 48,
    paddingLeft: 16,
    paddingRight: 20,
  },
  primaryText: { ...figmaType.button, color: colors.onPrimary },
  secondary: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    backgroundColor: colors.selectedSurface,
    borderRadius: 24,
    justifyContent: "center",
    height: 40,
    paddingHorizontal: 16,
  },
  secondaryText: { ...figmaType.button, color: colors.primary },
  textButton: { alignItems: "center", justifyContent: "center", height: 40 },
  disabled: { opacity: 0.55 },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    minHeight: 44,
    paddingHorizontal: 12,
    ...figmaType.bodyStrong,
    color: colors.text,
  },
  inputWarning: { backgroundColor: colors.warningSurface, borderColor: colors.warningSurface },
  message: { color: colors.text },
  aiNote: { flexDirection: "row", alignItems: "center", gap: 6 },
  consent: {
    alignItems: "flex-start",
    backgroundColor: colors.paper,
    borderRadius: 18,
    flexDirection: "row",
    gap: 12,
    padding: 14,
    ...figmaShadow("paper"),
  },
  checkbox: {
    alignItems: "center",
    borderColor: colors.primary,
    borderRadius: 6,
    borderWidth: 2,
    height: 22,
    justifyContent: "center",
    marginTop: 1,
    width: 22,
  },
  checkboxSelected: { backgroundColor: colors.primary },
  checkmark: { color: colors.onPrimary, fontSize: 14, fontWeight: "800" },
  consentCopy: { flex: 1 },
  sticky: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: colors.canvas, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
});
