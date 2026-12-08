"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { MenuItemImagePicker } from "@/components/menu/MenuItemImagePicker";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

const editItemSchema = z.object({
  name: z.string().min(2),
  nameGu: z.string().optional(),
  description: z.string().optional(),
  basePrice: z.coerce.number().positive(),
  foodLabel: z.enum(["VEG", "NON_VEG", "EGG", "VEGAN", "JAIN"]),
  imageUrl: z.string().optional(),
  isAvailable: z.boolean(),
});

type EditItemValues = z.input<typeof editItemSchema>;

interface VariantRow {
  id: string;
  name: string;
  price: string;
  isDefault: boolean;
  isActive: boolean;
}

interface AddonOptionRow {
  id: string;
  name: string;
  price: string;
  isActive: boolean;
}

interface AddonGroupRow {
  id: string;
  name: string;
  isRequired: boolean;
  minSelections: number;
  maxSelections: number;
  options: AddonOptionRow[];
}

interface ItemDetail {
  id: string;
  name: string;
  nameGu: string | null;
  description: string | null;
  basePrice: string;
  foodLabel: "VEG" | "NON_VEG" | "EGG" | "VEGAN" | "JAIN" | null;
  imageUrl: string | null;
  isAvailable: boolean;
  variants: VariantRow[];
  addonGroups: AddonGroupRow[];
}

