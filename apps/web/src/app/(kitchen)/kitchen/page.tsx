"use client";

import { useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { KITCHEN_NAV } from "@/lib/portal-nav";

interface KitchenOrderItem {
  id: string;
  itemNameSnapshot: string;
  variantNameSnapshot: string | null;
  quantity: number;
  specialInstructions: string | null;
  addons: { id: string; addonNameSnapshot: string }[];
}

interface KitchenOrder {
  id: string;
  orderNumber: string;
  status: "ACCEPTED" | "PREPARING" | "READY";
  specialNotes: string | null;
  estimatedPrepMinutes: number | null;
  suggestedPrepMinutes: number | null;
  estimatedCompletionAt: string | null;
  acceptedAt: string | null;
  preparingAt: string | null;
  readyAt: string | null;
  table: { tableNumber: string; name: string | null };
  tableSession?: { id: string; groupCode: string; guestCount: number } | null;
  items: KitchenOrderItem[];
}

const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

function formatElapsedMinutes(iso: string | null, nowMs: number): string {
  if (!iso || nowMs === 0) return "—";
  const diffMin = Math.max(
    0,
    Math.floor((nowMs - new Date(iso).getTime()) / 60000),
  );
  return `${diffMin}m elapsed`;
}

export default function KitchenDashboardPage() {
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [etaInputs, setEtaInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<KitchenOrder[]>("/kitchen/queue");
      setOrders(data);
      setEtaInputs((prev) => {
        const next = { ...prev };
        for (const o of data) {
          if (next[o.id] === undefined) {
            const initial =
              o.estimatedPrepMinutes ?? o.suggestedPrepMinutes ?? 15;
            next[o.id] = String(initial);
          }
        }
        return next;
      });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load kitchen queue",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setNowMs(Date.now());
    const socket = io(SOCKET_URL, {
      withCredentials: true,
      auth: { portal: "kitchen" },
    });
    socket.on("kitchen.order_accepted", () => void load());
    socket.on("order.status_updated", () => void load());
    const poll = setInterval(() => void load(), 15000);
    const tick = setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      socket.disconnect();
    };
  }, [load]);

  async function startPrep(orderId: string) {
    const rawEta = Number(etaInputs[orderId]);
    if (!Number.isInteger(rawEta) || rawEta < 1 || rawEta > 240) {
      setError("ETA must be a whole number between 1 and 240 minutes.");
      return;
    }
    setBusyId(orderId);
    setError(null);
    try {
      await apiFetch(`/kitchen/orders/${orderId}/start`, {
        method: "POST",
        body: JSON.stringify({ estimatedPrepMinutes: rawEta }),
      });
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to start preparation",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function updateEta(orderId: string) {
    const rawEta = Number(etaInputs[orderId]);
    if (!Number.isInteger(rawEta) || rawEta < 1 || rawEta > 240) {
      setError("ETA must be a whole number between 1 and 240 minutes.");
      return;
    }
    setBusyId(orderId);
    setError(null);
    try {
      await apiFetch(`/kitchen/orders/${orderId}/eta`, {
        method: "PATCH",
        body: JSON.stringify({ estimatedPrepMinutes: rawEta }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update ETA");
    } finally {
      setBusyId(null);
    }
  }

  async function markReady(orderId: string) {
    setBusyId(orderId);
    setError(null);
    try {
      await apiFetch(`/kitchen/orders/${orderId}/ready`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to mark ready");
    } finally {
      setBusyId(null);
    }
  }

  const accepted = orders.filter((o) => o.status === "ACCEPTED");
  const preparing = orders.filter((o) => o.status === "PREPARING");
  const ready = orders.filter((o) => o.status === "READY");

  return (
    <ProtectedPortalShell
      title="Kitchen Display"
      subtitle="RESTOVENT Kitchen"
      requiredRole="KITCHEN_STAFF"
      loginPath="/kitchen/login"
      navLinks={KITCHEN_NAV}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-neutral-600">
          Live branch preparation queue · {orders.length} active order(s)
        </p>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border bg-white px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
        >
          Refresh Queue
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading kitchen queue...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {/* ACCEPTED */}
          <section className="rounded-xl border bg-white p-4">
            <div className="mb-3 flex items-center justify-between border-b pb-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-700">
                Accepted ({accepted.length})
              </h2>
            </div>
            {accepted.length === 0 ? (
              <p className="py-8 text-center text-xs text-neutral-500">
                No newly accepted orders.
              </p>
            ) : (
              <div className="space-y-3">
                {accepted.map((order) => (
                  <OrderTicket
                    key={order.id}
                    order={order}
                    nowMs={nowMs}
                    etaValue={etaInputs[order.id] ?? "15"}
                    onEtaChange={(val) =>
                      setEtaInputs((p) => ({ ...p, [order.id]: val }))
                    }
                    busy={busyId === order.id}
                    onStart={() => startPrep(order.id)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* PREPARING */}
          <section className="rounded-xl border bg-white p-4">
            <div className="mb-3 flex items-center justify-between border-b pb-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-blue-700">
                Preparing ({preparing.length})
              </h2>
            </div>
            {preparing.length === 0 ? (
              <p className="py-8 text-center text-xs text-neutral-500">
                No orders currently in preparation.
              </p>
            ) : (
              <div className="space-y-3">
                {preparing.map((order) => (
                  <OrderTicket
                    key={order.id}
                    order={order}
                    nowMs={nowMs}
                    etaValue={etaInputs[order.id] ?? "15"}
                    onEtaChange={(val) =>
                      setEtaInputs((p) => ({ ...p, [order.id]: val }))
                    }
                    busy={busyId === order.id}
                    onUpdateEta={() => updateEta(order.id)}
                    onMarkReady={() => markReady(order.id)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* READY */}
          <section className="rounded-xl border bg-white p-4">
            <div className="mb-3 flex items-center justify-between border-b pb-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-700">
                Ready for Pickup ({ready.length})
              </h2>
            </div>
            {ready.length === 0 ? (
              <p className="py-8 text-center text-xs text-neutral-500">
                No orders waiting for pickup.
              </p>
            ) : (
              <div className="space-y-3">
                {ready.map((order) => (
                  <OrderTicket
                    key={order.id}
                    order={order}
                    nowMs={nowMs}
                    etaValue={etaInputs[order.id] ?? "15"}
                    onEtaChange={() => {}}
                    busy={busyId === order.id}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </ProtectedPortalShell>
  );
}

function OrderTicket({
  order,
  nowMs,
  etaValue,
  onEtaChange,
  busy,
  onStart,
  onUpdateEta,
  onMarkReady,
}: {
  order: KitchenOrder;
  nowMs: number;
  etaValue: string;
  onEtaChange: (v: string) => void;
  busy: boolean;
  onStart?: () => void;
  onUpdateEta?: () => void;
  onMarkReady?: () => void;
}) {
  return (
    <article className="rounded-lg border border-neutral-200 p-4">
      <div className="flex items-start justify-between gap-2 border-b pb-2">
        <div>
          <p className="text-base font-bold text-neutral-900">
            Table {order.table.tableNumber}
            {order.tableSession?.groupCode ? (
              <span className="ml-2 rounded-full bg-[#EAF0FA] px-2 py-0.5 text-xs font-semibold text-[#001B56]">
                {order.tableSession.groupCode}
              </span>
            ) : null}
          </p>
          <p className="font-mono text-xs text-neutral-500">
            {order.orderNumber}
            {order.tableSession?.id
              ? ` · Session ${order.tableSession.id.slice(-6)}`
              : ""}
          </p>
        </div>
        <div className="text-right text-[11px] text-neutral-500">
          {order.acceptedAt && (
            <p>Accepted {new Date(order.acceptedAt).toLocaleTimeString()}</p>
          )}
          {order.preparingAt && (
            <p className="font-medium text-blue-700">
              {formatElapsedMinutes(order.preparingAt, nowMs)}
            </p>
          )}
        </div>
      </div>

      <ul className="mt-3 space-y-2">
        {order.items.map((item) => (
          <li key={item.id} className="text-sm">
            <div className="flex items-baseline gap-2">
              <span className="text-base font-bold text-neutral-900">
                {item.quantity}x
              </span>
              <span className="font-medium text-neutral-900">
                {item.itemNameSnapshot}
                {item.variantNameSnapshot
                  ? ` (${item.variantNameSnapshot})`
                  : ""}
              </span>
            </div>
            {item.addons.length > 0 && (
              <p className="pl-7 text-xs text-neutral-500">
                + {item.addons.map((a) => a.addonNameSnapshot).join(", ")}
              </p>
            )}
            {item.specialInstructions && (
              <p className="pl-7 text-xs font-medium text-amber-700">
                Note: {item.specialInstructions}
              </p>
            )}
          </li>
        ))}
      </ul>

      {order.specialNotes && (
        <p className="mt-2 rounded bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
          Order Note: {order.specialNotes}
        </p>
      )}

      {order.estimatedCompletionAt && order.status === "PREPARING" && (
        <p className="mt-2 text-xs text-neutral-600">
          Est. Ready:{" "}
          {new Date(order.estimatedCompletionAt).toLocaleTimeString()} (
          {order.estimatedPrepMinutes}m)
        </p>
      )}

      {order.status !== "READY" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
          <label className="flex items-center gap-1 text-xs text-neutral-600">
            ETA (m):
            <input
              type="number"
              min={1}
              max={240}
              value={etaValue}
              onChange={(e) => onEtaChange(e.target.value)}
              className="w-16 rounded border px-2 py-1 text-xs"
            />
          </label>
          {onStart && (
            <button
              type="button"
              disabled={busy}
              onClick={onStart}
              className="flex-1 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              Start Prep
            </button>
          )}
          {onUpdateEta && (
            <button
              type="button"
              disabled={busy}
              onClick={onUpdateEta}
              className="rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-neutral-50 disabled:opacity-50"
            >
              Save ETA
            </button>
          )}
          {onMarkReady && (
            <button
              type="button"
              disabled={busy}
              onClick={onMarkReady}
              className="flex-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Mark Ready
            </button>
          )}
        </div>
      )}
    </article>
  );
}
