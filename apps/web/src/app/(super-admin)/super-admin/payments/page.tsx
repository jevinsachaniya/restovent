"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { SUPER_ADMIN_NAV } from "@/lib/portal-nav";

interface PaymentRow {
  id: string;
  amountInr: string;
  currency: string;
  paymentMethod: string;
  status: string;
  paymentReference: string | null;
  createdAt: string;
  subscription: {
    id: string;
    restaurant: { name: string };
  };
}

export default function SuperAdminPaymentsPage() {
  const [items, setItems] = useState<PaymentRow[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      const res = await apiFetch<{ items: PaymentRow[] }>(
        `/super-admin/payments?${qs.toString()}`,
      );
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load payments",
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function verify(paymentId: string, nextStatus: "SUCCESS" | "FAILED") {
    const note = window.prompt(
      `Enter verification note for ${nextStatus} (min 3 chars):`,
    );
    if (!note || note.trim().length < 3) return;
    try {
      await apiFetch(`/super-admin/payments/${paymentId}/verify`, {
        method: "POST",
        body: JSON.stringify({ status: nextStatus, verificationNote: note }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Verification failed");
    }
  }

  return (
    <ProtectedPortalShell
      title="SaaS Subscription Payments"
      subtitle="RESTOVENT Super Admin"
      requiredRole="SUPER_ADMIN"
      loginPath="/super-admin/login"
      navLinks={SUPER_ADMIN_NAV}
    >
      <div className="mb-4 flex gap-2">
        {["", "PENDING", "SUCCESS", "FAILED"].map((st) => (
          <button
            key={st || "ALL"}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              statusFilter === st
                ? "bg-neutral-900 text-white"
                : "border bg-white text-neutral-700"
            }`}
          >
            {st || "All"}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading payments...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-neutral-600">
          No subscription payments found.
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {items.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-neutral-900">
                      {p.subscription.restaurant.name}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      {p.paymentMethod}
                      {p.paymentReference ? ` · ${p.paymentReference}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold">
                    {p.status}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <span className="text-sm font-bold tabular-nums">
                    ₹{p.amountInr} {p.currency}
                  </span>
                  {p.status === "PENDING" && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => verify(p.id, "SUCCESS")}
                        className="whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white"
                      >
                        Verify Success
                      </button>
                      <button
                        type="button"
                        onClick={() => verify(p.id, "FAILED")}
                        className="whitespace-nowrap rounded-lg border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700"
                      >
                        Mark Failed
                      </button>
                    </div>
                  )}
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
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Method / Ref</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium">
                      {p.subscription.restaurant.name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      ₹{p.amountInr} {p.currency}
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-600">
                      {p.paymentMethod}{" "}
                      {p.paymentReference ? `· ${p.paymentReference}` : ""}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold">
                      {p.status}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.status === "PENDING" && (
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            onClick={() => verify(p.id, "SUCCESS")}
                            className="whitespace-nowrap rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Verify Success
                          </button>
                          <button
                            type="button"
                            onClick={() => verify(p.id, "FAILED")}
                            className="whitespace-nowrap rounded border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700"
                          >
                            Mark Failed
                          </button>
                        </div>
                      )}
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
