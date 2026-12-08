"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { MenuItemImagePicker } from "@/components/menu/MenuItemImagePicker";
import { MenuSectionTabs } from "@/components/menu/MenuSectionTabs";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

const createItemSchema = z.object({
  categoryId: z.string().min(1, "Select a category"),
  name: z.string().min(2, "Item name is required"),
  nameGu: z.string().optional(),
  description: z.string().optional(),
  basePrice: z.coerce.number().positive("Price must be greater than 0"),
  foodLabel: z.enum(["VEG", "NON_VEG", "EGG", "VEGAN", "JAIN"]),
  imageUrl: z.string().optional(),
  prepTimeMinutes: z.coerce.number().int().positive().optional().or(z.literal("")),
});

type CreateItemValues = z.input<typeof createItemSchema>;

interface CategoryOption {
  id: string;
  name: string;
}

export default function NewMenuItemPage() {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [catsLoaded, setCatsLoaded] = useState(false);
  const [storageMsg, setStorageMsg] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateItemValues>({
    resolver: zodResolver(createItemSchema),
    defaultValues: {
      foodLabel: "VEG",
    },
  });

  useEffect(() => {
    apiFetch<CategoryOption[]>("/manager/menu/categories")
      .then(setCategories)
      .catch(() => {})
      .finally(() => setCatsLoaded(true));
    apiFetch<{ configured: boolean; message: string }>(
      "/manager/menu/storage/status",
    )
      .then((s) => {
        if (!s.configured) setStorageMsg(s.message);
      })
      .catch(() => {});
  }, []);

  async function onSubmit(raw: CreateItemValues) {
    setServerError(null);
    const parsed = createItemSchema.parse(raw);
    try {
      const created = await apiFetch<{ id: string }>("/manager/menu/items", {
        method: "POST",
        body: JSON.stringify({
          categoryId: parsed.categoryId,
          name: parsed.name,
          nameGu: parsed.nameGu?.trim() || undefined,
          description: parsed.description || undefined,
          basePrice: parsed.basePrice,
          foodLabel: parsed.foodLabel,
          isVeg: parsed.foodLabel !== "NON_VEG" && parsed.foodLabel !== "EGG",
          imageUrl: parsed.imageUrl?.trim() || undefined,
          prepTimeMinutes:
            typeof parsed.prepTimeMinutes === "number"
              ? parsed.prepTimeMinutes
              : undefined,
        }),
      });
      router.push(`/manager/menu/items/${created.id}`);
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : "Failed to create menu item",
      );
    }
  }

  return (
    <ProtectedPortalShell
      title="New Menu Item"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <MenuSectionTabs />
      <div className="w-full rounded-lg border bg-white p-4 sm:p-6">
        {catsLoaded && categories.length === 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-800">
            <span>
              You don&apos;t have any menu categories yet. Please create a category first before adding items.
            </span>
            <Link
              href="/manager/menu/categories"
              className="rounded bg-blue-700 px-2.5 py-1 font-medium text-white hover:bg-blue-800"
            >
              Create Category →
            </Link>
          </div>
        )}
        {storageMsg && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {storageMsg}
          </div>
        )}
        {serverError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700">
              Category
            </label>
            <CustomSelect
              value={watch("categoryId") ?? ""}
              onChange={(val) =>
                setValue("categoryId", val, { shouldValidate: true })
              }
              placeholder="Select category..."
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
              className="mt-1"
            />
            {errors.categoryId && (
              <p className="mt-1 text-xs text-red-600">
                {errors.categoryId.message}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-neutral-700">
                Item Name (English)
              </label>
              <input
                {...register("name")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                placeholder="e.g. Pizza"
              />
              {errors.name && (
                <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700">
                Gujarati Name (ગુજરાતી નામ - Optional)
              </label>
              <input
                {...register("nameGu")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                placeholder="e.g. પિઝા"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700">
              Description
            </label>
            <textarea
              {...register("description")}
              rows={2}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-neutral-700">
                Base Price (₹)
              </label>
              <input
                type="number"
                step="0.01"
                {...register("basePrice")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
              {errors.basePrice && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.basePrice.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700">
                Food Label
              </label>
              <CustomSelect
                value={watch("foodLabel") ?? "VEG"}
                onChange={(val) =>
                  setValue("foodLabel", val as CreateItemValues["foodLabel"], {
                    shouldValidate: true,
                  })
                }
                options={[
                  { value: "VEG", label: "VEG" },
                  { value: "NON_VEG", label: "NON_VEG" },
                  { value: "EGG", label: "EGG" },
                  { value: "VEGAN", label: "VEGAN" },
                  { value: "JAIN", label: "JAIN" },
                ]}
                className="mt-1"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700">
                Prep Time (mins)
              </label>
              <input
                type="number"
                {...register("prepTimeMinutes")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>
          </div>

          <MenuItemImagePicker
            value={watch("imageUrl") ?? ""}
            onChange={(val) => setValue("imageUrl", val)}
          />

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              {isSubmitting ? "Creating..." : "Create Item & Configure Variants"}
            </button>
            <Link
              href="/manager/menu/items"
              className="rounded-lg border px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </ProtectedPortalShell>
  );
}
