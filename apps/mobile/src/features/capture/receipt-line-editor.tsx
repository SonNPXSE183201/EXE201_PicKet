import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { figmaType } from "@picket/design-tokens";

import type { ReceiptDraftLine } from "@/core/ocr/receipt-parser";
import { AccessiblePressable as Pressable } from "@/core/ui/accessible-pressable";
import { AppIcon } from "@/core/ui/app-icon";
import { PicketText as Text } from "@/core/ui/picket-text";
import { PicketTextInput as TextInput } from "@/core/ui/picket-text-input";
import type { MobileThemeColors } from "@/core/theme/mobile-theme-adapter";
import { useMobileStyles } from "@/core/theme/use-mobile-styles";
import { formatMoney } from "@/core/i18n/formatters";
import { lineMismatch, parseLineNumber } from "./receipt-line-math";

const groupDigits = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/**
 * Receipt-style item list for the review: each product reads like a printed line (name, qty x unit
 * price, line total) and opens into an edit panel on tap. A line that needs attention opens by
 * itself. An edited line is trusted (confidence 1); a qty x unit price mismatch is flagged, never fixed.
 */
export function ReceiptLineEditor({ items, onChange, currencyCode, receiptTotal = null }: {
  items: ReceiptDraftLine[];
  onChange: (items: ReceiptDraftLine[]) => void;
  currencyCode: string | null;
  /** Printed payable total, compared with the item sum; never replaced by it. */
  receiptTotal?: number | null;
}) {
  const { colors, styles } = useMobileStyles(createStyles);
  const [openNew, setOpenNew] = useState<number | null>(null);
  const money = (value: number) => currencyCode ? `${groupDigits(value)} ${currencyCode}` : formatMoney(value, "vi", "VND");
  const update = (index: number, next: ReceiptDraftLine) => onChange(items.map((item, i) => (i === index ? next : item)));
  const remove = (index: number) => { setOpenNew(null); onChange(items.filter((_, i) => i !== index)); };
  const add = () => { setOpenNew(items.length); onChange([...items, { name: "", quantity: 1, unitPrice: 0, total: 0, confidence: 1 }]); };
  const sum = items.reduce((acc, item) => acc + item.total, 0);
  const difference = receiptTotal !== null && receiptTotal > 0 && items.length > 0 ? receiptTotal - sum : null;
  const matches = difference !== null && Math.abs(difference) <= 1;
  return (
    <View style={styles.list}>
      <View style={styles.heading}>
        <Text style={[figmaType.overline, { color: colors.muted }]}>{`MÓN TRONG HOÁ ĐƠN${items.length ? ` · ${items.length}` : ""}`}</Text>
        {items.length > 0 && <Text style={[figmaType.bodySmall, { color: colors.muted }]}>Chạm để sửa</Text>}
      </View>
      {items.length === 0 && <Text style={[figmaType.bodySmall, { color: colors.muted }]}>Chưa đọc được chi tiết sản phẩm. Bạn có thể thêm món.</Text>}
      {items.map((item, index) => (
        // The index plus row count keys a row; deleting a row remounts the ones below it.
        <LineRow key={`${items.length}-${index}`} item={item} index={index} currencyCode={currencyCode} money={money}
          startOpen={openNew === index} onChange={(next) => update(index, next)} onRemove={() => remove(index)} />
      ))}
      <Pressable accessibilityRole="button" onPress={add} style={styles.add}>
        <AppIcon name="plus" size={18} color={colors.primary} />
        <Text style={[figmaType.button, { color: colors.primary }]}>Thêm món</Text>
      </Pressable>
      {items.length > 0 && (
        <View style={styles.summary}>
          <View style={styles.summaryRow}>
            <Text style={[figmaType.bodySmall, { color: colors.muted }]}>Cộng các món</Text>
            <Text style={[figmaType.bodyStrong, styles.number, { color: colors.text }]}>{money(sum)}</Text>
          </View>
          {difference !== null && (
            <View style={[styles.check, { backgroundColor: matches ? colors.successSurface : colors.warningSurface }]}>
              <AppIcon name={matches ? "check-circle-outline" : "alert-circle-outline"} size={16} color={matches ? colors.success : colors.warning} />
              <Text style={[figmaType.bodySmall, { color: matches ? colors.success : colors.warning, flex: 1 }]}>
                {matches ? "Khớp với tổng tiền hoá đơn" : `Lệch ${money(Math.abs(difference))} so với tổng tiền. Hãy đối chiếu ảnh.`}
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function LineRow({ item, index, currencyCode, money, startOpen, onChange, onRemove }: {
  item: ReceiptDraftLine; index: number; currencyCode: string | null; money: (value: number) => string; startOpen: boolean;
  onChange: (item: ReceiptDraftLine) => void; onRemove: () => void;
}) {
  const { colors, styles } = useMobileStyles(createStyles);
  const mismatch = lineMismatch(item);
  const uncertain = !mismatch && item.confidence < 0.7;
  const [open, setOpen] = useState(startOpen || mismatch || uncertain);
  const [quantity, setQuantity] = useState(String(item.quantity));
  const [unitPrice, setUnitPrice] = useState(String(item.unitPrice));
  const [total, setTotal] = useState(String(item.total));
  const edit = (patch: Partial<ReceiptDraftLine>) => onChange({ ...item, ...patch, confidence: 1 });
  const hint = mismatch ? "Số lượng × đơn giá chưa khớp thành tiền. Hãy đối chiếu ảnh."
    : uncertain ? "Món này chưa chắc chắn. Hãy đối chiếu ảnh." : null;
  const numberField = (label: string, value: string, set: (text: string) => void, key: "quantity" | "unitPrice" | "total", decimal: boolean, wide: boolean) => (
    <View style={wide ? styles.cellWide : styles.cell}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={`${label} món ${index + 1}`}
        value={value}
        onEndEditing={({ nativeEvent }) => {
          if (parseLineNumber(nativeEvent.text, decimal) === null) set(String(item[key]));
        }}
        keyboardType={decimal ? "decimal-pad" : "number-pad"}
        onChangeText={(text) => {
          set(text);
          const parsed = parseLineNumber(text, decimal);
          if (parsed !== null) edit({ [key]: parsed });
        }}
        style={[styles.input, styles.number]}
      />
    </View>
  );

  if (!open) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`Sửa món ${index + 1}: ${item.name || "chưa có tên"}`} onPress={() => setOpen(true)} style={styles.line}>
        <View style={styles.lineCopy}>
          <Text numberOfLines={2} style={[figmaType.bodyStrong, { color: item.name ? colors.text : colors.muted }]}>{item.name || "Chưa có tên món"}</Text>
          <Text style={[figmaType.bodySmall, styles.number, { color: colors.muted }]}>{`${String(item.quantity).replace(".", ",")} × ${money(item.unitPrice)}`}</Text>
        </View>
        <Text style={[figmaType.bodyStrong, styles.number, { color: colors.text }]}>{money(item.total)}</Text>
        <AppIcon name="pencil-outline" size={16} color={colors.muted} />
      </Pressable>
    );
  }

  return (
    <View style={[styles.panel, hint ? styles.panelWarning : null]}>
      <View style={styles.panelHead}>
        <Text style={[figmaType.captionStrong, { color: colors.muted, flex: 1 }]}>{`Món ${index + 1}`}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Xoá món ${index + 1}`} onPress={onRemove} style={styles.iconButton}>
          <AppIcon name="trash-can-outline" size={18} color={colors.danger} />
        </Pressable>
      </View>
      <TextInput
        accessibilityLabel={`Tên món ${index + 1}`}
        value={item.name}
        onChangeText={(name) => edit({ name })}
        placeholder="Tên sản phẩm"
        placeholderTextColor={colors.muted}
        multiline
        style={[styles.input, styles.name]}
      />
      <View style={styles.numbers}>
        {numberField("SL", quantity, setQuantity, "quantity", true, false)}
        {numberField(currencyCode ? `Đơn giá (${currencyCode})` : "Đơn giá", unitPrice, setUnitPrice, "unitPrice", false, true)}
      </View>
      {numberField(currencyCode ? `Thành tiền (${currencyCode})` : "Thành tiền", total, setTotal, "total", false, true)}
      {hint && (
        <View style={styles.hint}>
          <AppIcon name="alert-circle-outline" size={16} color={colors.warning} />
          <Text style={[figmaType.bodySmall, { color: colors.warning, flex: 1 }]}>{hint}</Text>
        </View>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel={`Xong món ${index + 1}`} onPress={() => setOpen(false)} style={styles.done}>
        <AppIcon name="check" size={18} color={colors.onPrimary} />
        <Text style={[figmaType.button, { color: colors.onPrimary }]}>Xong</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: MobileThemeColors) => StyleSheet.create({
  list: { gap: 8 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  number: { fontVariant: ["tabular-nums"] },
  line: {
    flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingVertical: 10,
    borderBottomWidth: 1, borderStyle: "dashed", borderBottomColor: colors.border,
  },
  lineCopy: { flex: 1, minWidth: 0, gap: 2 },
  panel: { gap: 10, padding: 12, borderRadius: 16, backgroundColor: colors.canvas, borderWidth: 1, borderColor: colors.border },
  panelWarning: { borderColor: colors.warning },
  panelHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: -4 },
  iconButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", marginRight: -8 },
  name: { minHeight: 44, paddingVertical: 10 },
  numbers: { flexDirection: "row", gap: 8 },
  cell: { width: 76, gap: 4 },
  cellWide: { flex: 1, gap: 4 },
  label: { ...figmaType.bodySmall, color: colors.muted, fontSize: 12, lineHeight: 16 },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 12,
    ...figmaType.bodyStrong,
    color: colors.text,
  },
  hint: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  done: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, borderRadius: 20, backgroundColor: colors.primary },
  add: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 44, marginTop: 4,
    borderRadius: 14, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.primary,
  },
  summary: { gap: 8, paddingTop: 4 },
  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  check: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12 },
});
