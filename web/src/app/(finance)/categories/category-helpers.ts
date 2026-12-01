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

export function getCategoryPaperArt(name: string): string | null {
  const n = name.toLowerCase();
  if (n.includes("lương")) return "/paper/category-salary-v1.png";
  if (n.includes("thưởng")) return "/paper/category-bonus-v1.png";
  if (n.includes("đầu tư")) return "/paper/category-investment-v1.png";
  if (n.includes("quà")) return "/paper/category-gift-v1.png";
  if (n.includes("ăn") || n.includes("cafe") || n.includes("cà phê"))
    return "/paper/category-cafe-v1.png";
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