function MenuItemDetailContent() {
  const params = useParams<{ id: string }>();
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [varName, setVarName] = useState("");
  const [varPrice, setVarPrice] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupMin, setGroupMin] = useState("0");
  const [groupMax, setGroupMax] = useState("1");
  const [groupRequired, setGroupRequired] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { isSubmitting },
  } = useForm<EditItemValues>({
    resolver: zodResolver(editItemSchema),
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<ItemDetail>(
        `/manager/menu/items/${params.id}`,
      );
      setItem(data);
      reset({
        name: data.name,
        nameGu: data.nameGu ?? "",
        description: data.description ?? "",
        basePrice: Number(data.basePrice),
        foodLabel: data.foodLabel ?? "VEG",
        imageUrl: data.imageUrl ?? "",
        isAvailable: data.isAvailable,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load item");
    } finally {
      setLoading(false);
    }
  }, [params.id, reset]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSaveItem(raw: EditItemValues) {
    setMessage(null);
    setError(null);
    const parsed = editItemSchema.parse(raw);
    try {
      await apiFetch(`/manager/menu/items/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...parsed,
          nameGu: parsed.nameGu?.trim() ?? "",
          imageUrl: parsed.imageUrl ?? "",
        }),
      });
      setMessage("Item updated.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Update failed");
    }
  }

  async function addVariant(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch(`/manager/menu/items/${params.id}/variants`, {
        method: "POST",
        body: JSON.stringify({
          name: varName,
          price: Number(varPrice),
        }),
      });
      setVarName("");
      setVarPrice("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add variant");
    }
  }

  async function deleteVariant(variantId: string) {
    setError(null);
    try {
      await apiFetch(`/manager/menu/items/${params.id}/variants/${variantId}`, {
        method: "DELETE",
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete");
    }
  }

  async function addAddonGroup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch(`/manager/menu/items/${params.id}/addon-groups`, {
        method: "POST",
        body: JSON.stringify({
          name: groupName,
          isRequired: groupRequired,
          minSelections: Number(groupMin),
          maxSelections: Number(groupMax),
        }),
      });
      setGroupName("");
      setGroupMin("0");
      setGroupMax("1");
      setGroupRequired(false);
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to add add-on group",
      );
    }
  }

  async function addAddonOption(groupId: string) {
    const name = window.prompt("Add-on option name (e.g. Extra Cheese):");
    if (!name) return;
    const priceStr = window.prompt("Additional price in ₹ (e.g. 40):", "0");
    if (priceStr === null) return;
    setError(null);
    try {
      await apiFetch(`/manager/menu/items/${params.id}/addons`, {
        method: "POST",
        body: JSON.stringify({
          groupId,
          name,
          price: Number(priceStr),
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add option");
    }
  }

  return (
    <ProtectedPortalShell
      title={item ? item.name : "Menu Item"}
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="mb-4">
        <Link
          href="/manager/menu/items"
          className="text-sm text-neutral-600 hover:underline"
        >
          ← Back to Menu Items
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
          {message}
        </div>
      )}

      {loading || !item ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading item...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-lg border bg-white p-6">
            <h2 className="mb-4 text-lg font-semibold">Edit Item</h2>
            <form onSubmit={handleSubmit(onSaveItem)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-neutral-600">
                    Name (English)
                  </label>
                  <input
                    {...register("name")}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600">
                    Gujarati Name (ગુજરાતી નામ)
                  </label>
                  <input
                    {...register("nameGu")}
                    placeholder="e.g. પિઝા"
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600">
                  Description
                </label>
                <textarea
                  {...register("description")}
                  rows={2}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>
              <MenuItemImagePicker
                value={watch("imageUrl") ?? ""}
                onChange={(val) => setValue("imageUrl", val)}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-neutral-600">
                    Base Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    {...register("basePrice")}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600">
                    Food Label
                  </label>
                  <CustomSelect
                    value={watch("foodLabel") ?? "VEG"}
                    onChange={(val) =>
                      setValue(
                        "foodLabel",
                        val as EditItemValues["foodLabel"],
                        { shouldValidate: true },
                      )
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
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" {...register("isAvailable")} />
                Available for ordering
              </label>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
              >
                {isSubmitting ? "Saving..." : "Save Item"}
              </button>
            </form>
          </section>

          <section className="space-y-6">
            <div className="rounded-lg border bg-white p-6">
              <h2 className="text-lg font-semibold">
                Variants (Final Item Price)
              </h2>
              <form onSubmit={addVariant} className="mt-3 flex gap-2">
                <input
                  value={varName}
                  onChange={(e) => setVarName(e.target.value)}
                  placeholder="e.g. Large"
                  required
                  className="flex-1 rounded-lg border px-3 py-1.5 text-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  value={varPrice}
                  onChange={(e) => setVarPrice(e.target.value)}
                  placeholder="₹ Price"
                  required
                  className="w-28 rounded-lg border px-3 py-1.5 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white"
                >
                  Add
                </button>
              </form>
              <ul className="mt-3 divide-y text-sm">
                {item.variants.length === 0 ? (
                  <li className="py-2 text-xs text-neutral-500">
                    No variants added.
                  </li>
                ) : (
                  item.variants.map((v) => (
                    <li
                      key={v.id}
                      className="flex items-center justify-between py-2"
                    >
                      <span>
                        {v.name} — ₹{v.price}
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteVariant(v.id)}
                        className="text-xs text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>

            <div className="rounded-lg border bg-white p-6">
              <h2 className="text-lg font-semibold">Add-on Groups &amp; Options</h2>
              <form onSubmit={addAddonGroup} className="mt-3 space-y-2">
                <div className="flex gap-2">
                  <input
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="Group name (e.g. Extra Toppings)"
                    required
                    className="flex-1 rounded-lg border px-3 py-1.5 text-sm"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white"
                  >
                    Add Group
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600">
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={groupRequired}
                      onChange={(e) => {
                        setGroupRequired(e.target.checked);
                        if (e.target.checked && Number(groupMin) < 1) {
                          setGroupMin("1");
                        }
                      }}
                    />
                    Required
                  </label>
                  <label>
                    Min:
                    <input
                      type="number"
                      min="0"
                      value={groupMin}
                      onChange={(e) => setGroupMin(e.target.value)}
                      className="ml-1 w-14 rounded border px-1.5 py-0.5"
                    />
                  </label>
                  <label>
                    Max:
                    <input
                      type="number"
                      min="1"
                      value={groupMax}
                      onChange={(e) => setGroupMax(e.target.value)}
                      className="ml-1 w-14 rounded border px-1.5 py-0.5"
                    />
                  </label>
                </div>
              </form>

              <div className="mt-4 space-y-3">
                {item.addonGroups.length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    No add-on groups added.
                  </p>
                ) : (
                  item.addonGroups.map((g) => (
                    <div key={g.id} className="rounded border p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium">{g.name}</p>
                          <p className="text-xs text-neutral-500">
                            {g.isRequired ? "Required" : "Optional"} · min{" "}
                            {g.minSelections}, max {g.maxSelections}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => addAddonOption(g.id)}
                          className="rounded border px-2 py-1 text-xs font-medium hover:bg-neutral-50"
                        >
                          + Option
                        </button>
                      </div>
                      {g.options.length > 0 && (
                        <ul className="mt-2 space-y-1 border-t pt-2 text-xs text-neutral-700">
                          {g.options.map((o) => (
                            <li key={o.id} className="flex justify-between">
                              <span>{o.name}</span>
                              <span>+₹{o.price}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </ProtectedPortalShell>
  );
}

export default function MenuItemDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-neutral-500">
          Loading menu item...
        </div>
      }
    >
      <MenuItemDetailContent />
    </Suspense>
  );
}
