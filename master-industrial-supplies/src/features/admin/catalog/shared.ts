import { toCatalogError, type CatalogErrorCode } from "./service";
import { MAX_IMAGE_BYTES, MAX_LOGO_BYTES, type Message } from "./validation";

// Shared helpers of the staff catalog screens (products and brands).

export type Text = (en: string, ar: string) => string;
export const say = (text: Text, m: Message) => text(m[0], m[1]);
export const secondary =
  "inline-flex items-center justify-center gap-2 border px-4 py-2 text-sm font-semibold hover:border-primary disabled:cursor-not-allowed disabled:opacity-40";
export const danger =
  "inline-flex items-center justify-center gap-2 border border-destructive px-4 py-2 text-sm font-semibold text-destructive disabled:opacity-40";
export const catalogKey = ["admin", "catalog"] as const;

export function errorMessage(code: CatalogErrorCode): Message {
  switch (code) {
    case "not_authorized":
    case "not_authenticated":
      return [
        "You are not authorized to change the catalog.",
        "ليست لديك صلاحية تعديل الكتالوج.",
      ];
    case "duplicate_sku":
      return ["This SKU is already used.", "رمز الصنف (SKU) مستخدم مسبقاً."];
    case "duplicate_slug":
      return [
        "This URL slug is already used by another product.",
        "هذا المعرّف مستخدم لمنتج آخر.",
      ];
    case "duplicate_brand":
      return [
        "A brand with this name already exists.",
        "توجد علامة بهذا الاسم.",
      ];
    case "invalid_status_transition":
      return [
        "That status change is not allowed. Restore an archived product to draft first.",
        "تغيير الحالة هذا غير مسموح. أعد المنتج المؤرشف إلى مسودة أولاً.",
      ];
    case "publish_requires_default_variant":
      return [
        "Add an active default variant before publishing.",
        "أضف صنفاً افتراضياً نشطاً قبل النشر.",
      ];
    case "reason_required":
      return ["A reason is required.", "السبب مطلوب."];
    case "invalid_quantity":
      return ["Enter valid whole numbers.", "أدخل أعداداً صحيحة."];
    case "stock_changed":
      return [
        "Stock changed since you opened this form. Reload and try again.",
        "تغير المخزون منذ فتح النموذج. أعد التحميل وحاول مجدداً.",
      ];
    case "below_reserved":
      return [
        "On-hand cannot be below the quantity reserved by orders.",
        "لا يمكن أن تقل الكمية المتوفرة عن الكمية المحجوزة للطلبات.",
      ];
    case "brand_parent_too_deep":
      return [
        "A sub-brand cannot be a parent. Choose a top-level brand.",
        "لا يمكن أن تكون العلامة الفرعية علامة رئيسية. اختر علامة رئيسية.",
      ];
    case "brand_has_sub_brands":
      return [
        "This brand has sub-brands, so it cannot have a parent.",
        "لهذه العلامة علامات فرعية، لذا لا يمكن ربطها بعلامة رئيسية.",
      ];
    case "brand_parent_not_found":
      return [
        "The parent brand no longer exists.",
        "العلامة الرئيسية غير موجودة.",
      ];
    case "logo_type":
      return [
        "Only PNG, WebP or SVG logos are accepted.",
        "تُقبل الشعارات بصيغة PNG أو WebP أو SVG فقط.",
      ];
    case "logo_too_large":
      return [
        `The logo is larger than ${MAX_LOGO_BYTES / 1024 / 1024} MB.`,
        `حجم الشعار أكبر من ${MAX_LOGO_BYTES / 1024 / 1024} ميغابايت.`,
      ];
    case "logo_unsafe":
      return [
        "This SVG contains scripts, links or embedded content. Use the official file or a PNG.",
        "يحتوي ملف SVG على نصوص برمجية أو روابط أو محتوى مضمّن. استخدم الملف الرسمي أو PNG.",
      ];
    case "image_type":
      return [
        "Only JPEG, PNG or WebP images are accepted.",
        "تُقبل صور JPEG أو PNG أو WebP فقط.",
      ];
    case "image_too_large":
      return [
        `The image is larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`,
        `حجم الصورة أكبر من ${MAX_IMAGE_BYTES / 1024 / 1024} ميغابايت.`,
      ];
    case "image_empty":
    case "image_unreadable":
      return ["The image could not be read.", "تعذرت قراءة الصورة."];
    case "upload_failed":
      return [
        "The upload failed. Nothing was saved; try again.",
        "فشل الرفع. لم يُحفظ شيء؛ حاول مجدداً.",
      ];
    case "invalid_input":
      return [
        "Some values were rejected. Check the form.",
        "تم رفض بعض القيم. راجع النموذج.",
      ];
    case "network":
      return [
        "Network problem. Check your connection and retry.",
        "مشكلة في الاتصال. تحقق من الشبكة وأعد المحاولة.",
      ];
    default:
      return [
        "Something went wrong. Nothing was changed; you can retry.",
        "حدث خطأ. لم يتغير شيء؛ يمكنك إعادة المحاولة.",
      ];
  }
}

/** Runs an action and returns a user-facing error message, or null on success. */
export async function attempt(action: () => Promise<unknown>) {
  try {
    await action();
    return null;
  } catch (error) {
    return errorMessage(toCatalogError(error).code);
  }
}
