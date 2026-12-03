"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface OrderRow {
  id: string;
  orderNumber: string;
  status: string;
  subtotal: string;
  estimatedPrepMinutes: number | null;
  createdAt: string;
  table: { tableNumber: string; name: string | null };
  branch: { name: string };
  items: { id: string; itemNameSnapshot: string; quantity: number }[];
}

const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

export default function ManagerOrdersPage() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : "";
      const data = await apiFetch<OrderRow[]>(`/manager/orders${qs}`);
      setOrders(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load orders");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  useEffect(() => {
    const socket = io(SOCKET_URL, { withCredentials: true });
    socket.on("order.created", () => {
      void load();
    });
    socket.on("order.status_updated", () => {
      void load();
    });
    const timer = setInterval(() => void load(), 15000);
    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, [load]);

  async function handleAccept(orderId: string) {
    if (!window.confirm("Accept this order and send to kitchen queue?")) return;
    setBusyId(orderId);
    setError(null);
    try {
      await apiFetch(`/manager/orders/${orderId}/accept`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Accept failed");
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(orderId: string) {
    const reason = window.prompt(
      "Enter a rejection reason (min 3 characters):",
    );
    if (!reason || reason.trim().length < 3) return;
    setBusyId(orderId);
    setError(null);
    try {
      await apiFetch(`/manager/orders/${orderId}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Reject failed");
    } finally {
      setBusyId(null);
    }
  }

  async function handleServe(orderId: string) {
    if (!window.confirm("Mark this READY order as SERVED?")) return;
    setBusyId(orderId);
    setError(null);
    try {
      await apiFetch(`/manager/orders/${orderId}/serve`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Serve failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ProtectedPortalShell
      title="Orders"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {[
          "PENDING",
          "ACCEPTED",
          "PREPARING",
          "READY",
          "SERVED",
          "REJECTED",
          "",
        ].map((st) => (
          <button
            key={st || "ALL"}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              statusFilter === st
                ? "bg-neutral-900 text-white"
                : "border bg-white text-neutral-700 hover:bg-neutral-50"
            }`}
          >
            {st || "All Orders"}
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
          Loading orders...
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-neutral-600">
          No orders in this status.
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <div
              key={order.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-white p-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/manager/orders/${order.id}`}
                    className="font-semibold text-neutral-900 hover:underline"
                  >
                    {order.orderNumber}
                  </Link>
                  <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium">
                    {order.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-neutral-600">
                  Table {order.table.tableNumber} · {order.branch.name} ·{" "}
                  {order.items.length} line(s) · ₹{order.subtotal}
                  {order.estimatedPrepMinutes
                    ? ` · ETA ${order.estimatedPrepMinutes}m`
                    : ""}
                </p>
              </div>

              <div className="flex gap-2">
                <Link
                  href={`/manager/orders/${order.id}`}
                  className="rounded border px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
                >
                  Details
                </Link>
                {order.status === "PENDING" && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => handleAccept(order.id)}
                      className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => handleReject(order.id)}
                      className="rounded border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </>
                )}
                {order.status === "READY" && (
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() => handleServe(order.id)}
                    className="rounded bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                  >
                    Mark Served
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </ProtectedPortalShell>
  );
}
