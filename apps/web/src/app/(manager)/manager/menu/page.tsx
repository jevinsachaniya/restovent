"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { MenuSectionTabs } from "@/components/menu/MenuSectionTabs";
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
  nameGu: string | null;
  description: string | null;
  basePrice: string;
  isVeg: boolean;
  foodLabel: string | null;
  imageUrl: string | null;
  prepTimeMinutes: number | null;
  variants: PreviewVariant[];
}

function VegMark({ isVeg, label }: { isVeg: boolean; label?: string | null }) {
  const isNonVeg = label === "NON_VEG" || label === "EGG" || !isVeg;
  return (
    <span
      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${
        isNonVeg ? "border-red-600" : "border-emerald-600"
      }`}
      title={label ?? (isVeg ? "VEG" : "NON_VEG")}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isNonVeg ? "bg-red-600" : "bg-emerald-600"
        }`}
      />
    </span>
  );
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
      <MenuSectionTabs />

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
                  <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3">
                    {cat.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E5EAF2] bg-white px-3 py-2.5 shadow-xs sm:gap-3 sm:px-4 sm:py-3"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3.5">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              loading="lazy"
                              className="h-12 w-12 shrink-0 rounded-lg border border-[#E5EAF2] object-cover sm:h-14 sm:w-14"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-[#E5EAF2] bg-[#F4F6FA] text-[10px] font-semibold text-[#94A3B8] sm:h-14 sm:w-14">
                              {item.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <VegMark
                                isVeg={item.isVeg}
                                label={item.foodLabel}
                              />
                              <p className="truncate text-xs font-semibold text-neutral-900 sm:text-sm">
                                {item.name}
                                {item.nameGu ? ` - ${item.nameGu}` : ""}
                              </p>
                            </div>

                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-neutral-500 sm:text-[11px]">
                              {item.prepTimeMinutes && (
                                <span className="font-medium text-neutral-600">
                                  ~{item.prepTimeMinutes} mins
                                </span>
                              )}
                              {item.variants.length > 0 && (
                                <span className="text-[#001B56]">
                                  {item.variants.length} variants
                                </span>
                              )}
                            </div>

                            {item.description && (
                              <p className="mt-0.5 line-clamp-1 text-[10px] text-neutral-500 sm:text-xs">
                                {item.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 border-l border-[#E5EAF2] pl-3 text-right sm:pl-4">
                          <span className="text-xs font-bold tabular-nums text-neutral-900 sm:text-sm">
                            ₹{item.basePrice}
                          </span>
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
