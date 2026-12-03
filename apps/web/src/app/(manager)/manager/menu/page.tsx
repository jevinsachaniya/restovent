"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface PreviewVariant {
  id: string;
  name: string;
  price: string;
}

interface PreviewItem {
  id: string;
  name: string;
  description: string | null;
  basePrice: string;
  isVeg: boolean;
  foodLabel: string | null;
  prepTimeMinutes: number | null;
  variants: PreviewVariant[];
}

interface PreviewCategory {
  id: string;
  name: string;
  items: PreviewItem[];
}

interface PublicMenuPreview {
  restaurant: {
    name: string;
    slug: string;
    isOpen: boolean;
  };
  categories: PreviewCategory[];
}

export default function ManagerMenuOverviewPage() {
  const [preview, setPreview] = useState<PublicMenuPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rest = await apiFetch<{ slug: string }>("/manager/restaurant");
      const menu = await apiFetch<PublicMenuPreview>(
        `/public/restaurants/${rest.slug}/menu`,
      );
      setPreview(menu);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load menu preview",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ProtectedPortalShell
      title="Menu Management"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="mb-6 flex flex-wrap gap-3">
        <Link
          href="/manager/menu/categories"
          className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          Manage Categories
        </Link>
        <Link
          href="/manager/menu/items"
          className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
        >
          Manage Menu Items
        </Link>
        <Link
          href="/manager/menu/items/new"
          className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
        >
          + Add Menu Item
        </Link>
      </div>

      <section className="rounded-lg border bg-white p-6">
        <div className="mb-4 flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-lg font-semibold text-neutral-900">
              Customer Menu Preview
            </h2>
            <p className="text-xs text-neutral-500">
              Shows active categories and currently available items as customers see them.
            </p>
          </div>
          {preview && (
            <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium">
              {preview.restaurant.isOpen ? "Open" : "Closed"}
            </span>
          )}
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <p className="py-6 text-center text-sm text-neutral-500">
            Loading preview...
          </p>
        ) : !preview || preview.categories.length === 0 ? (
          <p className="py-6 text-center text-sm text-neutral-500">
            No active categories or available items yet. Add categories and items to preview your digital menu.
          </p>
        ) : (
          <div className="space-y-6">
            {preview.categories.map((cat) => (
              <div key={cat.id}>
                <h3 className="text-base font-semibold text-neutral-900">
                  {cat.name}
                </h3>
                {cat.items.length === 0 ? (
                  <p className="mt-1 text-xs text-neutral-500">
                    No available items in this category.
                  </p>
                ) : (
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    {cat.items.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-neutral-200 p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-medium text-neutral-900">
                              {item.name}
                            </p>
                            {item.description && (
                              <p className="mt-0.5 text-xs text-neutral-600">
                                {item.description}
                              </p>
                            )}
                          </div>
                          <span className="text-sm font-semibold text-neutral-900">
                            ₹{item.basePrice}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs text-neutral-500">
                          <span className="rounded bg-neutral-100 px-2 py-0.5">
                            {item.foodLabel || (item.isVeg ? "VEG" : "NON_VEG")}
                          </span>
                          {item.prepTimeMinutes && (
                            <span>~{item.prepTimeMinutes} mins</span>
                          )}
                          {item.variants.length > 0 && (
                            <span>{item.variants.length} variants</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </ProtectedPortalShell>
  );
}
