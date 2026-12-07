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

/**
 * Editable rows for the receipt review: name, quantity, unit price and line total. A row the
 * user edited is trusted (confidence 1); a row whose qty x unit price disagrees with its total
 * shows a warning but is never corrected automatically.
 */
export function ReceiptLineEditor({ items, onChange, currencyCode }: {
  items: ReceiptDraftLine[];
  onChange: (items: ReceiptDraftLine[]) => void;
  currencyCode: string | null;
}) {
  const { colors, styles } = useMobileStyles(createStyles);
  const update = (index: number, next: ReceiptDraftLine) => onChange(items.map((item, i) => (i === index ? next : item)));
  const remove = (index: number) => onChange(items.filter((_, i) => i !== index));
  const add = () => onChange([...items, { name: "", quantity: 1, unitPrice: 0, total: 0, confidence: 1 }]);
  const sum = items.reduce((acc, item) => acc + item.total, 0);
  return (
    <View style={styles.list}>
      {items.map((item, index) => (
        // The index plus row count keys a row; deleting a row remounts the ones below it.
        <LineRow key={`${items.length}-${index}`} item={item} index={index} currencyCode={currencyCode}
          onChange={(next) => update(index, next)} onRemove={() => remove(index)} />
      ))}
      {items.length === 0 && <Text style={[figmaType.bodySmall, { color: colors.muted }]}>Chưa đọc được chi tiết sản phẩm. Bạn có thể thêm món.</Text>}
      <View style={styles.footer}>
        <Pressable accessibilityRole="button" onPress={add} style={styles.add}>
          <AppIcon name="plus" size={16} color={colors.primary} />
          <Text style={[figmaType.captionStrong, { color: colors.primary }]}>Thêm món</Text>
        </Pressable>
        {items.length > 0 && <Text style={[figmaType.bodySmall, { color: colors.muted }]}>
          Cộng các món: {currencyCode ? `${sum} ${currencyCode}` : formatMoney(sum, "vi", "VND")}
        </Text>}
      </View>
    </View>
  );
}

function LineRow({ item, index, currencyCode, onChange, onRemove }: {
  item: ReceiptDraftLine; index: number; currencyCode: string | null;
  onChange: (item: ReceiptDraftLine) => void; onRemove: () => void;
}) {
  const { colors, styles } = useMobileStyles(createStyles);
  const [quantity, setQuantity] = useState(String(item.quantity));
  const [unitPrice, setUnitPrice] = useState(String(item.unitPrice));
  const [total, setTotal] = useState(String(item.total));
  const edit = (patch: Partial<ReceiptDraftLine>) => onChange({ ...item, ...patch, confidence: 1 });
  const numberField = (label: string, value: string, set: (text: string) => void, key: "quantity" | "unitPrice" | "total", decimal: boolean) => (
    <View style={styles.cell}>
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
        style={styles.input}
      />
    </View>
  );
  const mismatch = lineMismatch(item);
  return (
    <View style={styles.row}>
      <View style={styles.nameRow}>
        <TextInput
          accessibilityLabel={`Tên món ${index + 1}`}
          value={item.name}
          onChangeText={(name) => edit({ name })}
          placeholder="Tên sản phẩm"
          placeholderTextColor={colors.muted}
          multiline
          style={[styles.input, styles.name]}
        />
        <Pressable accessibilityRole="button" accessibilityLabel={`Xoá món ${index + 1}`} onPress={onRemove} style={styles.remove}>
          <AppIcon name="close" size={18} color={colors.muted} />
        </Pressable>
      </View>
      <View style={styles.numbers}>
        {numberField("SL", quantity, setQuantity, "quantity", true)}
        {numberField(currencyCode ? `Đơn giá (${currencyCode})` : "Đơn giá", unitPrice, setUnitPrice, "unitPrice", false)}
        {numberField(currencyCode ? `Thành tiền (${currencyCode})` : "Thành tiền", total, setTotal, "total", false)}
      </View>
      {mismatch
        ? <Text style={[figmaType.bodySmall, { color: colors.warning }]}>Số lượng × đơn giá chưa khớp thành tiền. Hãy đối chiếu ảnh.</Text>
        : item.confidence < 0.7 && <Text style={[figmaType.bodySmall, { color: colors.warning }]}>Món này chưa chắc chắn. Hãy đối chiếu ảnh.</Text>}
    </View>
  );
}

const createStyles = (colors: MobileThemeColors) => StyleSheet.create({
  list: { gap: 12 },
  row: { gap: 6, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  nameRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  name: { flex: 1, minHeight: 40, paddingVertical: 8 },
  remove: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  numbers: { flexDirection: "row", gap: 6 },
  cell: { flex: 1, gap: 2 },
  label: { ...figmaType.bodySmall, color: colors.muted, fontSize: 11, lineHeight: 16 },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 40,
    paddingHorizontal: 10,
    ...figmaType.bodyStrong,
    color: colors.text,
  },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  add: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40 },
});
