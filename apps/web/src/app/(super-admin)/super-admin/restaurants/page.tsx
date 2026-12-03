"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { SUPER_ADMIN_NAV } from "@/lib/portal-nav";

interface RestaurantRow {
  id: string;
  name: string;
  slug: string;
  email: string;
  phone: string;
  city: string | null;
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  createdAt: string;
  _count: {
    branches: number;
    restaurantUsers: number;
  };
}

interface ListResponse {
  items: RestaurantRow[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export default function SuperAdminRestaurantsPage() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter) params.set("status", statusFilter);

      const res = await apiFetch<ListResponse>(
        `/super-admin/restaurants?${params.toString()}`,
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load restaurants",
      );
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSuspend(id: string, name: string) {
    const reason = window.prompt(
      `Enter a mandatory reason to suspend "${name}" (min 5 chars):`,
    );
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) {
        setError("Suspension cancelled: reason must be at least 5 characters.");
      }
      return;
    }
    setActionBusyId(id);
    setError(null);
    try {
      await apiFetch(`/super-admin/restaurants/${id}/suspend`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Suspend failed");
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleActivate(id: string, isSuspended: boolean) {
    const actionLabel = isSuspended ? "reactivate" : "activate";
    if (!window.confirm(`Confirm you want to ${actionLabel} this restaurant?`)) {
      return;
    }
    setActionBusyId(id);
    setError(null);
    try {
      await apiFetch(
        `/super-admin/restaurants/${id}/${isSuspended ? "reactivate" : "activate"}`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setActionBusyId(null);
    }
  }

  return (
    <ProtectedPortalShell
      title="Restaurants"
      subtitle="RESTOVENT Super Admin"
      requiredRole="SUPER_ADMIN"
      loginPath="/super-admin/login"
      navLinks={SUPER_ADMIN_NAV}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search name, slug, email, city..."
            className="w-64 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-900"
          />
          <CustomSelect
            value={statusFilter}
            onChange={(val) => {
              setPage(1);
              setStatusFilter(val);
            }}
            placeholder="All Statuses"
            options={[
              { value: "", label: "All Statuses" },
              { value: "ACTIVE", label: "ACTIVE" },
              { value: "PENDING", label: "PENDING" },
              { value: "SUSPENDED", label: "SUSPENDED" },
            ]}
            className="w-44"
          />
        </div>

        <Link
          href="/super-admin/restaurants/new"
          className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          + Create Restaurant
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading restaurants...
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-neutral-600">
          No restaurants found matching your filters.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-3">Restaurant</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Branches / Staff</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.items.map((r) => (
                  <tr key={r.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3">
                      <Link
                        href={`/super-admin/restaurants/${r.id}`}
                        className="font-medium text-neutral-900 hover:underline"
                      >
                        {r.name}
                      </Link>
                      <p className="text-xs text-neutral-500">{r.slug}</p>
                    </td>
                    <td className="px-4 py-3 text-neutral-600">
                      <p>{r.email}</p>
                      <p className="text-xs">{r.phone}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          r.status === "ACTIVE"
                            ? "bg-emerald-100 text-emerald-800"
                            : r.status === "SUSPENDED"
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-neutral-600">
                      {r._count.branches} branches · {r._count.restaurantUsers}{" "}
                      users
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-500">
                      {new Date(r.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <Link
                          href={`/super-admin/restaurants/${r.id}`}
                          className="rounded border px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          View
                        </Link>
                        {r.status === "ACTIVE" ? (
                          <button
                            type="button"
                            disabled={actionBusyId === r.id}
                            onClick={() => handleSuspend(r.id, r.name)}
                            className="rounded border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={actionBusyId === r.id}
                            onClick={() =>
                              handleActivate(r.id, r.status === "SUSPENDED")
                            }
                            className="rounded border border-emerald-300 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                          >
                            {r.status === "SUSPENDED"
                              ? "Reactivate"
                              : "Activate"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between text-sm text-neutral-600">
            <span>
              Page {data.pagination.page} of{" "}
              {Math.max(data.pagination.totalPages, 1)} ({data.pagination.total}{" "}
              total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded border bg-white px-3 py-1 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border bg-white px-3 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </ProtectedPortalShell>
  );
}
