"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface SessionRow {
  id: string;
  startedAt: string;
  table: { tableNumber: string; name: string | null };
  branch: { name: string };
  orders: { id: string; orderNumber: string; status: string; subtotal: string }[];
  bill: {
    id: string;
    billNumber: string;
    grandTotal: string;
    paidAmount: string;
    paymentStatus: string;
  } | null;
}

interface BillSummary {
  id: string;
  billNumber: string;
  grandTotal: string;
  paidAmount: string;
  paymentStatus: string;
  createdAt: string;
  tableSession: {
    status: string;
    table: { tableNumber: string };
  };
}

export default function ManagerBillingPage() {
  const router = useRouter();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [bills, setBills] = useState<BillSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, b] = await Promise.all([
        apiFetch<SessionRow[]>("/manager/billing/sessions"),
        apiFetch<BillSummary[]>("/manager/billing/bills"),
      ]);
      setSessions(s);
      setBills(b);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load billing data",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function generateBill(sessionId: string) {
    const discountStr = window.prompt(
      "Optional percentage discount (0 for none):",
      "0",
    );
    if (discountStr === null) return;
    const discountValue = Number(discountStr) || 0;

    setBusyId(sessionId);
    setError(null);
    try {
      const idempotencyKey = `bill-${sessionId}-${Date.now()}`;
      const bill = await apiFetch<{ id: string }>(
        `/manager/billing/sessions/${sessionId}/generate-bill`,
        {
          method: "POST",
          body: JSON.stringify({
            idempotencyKey,
            ...(discountValue > 0
              ? { discountType: "PERCENTAGE", discountValue }
              : {}),
          }),
        },
      );
      router.push(`/manager/billing/${bill.id}`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to generate bill",
      );
      setBusyId(null);
    }
  }

  return (
    <ProtectedPortalShell
      title="Billing & Checkout"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading billing workspace...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Active Table Sessions */}
          <section className="min-w-0 space-y-6">
            <div className="rounded-lg border bg-white p-5">
              <h2 className="mb-3 text-lg font-semibold">
                Active Table Sessions ({sessions.length})
              </h2>
              {sessions.length === 0 ? (
                <p className="text-sm text-neutral-500">
                  No active table sessions right now.
                </p>
              ) : (
                <div className="space-y-3">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
                    >
                      <div>
                        <p className="font-semibold">
                          Table {s.table.tableNumber} · {s.branch.name}
                        </p>
                        <p className="text-xs text-neutral-500">
                          {s.orders.length} eligible order(s) · Started{" "}
                          {new Date(s.startedAt).toLocaleTimeString()}
                        </p>
                      </div>
                      <div>
                        {s.bill ? (
                          <Link
                            href={`/manager/billing/${s.bill.id}`}
                            className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white"
                          >
                            Checkout ({s.bill.paymentStatus}) →
                          </Link>
                        ) : (
                          <button
                            type="button"
                            disabled={
                              busyId === s.id || s.orders.length === 0
                            }
                            onClick={() => generateBill(s.id)}
                            className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                          >
                            {busyId === s.id
                              ? "Generating..."
                              : "Generate Bill"}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border bg-white p-5">
              <h2 className="mb-3 text-lg font-semibold">
                Recent Bills ({bills.length})
              </h2>
              {bills.length === 0 ? (
                <p className="text-sm text-neutral-500">No bills generated yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b text-xs uppercase text-neutral-500">
                      <tr>
                        <th className="py-2">Bill #</th>
                        <th className="py-2">Table</th>
                        <th className="py-2">Total</th>
                        <th className="py-2">Paid</th>
                        <th className="py-2">Status</th>
                        <th className="py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {bills.map((b) => (
                        <tr key={b.id}>
                          <td className="py-2 font-mono text-xs">
                            {b.billNumber}
                          </td>
                          <td className="py-2">
                            {b.tableSession.table.tableNumber}
                          </td>
                          <td className="py-2 font-medium">₹{b.grandTotal}</td>
                          <td className="py-2">₹{b.paidAmount}</td>
                          <td className="py-2 text-xs">{b.paymentStatus}</td>
                          <td className="py-2 text-right">
                            <Link
                              href={`/manager/billing/${b.id}`}
                              className="rounded border px-2.5 py-1 text-xs font-medium hover:bg-neutral-50"
                            >
                              Open
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </ProtectedPortalShell>
  );
}
