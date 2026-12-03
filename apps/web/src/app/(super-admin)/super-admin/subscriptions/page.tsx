"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { SUPER_ADMIN_NAV } from "@/lib/portal-nav";

interface SubscriptionRow {
  id: string;
  planNameSnapshot: string;
  priceSnapshot: string;
  currencySnapshot: string;
  status: string;
  trialEndsAt: string | null;
  currentPeriodEnd: string;
  restaurant: { id: string; name: string; slug: string; email: string };
}

interface ListResponse {
  items: SubscriptionRow[];
  pagination: { page: number; total: number; totalPages: number };
}

export default function SuperAdminSubscriptionsPage() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [jobMsg, setJobMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: "15" });
      if (search.trim()) qs.set("search", search.trim());
      if (status) qs.set("status", status);
      const res = await apiFetch<ListResponse>(
        `/super-admin/subscriptions?${qs.toString()}`,
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load subscriptions",
      );
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runJobs() {
    setJobMsg(null);
    setError(null);
    try {
      const res = await apiFetch<{
        expiredTrialsCount: number;
        expiredActiveCount: number;
        remindersCreated: number;
      }>("/super-admin/subscriptions/jobs/run", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setJobMsg(
        `Lifecycle job complete: ${res.expiredTrialsCount} trials expired, ${res.expiredActiveCount} active expired, ${res.remindersCreated} reminder(s) created.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Job failed");
    }
  }

  return (
    <ProtectedPortalShell
      title="SaaS Subscriptions"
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
            placeholder="Search restaurant..."
            className="w-60 rounded-lg border bg-white px-3 py-2 text-sm"
          />
          <CustomSelect
            value={status}
            onChange={(val) => {
              setPage(1);
              setStatus(val);
            }}
            placeholder="All Statuses"
            options={[
              { value: "", label: "All Statuses" },
              { value: "TRIAL", label: "TRIAL" },
              { value: "ACTIVE", label: "ACTIVE" },
              { value: "PAST_DUE", label: "PAST_DUE" },
              { value: "EXPIRED", label: "EXPIRED" },
              { value: "SUSPENDED", label: "SUSPENDED" },
              { value: "CANCELLED", label: "CANCELLED" },
            ]}
            className="w-44"
          />
        </div>

        <button
          type="button"
          onClick={runJobs}
          className="rounded-lg border bg-white px-3 py-2 text-xs font-medium hover:bg-neutral-50"
        >
          Run Expiry &amp; Reminder Job
        </button>
      </div>

      {jobMsg && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-700">
          {jobMsg}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading subscriptions...
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-neutral-600">
          No subscriptions found.
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {data.items.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-neutral-900">
                      {s.restaurant.name}
                    </p>
                    <p className="truncate text-xs text-neutral-500">
                      {s.restaurant.email}
                    </p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold">
                    {s.status}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
                  <div className="text-neutral-600">
                    <span className="font-semibold text-neutral-900">
                      {s.planNameSnapshot} · ₹{s.priceSnapshot}{" "}
                      {s.currencySnapshot}
                    </span>
                    <span className="mx-1.5">·</span>
                    <span>
                      Ends {new Date(s.currentPeriodEnd).toLocaleDateString()}
                    </span>
                  </div>
                  <Link
                    href={`/super-admin/subscriptions/${s.id}`}
                    className="whitespace-nowrap rounded-lg border px-3 py-1 font-medium hover:bg-neutral-100"
                  >
                    Manage
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-lg border bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-3">Restaurant</th>
                  <th className="px-4 py-3">Plan Snapshot</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Period / Trial End</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.items.map((s) => (
                  <tr key={s.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3">
                      <p className="font-medium">{s.restaurant.name}</p>
                      <p className="text-xs text-neutral-500">
                        {s.restaurant.email}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {s.planNameSnapshot} · ₹{s.priceSnapshot}{" "}
                      {s.currencySnapshot}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold">
                      {s.status}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-neutral-600">
                      {new Date(s.currentPeriodEnd).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/super-admin/subscriptions/${s.id}`}
                        className="whitespace-nowrap rounded border px-3 py-1 text-xs font-medium hover:bg-neutral-100"
                      >
                        Manage
                      </Link>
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
