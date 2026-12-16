import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Images } from "lucide-react";
import { button, input, panel, useText } from "@/features/store/ui";
import type { CatalogAdminApi, ProductListRow } from "./service";
import { attempt, catalogKey, errorMessage, say } from "./shared";
import { checkImageFile, matchImageFile, type Message } from "./validation";

// Bulk photo upload: suppliers name photos after the product reference, so each file is matched
// to its product by name, previewed, then uploaded one by one through the normal image upload
// (same checks and Storage policies as the single upload).

type Planned = {
  file: File;
  product: ProductListRow | null;
  problem: Message | null;
  skip: boolean;
};

type Result = { name: string; ok: boolean; message: string };

export function BulkImages({ api }: { api: CatalogAdminApi }) {
  const text = useText();
  const queryClient = useQueryClient();
  const [brand, setBrand] = useState("");
  const [skipExisting, setSkipExisting] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const brands = useQuery({
    queryKey: [...catalogKey, "brands"],
    queryFn: () => api.listBrands(),
  });

  // The same query as the unfiltered product list, so the two share their cache.
  const productList = useQuery({
    queryKey: [...catalogKey, "products", "", ""],
    queryFn: () => api.listProducts({}),
  });
  const products: ProductListRow[] = productList.data ?? [];
  const pool = products.filter((p) => !brand || p.brand === brand);
  const plan: Planned[] = [];
  for (const file of [...files].sort((a, b) => a.name.localeCompare(b.name))) {
    const fileProblem = checkImageFile(file);
    const match = matchImageFile(file.name, pool);
    if (match.kind !== "match") {
      plan.push({
        file,
        product: null,
        skip: true,
        problem:
          match.kind === "none"
            ? ["No product with this reference.", "لا يوجد منتج بهذا المرجع."]
            : [
                `Matches ${match.productIds.length} products; rename the file or choose a brand.`,
                `يطابق ${match.productIds.length} منتجات؛ أعد تسمية الملف أو اختر علامة.`,
              ],
      });
      continue;
    }
    const product = pool.find((p) => p.id === match.productId)!;
    const hasPhotos = (product.image_count ?? 0) > 0;
    const skip = !!fileProblem || (skipExisting && hasPhotos);
    plan.push({
      file,
      product,
      skip,
      problem: fileProblem
        ? errorMessage(fileProblem)
        : skipExisting && hasPhotos
          ? ["Already has photos (skipped).", "لديه صور بالفعل (تم التخطي)."]
          : null,
    });
  }
  const toUpload = plan.filter((p) => !p.skip && p.product);

  async function run() {
    setBusy(true);
    setResults([]);
    setProgress(0);
    const done: Result[] = [];
    for (const [index, item] of toUpload.entries()) {
      const failure = await attempt(() =>
        api.uploadImage(item.product!.id, item.file),
      );
      done.push({
        name: item.file.name,
        ok: !failure,
        message: failure
          ? say(text, failure)
          : text(
              `Added to ${item.product!.name_en}`,
              `أضيفت إلى ${item.product!.name_ar}`,
            ),
      });
      setProgress(index + 1);
    }
    setResults(done);
    setFiles([]);
    setBusy(false);
    await queryClient.invalidateQueries({
      queryKey: [...catalogKey, "products"],
    });
  }

  return (
    <section
      className={`${panel} space-y-4`}
      aria-label={text("Upload photos by reference", "رفع الصور حسب المرجع")}
    >
      <h3 className="flex items-center gap-2 font-display text-xl font-bold">
        <Images size={20} />
        {text("Upload photos by reference", "رفع الصور حسب المرجع")}
      </h3>
      <p className="text-sm text-muted-foreground">
        {text(
          'Select many photos at once. Each file is matched to the product with the same reference: "TG-2K.jpg" goes to TG-2K; "TG-2K-2.jpg" adds a second photo. Check the preview, then upload.',
          'اختر عدة صور دفعة واحدة. تُطابق كل صورة مع المنتج الذي يحمل المرجع نفسه: "TG-2K.jpg" للمنتج TG-2K، و"TG-2K-2.jpg" تضيف صورة ثانية. راجع المعاينة ثم ارفع.',
        )}
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{text("Brand", "العلامة")}</span>
          <select
            className={input}
            name="bulk-brand"
            value={brand}
            disabled={busy}
            onChange={(e) => setBrand(e.target.value)}
          >
            <option value="">{text("All brands", "كل العلامات")}</option>
            {(brands.data ?? []).map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={skipExisting}
            disabled={busy}
            onChange={(e) => setSkipExisting(e.target.checked)}
          />
          {text(
            "Skip products that already have photos",
            "تخطي المنتجات التي لديها صور",
          )}
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{text("Photos", "الصور")}</span>
          <input
            type="file"
            name="bulk-images"
            multiple
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            className="block text-sm"
            onChange={(e) => {
              setFiles([...(e.target.files ?? [])]);
              setResults([]);
              e.target.value = "";
            }}
          />
        </label>
      </div>

      {files.length > 0 && (
        <>
          <p className="text-sm font-semibold" role="status">
            {text(
              `${files.length} files: ${toUpload.length} to upload, ${plan.length - toUpload.length} skipped.`,
              `${files.length} ملفات: ${toUpload.length} للرفع، ${plan.length - toUpload.length} متخطاة.`,
            )}
          </p>
          <div className="max-h-72 overflow-y-auto border">
            <table className="w-full text-sm">
              <tbody className="divide-y">
                {plan.map((item) => (
                  <tr key={item.file.name} data-file={item.file.name}>
                    <td className="p-2 font-mono text-xs" dir="ltr">
                      {item.file.name}
                    </td>
                    <td className="p-2">{item.product?.name_en ?? "—"}</td>
                    <td
                      className={`p-2 text-xs ${item.skip ? "text-muted-foreground" : "text-primary"}`}
                    >
                      {item.problem
                        ? say(text, item.problem)
                        : text("Will upload", "سيتم الرفع")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className={button}
            disabled={busy || !toUpload.length}
            onClick={() => void run()}
          >
            {busy
              ? text(
                  `Uploading ${progress}/${toUpload.length}…`,
                  `جارٍ الرفع ${progress}/${toUpload.length}…`,
                )
              : text(
                  `Upload ${toUpload.length} photos`,
                  `رفع ${toUpload.length} صورة`,
                )}
          </button>
        </>
      )}

      {results.length > 0 && (
        <div role="status" className="space-y-2 text-sm">
          <p className="font-semibold">
            {text(
              `Done: ${results.filter((r) => r.ok).length} uploaded, ${results.filter((r) => !r.ok).length} failed.`,
              `تم: رُفعت ${results.filter((r) => r.ok).length}، وفشلت ${results.filter((r) => !r.ok).length}.`,
            )}
          </p>
          {results.some((r) => !r.ok) && (
            <ul className="space-y-1 text-destructive">
              {results
                .filter((r) => !r.ok)
                .map((r) => (
                  <li key={r.name}>
                    <span dir="ltr">{r.name}</span>: {r.message}
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
