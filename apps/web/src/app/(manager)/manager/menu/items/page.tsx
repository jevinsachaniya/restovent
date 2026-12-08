"use client";

import { ImageIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { MenuSectionTabs } from "@/components/menu/MenuSectionTabs";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface CategoryOption {
  id: string;
  name: string;
}

interface MenuItemRow {
  id: string;
  name: string;
  nameGu: string | null;
  basePrice: string;
  isVeg: boolean;
  foodLabel: string | null;
  imageUrl: string | null;
  isAvailable: boolean;
  isActive: boolean;
  category: { id: string; name: string };
  variants: { id: string }[];
  addonGroups: { id: string }[];
}

export default function ManagerMenuItemsPage() {
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (categoryId) params.set("categoryId", categoryId);

      const [itemList, catList] = await Promise.all([
        apiFetch<MenuItemRow[]>(`/manager/menu/items?${params.toString()}`),
        apiFetch<CategoryOption[]>("/manager/menu/categories"),
      ]);
      setItems(itemList);
      setCategories(catList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load items");
    } finally {
      setLoading(false);
    }
  }, [categoryId, search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleAvailability(item: MenuItemRow) {
    setBusyId(item.id);
    setError(null);
    try {
      await apiFetch(`/manager/menu/items/${item.id}/availability`, {
        method: "PATCH",
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: MenuItemRow) {
    if (
      !window.confirm(
        `Archive menu item "${item.name}"? Historical order records remain safe.`,
      )
    ) {
      return;
    }
    setBusyId(item.id);
    setError(null);
    try {
      await apiFetch(`/manager/menu/items/${item.id}`, {
        method: "DELETE",
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Delete failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ProtectedPortalShell
      title="Menu Items"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <MenuSectionTabs />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search menu items..."
            className="w-60 rounded-lg border bg-white px-3 py-2 text-sm"
          />
          <CustomSelect
            value={categoryId}
            onChange={setCategoryId}
            placeholder="All Categories"
            options={[
              { value: "", label: "All Categories" },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
            className="w-48"
          />
        </div>

        <Link
          href="/manager/menu/items/new"
          className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          + Add Menu Item
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading menu items...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-neutral-600">
          No menu items found.
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-start gap-2.5">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        loading="lazy"
                        className="h-12 w-12 shrink-0 rounded-lg border border-neutral-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-200 bg-neutral-50 text-neutral-400">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <Link
                        href={`/manager/menu/items/${item.id}`}
                        className="font-semibold text-neutral-900 hover:underline"
                      >
                        {item.name}
                        {item.nameGu ? ` - ${item.nameGu}` : ""}
                      </Link>
                      <p className="mt-0.5 text-xs text-neutral-500">
                        {item.category.name} ·{" "}
                        {item.foodLabel || (item.isVeg ? "VEG" : "NON_VEG")} ·{" "}
                        {item.variants.length} variants ·{" "}
                        {item.addonGroups.length} add-ons
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-neutral-900">
                    ₹{item.basePrice}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => toggleAvailability(item)}
                    className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      item.isAvailable
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {item.isAvailable ? "Available" : "Unavailable"}
                  </button>
                  <div className="flex gap-1.5">
                    <Link
                      href={`/manager/menu/items/${item.id}`}
                      className="whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                    >
                      Edit / Variants
                    </Link>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleDelete(item)}
                      className="whitespace-nowrap rounded-lg border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-lg border bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Availability</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            loading="lazy"
                            className="h-11 w-11 shrink-0 rounded-lg border border-neutral-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-200 bg-neutral-50 text-neutral-400">
                            <ImageIcon className="h-4 w-4" />
                          </div>
                        )}
                        <div>
                          <Link
                            href={`/manager/menu/items/${item.id}`}
                            className="font-medium text-neutral-900 hover:underline"
                          >
                            {item.name}
                            {item.nameGu ? ` - ${item.nameGu}` : ""}
                          </Link>
                          <p className="text-xs text-neutral-500">
                            {item.foodLabel || (item.isVeg ? "VEG" : "NON_VEG")}{" "}
                            · {item.variants.length} variants ·{" "}
                            {item.addonGroups.length} add-on groups
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-neutral-600">
                      {item.category.name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium">
                      ₹{item.basePrice}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => toggleAvailability(item)}
                        className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          item.isAvailable
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {item.isAvailable ? "Available" : "Unavailable"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <Link
                          href={`/manager/menu/items/${item.id}`}
                          className="whitespace-nowrap rounded border px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          Edit / Variants
                        </Link>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleDelete(item)}
                          className="whitespace-nowrap rounded border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </ProtectedPortalShell>
  );
}
