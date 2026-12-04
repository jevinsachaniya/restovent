"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ImageIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { MenuSectionTabs } from "@/components/menu/MenuSectionTabs";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

const categorySchema = z.object({
  name: z.string().min(2, "Category name is required"),
  description: z.string().optional(),
});

type CategoryValues = z.infer<typeof categorySchema>;

interface CategoryRow {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  items?: { id: string; name: string; imageUrl: string | null }[];
  _count: { items: number };
}

export default function ManagerMenuCategoriesPage() {
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CategoryValues>({
    resolver: zodResolver(categorySchema),
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<CategoryRow[]>("/manager/menu/categories");
      setCategories(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load categories",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(values: CategoryValues) {
    setError(null);
    try {
      await apiFetch("/manager/menu/categories", {
        method: "POST",
        body: JSON.stringify({
          ...values,
          sortOrder: categories.length,
        }),
      });
      reset();
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to create category",
      );
    }
  }

  async function toggleActive(cat: CategoryRow) {
    const action = cat.isActive ? "deactivate" : "activate";
    setBusyId(cat.id);
    setError(null);
    try {
      await apiFetch(`/manager/menu/categories/${cat.id}/${action}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  }

  async function move(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;
    const next = [...categories];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setCategories(next);
    try {
      await apiFetch("/manager/menu/categories/reorder", {
        method: "PATCH",
        body: JSON.stringify({ orderedIds: next.map((c) => c.id) }),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Reorder failed");
      await load();
    }
  }

  async function handleDelete(cat: CategoryRow) {
    if (
      !window.confirm(
        `Archive category "${cat.name}"? Historical order records remain safe.`,
      )
    ) {
      return;
    }
    setBusyId(cat.id);
    setError(null);
    try {
      await apiFetch(`/manager/menu/categories/${cat.id}`, {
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
      title="Menu Categories"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <MenuSectionTabs />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-lg border bg-white p-6">
          <h2 className="text-lg font-semibold text-neutral-900">
            New Category
          </h2>
          <form onSubmit={handleSubmit(onCreate)} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-neutral-700">
                Category Name
              </label>
              <input
                {...register("name")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                placeholder="e.g. Kathiyawadi Specials"
              />
              {errors.name && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.name.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700">
                Description (optional)
              </label>
              <input
                {...register("description")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              {isSubmitting ? "Creating..." : "Create Category"}
            </button>
          </form>
        </section>

        <section className="min-w-0 lg:col-span-2">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
              Loading categories...
            </div>
          ) : categories.length === 0 ? (
            <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-neutral-600">
              No menu categories yet. Create your first category on the left.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-neutral-50 text-xs uppercase text-neutral-500">
                  <tr>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {categories.map((cat, idx) => (
                    <tr key={cat.id} className="hover:bg-neutral-50">
                      <td className="px-4 py-3">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => move(idx, -1)}
                            className="rounded border px-1.5 py-0.5 text-xs disabled:opacity-30"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            disabled={idx === categories.length - 1}
                            onClick={() => move(idx, 1)}
                            className="rounded border px-1.5 py-0.5 text-xs disabled:opacity-30"
                          >
                            ↓
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {cat.items && cat.items.length > 0 ? (
                            <div className="flex shrink-0 -space-x-2">
                              {cat.items.map((it) =>
                                it.imageUrl ? (
                                  <img
                                    key={it.id}
                                    src={it.imageUrl}
                                    alt={it.name}
                                    title={it.name}
                                    loading="lazy"
                                    className="h-9 w-9 rounded-lg border-2 border-white object-cover shadow-xs"
                                  />
                                ) : null,
                              )}
                            </div>
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-200 bg-neutral-50 text-neutral-400">
                              <ImageIcon className="h-4 w-4" />
                            </div>
                          )}
                          <div>
                            <p className="font-medium text-neutral-900">
                              {cat.name}
                            </p>
                            {cat.description && (
                              <p className="text-xs text-neutral-500">
                                {cat.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-neutral-600">
                        {cat._count.items}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            cat.isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-neutral-200 text-neutral-700"
                          }`}
                        >
                          {cat.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            disabled={busyId === cat.id}
                            onClick={() => toggleActive(cat)}
                            className="rounded border px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                          >
                            {cat.isActive ? "Deactivate" : "Activate"}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === cat.id}
                            onClick={() => handleDelete(cat)}
                            className="rounded border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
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
          )}
        </section>
      </div>
    </ProtectedPortalShell>
  );
}
