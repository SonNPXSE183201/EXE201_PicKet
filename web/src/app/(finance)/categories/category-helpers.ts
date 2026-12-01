import type { Category } from "@picket/domain";

export const CATEGORY_KIND_LABELS: Record<Category["kind"], string> = {
  expense: "Khoản chi",
  income: "Khoản thu",
  both: "Cả hai",
};

export const CATEGORY_COLOR_PRESETS = [
  { hex: "#E88873", label: "San hô" },
  { hex: "#6CA9BC", label: "Xanh pastel" },
  { hex: "#6BAE7A", label: "Xanh lá" },
  { hex: "#A886C8", label: "Tím oải hương" },
  { hex: "#96606D", label: "Hồng mận" },
  { hex: "#D69E4E", label: "Vàng ấm" },
] as const;

export interface CategoryIconOption {
  id: string;
  label: string;
  src: string;
}

export const CATEGORY_ICON_OPTIONS: readonly CategoryIconOption[] = [
  { id: "shopping", label: "Mua sắm", src: "/paper/category-shopping-v1.png" },
  { id: "food", label: "Ăn uống", src: "/paper/pocket-food-v2.png" },
  { id: "cafe", label: "Cà phê", src: "/paper/category-cafe-v1.png" },
  { id: "groceries", label: "Đi chợ", src: "/paper/category-groceries-v1.png" },
  { id: "vehicle", label: "Di chuyển", src: "/paper/category-vehicle-v1.png" },
  { id: "bills", label: "Hóa đơn", src: "/paper/category-bills-v1.png" },
  { id: "home", label: "Nhà cửa", src: "/paper/category-home-v1.png" },
  { id: "health", label: "Y tế", src: "/paper/category-health-v1.png" },
  { id: "education", label: "Học tập", src: "/paper/category-education-v1.png" },
  { id: "leisure", label: "Giải trí", src: "/paper/category-gaming-v1.png" },
  { id: "travel", label: "Du lịch", src: "/paper/category-travel-v1.png" },
  { id: "beauty", label: "Làm đẹp", src: "/paper/category-beauty-v1.png" },
  { id: "fitness", label: "Thể thao", src: "/paper/category-fitness-v1.png" },
  { id: "pet", label: "Thú cưng", src: "/paper/category-pet-v1.png" },
  { id: "security", label: "Bảo hiểm", src: "/paper/category-security-v1.png" },
  { id: "salary", label: "Lương", src: "/paper/category-salary-v1.png" },
  { id: "bonus", label: "Thưởng", src: "/paper/category-bonus-v1.png" },
  { id: "investment", label: "Đầu tư", src: "/paper/category-investment-v1.png" },
  { id: "savings", label: "Tiết kiệm", src: "/paper/category-savings-v1.png" },
  { id: "gift", label: "Quà tặng", src: "/paper/category-gift-v1.png" },
] as const;

const ICON_SRC_BY_ID: Record<string, string> = Object.fromEntries(
  CATEGORY_ICON_OPTIONS.map((item) => [item.id, item.src]),
);

const ICON_ALIASES: Record<string, string> = {
  transport: "/paper/category-vehicle-v1.png",
  gaming: "/paper/category-gaming-v1.png",
  music: "/paper/category-gaming-v1.png",
};

export function getCategoryIconArt(icon: string | null | undefined): string | null {
  const key = (icon ?? "").trim().toLowerCase();
  if (!key) return null;
  return ICON_SRC_BY_ID[key] ?? ICON_ALIASES[key] ?? null;
}

export function getCategoryPaperArt(
  name: string,
  icon?: string | null,
): string | null {
  const byIcon = getCategoryIconArt(icon);
  if (byIcon) return byIcon;
  const n = name.toLowerCase();
  if (n.includes("lương")) return "/paper/category-salary-v1.png";
  if (n.includes("thưởng")) return "/paper/category-bonus-v1.png";
  if (n.includes("đầu tư")) return "/paper/category-investment-v1.png";
  if (n.includes("quà")) return "/paper/category-gift-v1.png";
  if (n.includes("cà phê") || n.includes("cafe"))
    return "/paper/category-cafe-v1.png";
  if (n.includes("ăn")) return "/paper/pocket-food-v2.png";
  if (n.includes("chợ") || n.includes("thực phẩm") || n.includes("sinh hoạt"))
    return "/paper/category-groceries-v1.png";
  if (n.includes("xe") || n.includes("đi lại") || n.includes("di chuyển"))
    return "/paper/category-vehicle-v1.png";
  if (n.includes("hóa đơn") || n.includes("hoá đơn") || n.includes("điện") || n.includes("nước"))
    return "/paper/category-bills-v1.png";
  if (n.includes("mua sắm") || n.includes("shopping"))
    return "/paper/category-shopping-v1.png";
  if (n.includes("sức khỏe") || n.includes("sức khoẻ") || n.includes("thuốc") || n.includes("y tế"))
    return "/paper/category-health-v1.png";
  if (n.includes("học") || n.includes("giáo dục"))
    return "/paper/category-education-v1.png";
  if (n.includes("nhà")) return "/paper/category-home-v1.png";
  if (n.includes("làm đẹp")) return "/paper/category-beauty-v1.png";
  if (n.includes("thể thao") || n.includes("gym"))
    return "/paper/category-fitness-v1.png";
  if (n.includes("giải trí") || n.includes("game"))
    return "/paper/category-gaming-v1.png";
  if (n.includes("du lịch")) return "/paper/category-travel-v1.png";
  if (n.includes("tiết kiệm")) return "/paper/category-savings-v1.png";
  if (n.includes("thú cưng") || n.includes("pet"))
    return "/paper/category-pet-v1.png";
  if (n.includes("bảo hiểm")) return "/paper/category-security-v1.png";
  return null;
}

export function pickCategoryFallbackIcon(kind: Category["kind"], name: string): string {
  const n = name.toLowerCase();
  if (n.includes("gia đình") || n.includes("bạn")) return "users";
  if (n.includes("bảo hiểm") || n.includes("an toàn")) return "shield";
  if (n.includes("học") || n.includes("sách")) return "book";
  if (kind === "income") return "wallet";
  if (kind === "both") return "transfer";
  return "grid";
}

export function normalizeHexColor(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toUpperCase();
  return "#96606D";
}

export function normalizeCategoryIconId(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim().toLowerCase();
  if (trimmed && (trimmed in ICON_SRC_BY_ID || trimmed in ICON_ALIASES)) {
    return trimmed === "transport" ? "vehicle" : trimmed === "gaming" || trimmed === "music" ? "leisure" : trimmed;
  }
  return "shopping";
}

export function validateCategoryFormInput(input: {
  name: string;
  color: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = input.name.trim();
  if (!name) {
    errors.name = "Vui lòng nhập tên danh mục.";
  } else if (name.length > 80) {
    errors.name = "Tên danh mục tối đa 80 ký tự.";
  }
  if (input.color && input.color.length > 16) {
    errors.color = "Mã màu không hợp lệ.";
  }
  return errors;
}
