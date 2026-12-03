"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface OrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  subtotal: string;
  estimatedPrepMinutes: number | null;
  specialNotes: string | null;
  rejectionReason: string | null;
  createdAt: string;
  table: { tableNumber: string; name: string | null };
  branch: { name: string };
  statusHistory: {
    id: string;
    fromStatus: string | null;
    toStatus: string;
    notes: string | null;
    createdAt: string;
  }[];
  items: {
    id: string;
    itemNameSnapshot: string;
    variantNameSnapshot: string | null;
    unitPriceSnapshot: string;
    quantity: number;
    lineTotal: string;
    specialInstructions: string | null;
    addons: { id: string; addonNameSnapshot: string; unitPriceSnapshot: string }[];
  }[];
}

function ManagerOrderDetailContent() {
  const params = useParams<{ orderId: string }>();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<OrderDetail>(
        `/manager/orders/${params.orderId}`,
      );
      setOrder(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load order");
    } finally {
      setLoading(false);
    }
  }, [params.orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function accept() {
    if (!order || !window.confirm("Accept this order?")) return;
    setBusy(true);
    try {
      await apiFetch(`/manager/orders/${order.id}/accept`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to accept");
    } finally {
      setBusy(false);
    }
  }

  async function reject() {
    if (!order) return;
    const reason = window.prompt("Rejection reason (min 3 chars):");
    if (!reason || reason.trim().length < 3) return;
    setBusy(true);
    try {
      await apiFetch(`/manager/orders/${order.id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reject");
    } finally {
      setBusy(false);
    }
  }

  async function markServed() {
    if (!order || !window.confirm("Mark this READY order as SERVED?")) return;
    setBusy(true);
    try {
      await apiFetch(`/manager/orders/${order.id}/serve`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to mark served");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProtectedPortalShell
      title={order ? order.orderNumber : "Order Details"}
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="mb-4">
        <Link
          href="/manager/orders"
          className="text-sm text-neutral-600 hover:underline"
        >
          ← Back to Orders
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading || !order ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading order details...
        </div>
      ) : (
        <div className="rounded-lg border bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
            <div>
              <p className="text-sm text-neutral-600">
                Table {order.table.tableNumber} · {order.branch.name}
              </p>
              <p className="text-xs text-neutral-500">
                Placed {new Date(order.createdAt).toLocaleString()}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold">
                {order.status}
              </span>
              {order.status === "PENDING" && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={accept}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    Accept Order
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={reject}
                    className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Reject Order
                  </button>
                </>
              )}
              {order.status === "READY" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={markServed}
                  className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white"
                >
                  Mark Served
                </button>
              )}
            </div>
          </div>

          {order.rejectionReason && (
            <div className="mt-4 rounded bg-red-50 px-3 py-2 text-xs text-red-700">
              Rejection reason: {order.rejectionReason}
            </div>
          )}

          <ul className="mt-4 divide-y">
            {order.items.map((item) => (
              <li key={item.id} className="py-3">
                <div className="flex justify-between text-sm font-medium">
                  <span>
                    {item.quantity}x {item.itemNameSnapshot}
                    {item.variantNameSnapshot
                      ? ` (${item.variantNameSnapshot})`
                      : ""}
                  </span>
                  <span>₹{item.lineTotal}</span>
                </div>
                {item.addons.length > 0 && (
                  <p className="mt-0.5 text-xs text-neutral-500">
                    Add-ons:{" "}
                    {item.addons
                      .map((a) => `${a.addonNameSnapshot} (+₹${a.unitPriceSnapshot})`)
                      .join(", ")}
                  </p>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-4 flex justify-between border-t pt-4 text-base font-semibold">
            <span>Subtotal</span>
            <span>₹{order.subtotal}</span>
          </div>

          {order.statusHistory && order.statusHistory.length > 0 && (
            <div className="mt-6 border-t pt-4">
              <h2 className="mb-2 text-sm font-semibold">Status History</h2>
              <ul className="space-y-1.5 text-xs text-neutral-600">
                {order.statusHistory.map((h) => (
                  <li key={h.id} className="flex justify-between gap-2">
                    <span>
                      {h.fromStatus ? `${h.fromStatus} → ` : ""}
                      <strong>{h.toStatus}</strong>
                      {h.notes ? ` · ${h.notes}` : ""}
                    </span>
                    <span className="shrink-0 text-neutral-400">
                      {new Date(h.createdAt).toLocaleTimeString()}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </ProtectedPortalShell>
  );
}

export default function ManagerOrderDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-neutral-500">
          Loading order...
        </div>
      }
    >
      <ManagerOrderDetailContent />
    </Suspense>
  );
}
