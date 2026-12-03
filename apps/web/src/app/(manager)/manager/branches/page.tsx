"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface BranchRow {
  id: string;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  isPrimary: boolean;
  _count: {
    restaurantUsers: number;
  };
}

export default function ManagerBranchesPage() {
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<BranchRow[]>("/manager/branches");
      setBranches(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load branches",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleActive(branch: BranchRow) {
    const action = branch.isActive ? "deactivate" : "activate";
    if (!window.confirm(`Confirm you want to ${action} "${branch.name}"?`)) {
      return;
    }
    setBusyId(branch.id);
    setError(null);
    try {
      await apiFetch(`/manager/branches/${branch.id}/${action}`, {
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

  return (
    <ProtectedPortalShell
      title="Branches"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-neutral-600">
          Manage branches for your restaurant.
        </p>
        <Link
          href="/manager/branches/new"
          className="shrink-0 whitespace-nowrap rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          + Add Branch
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading branches...
        </div>
      ) : branches.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-neutral-600">
          No branches found.
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {branches.map((b) => (
              <div
                key={b.id}
                className="rounded-xl border bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-semibold text-neutral-900">{b.name}</p>
                      {b.isPrimary && (
                        <span className="whitespace-nowrap rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600">
                          Primary
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      {b.address || "No address"}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      b.isActive
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-neutral-200 text-neutral-700"
                    }`}
                  >
                    {b.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-neutral-600">
                  <div>
                    <span className="font-mono font-medium text-neutral-800">
                      {b.code}
                    </span>
                    <span className="mx-1.5">·</span>
                    <span>{b._count.restaurantUsers} staff</span>
                    {b.phone ? (
                      <>
                        <span className="mx-1.5">·</span>
                        <span>{b.phone}</span>
                      </>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    onClick={() => toggleActive(b)}
                    className="whitespace-nowrap rounded-lg border px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
                  >
                    {b.isActive ? "Deactivate" : "Activate"}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-lg border bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {branches.map((b) => (
                  <tr key={b.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-neutral-900">
                        {b.name}{" "}
                        {b.isPrimary && (
                          <span className="ml-1 rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-600">
                            Primary
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-neutral-500">
                        {b.address || "No address"}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                      {b.code}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-neutral-600">
                      {b.phone || "—"}
                    </td>
                    <td className="px-4 py-3 text-neutral-600">
                      {b._count.restaurantUsers}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          b.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-neutral-200 text-neutral-700"
                        }`}
                      >
                        {b.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => toggleActive(b)}
                        className="whitespace-nowrap rounded border px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
                      >
                        {b.isActive ? "Deactivate" : "Activate"}
                      </button>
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
