"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { ApiError, apiFetch } from "@/lib/api";

interface CustomerOrder {
  id: string;
  orderNumber: string;
  status:
    | "PENDING"
    | "ACCEPTED"
    | "REJECTED"
    | "PREPARING"
    | "READY"
    | "SERVED"
    | "CANCELLED";
  subtotal: string;
  estimatedPrepMinutes: number | null;
  preparingAt: string | null;
  updatedAt: string;
  rejectionReason: string | null;
  cancelReason: string | null;
  createdAt: string;
  table: { tableNumber: string; name: string | null };
  items: {
    id: string;
    itemNameSnapshot: string;
    variantNameSnapshot: string | null;
    quantity: number;
    lineTotal: string;
    addons: { id: string; addonNameSnapshot: string }[];
  }[];
}

const STEPS = ["PENDING", "ACCEPTED", "PREPARING", "READY", "SERVED"] as const;
const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

function CustomerOrderStatusContent() {
  const params = useParams<{ restaurantSlug: string; orderId: string }>();
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<CustomerOrder>(
        `/public/orders/${params.orderId}`,
        {},
        false,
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

  useEffect(() => {
    const socket = io(SOCKET_URL, { withCredentials: true });
    socket.on("order.status_updated", (payload: { orderId?: string }) => {
      if (!payload.orderId || payload.orderId === params.orderId) {
        void load();
      }
    });
    const timer = setInterval(() => void load(), 15000);
    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, [load, params.orderId]);

  const currentStepIdx = order
    ? STEPS.indexOf(order.status as (typeof STEPS)[number])
    : -1;

  const estimatedCompletionAt =
    order?.preparingAt && order?.estimatedPrepMinutes
      ? new Date(
          new Date(order.preparingAt).getTime() +
            order.estimatedPrepMinutes * 60 * 1000,
        )
      : null;

  return (
    <main className="min-h-screen w-full bg-neutral-50">
      <header className="sticky top-0 z-20 border-b bg-white/95 backdrop-blur-md">
        <div className="flex w-full flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-3 lg:px-8">
          <div className="flex items-center justify-between gap-2 sm:min-w-0 sm:justify-start sm:gap-3">
            <RestoventLogo size="sm" />
            <div className="hidden h-7 w-px bg-neutral-200 sm:block" />
            <div className="hidden min-w-0 sm:block">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                Live Order Tracking
              </p>
              <h1 className="truncate text-lg font-bold tracking-tight text-neutral-900">
                {order ? order.orderNumber : "Order Status"}
              </h1>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
              <Link
                href={`/customer/${params.restaurantSlug}`}
                className="inline-flex h-8 items-center rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-semibold text-neutral-700"
              >
                ← Menu
              </Link>
              <Link
                href={`/customer/${params.restaurantSlug}/bill`}
                className="inline-flex h-8 items-center rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-semibold text-neutral-700"
              >
                Bill
              </Link>
              <ThemeToggle />
            </div>
          </div>

          <div className="border-t pt-2 sm:hidden">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
              Live Order Tracking
            </p>
            <h1 className="truncate text-sm font-bold text-neutral-900">
              {order ? order.orderNumber : "Order Status"}
            </h1>
          </div>

          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            <Link
              href={`/customer/${params.restaurantSlug}`}
              className="inline-flex h-9 items-center rounded-xl border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
            >
              ← Menu
            </Link>
            <Link
              href={`/customer/${params.restaurantSlug}/bill`}
              className="inline-flex h-9 items-center rounded-xl border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
            >
              Bill
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {error}
          </div>
        )}

        {loading || !order ? (
          <div className="rounded-2xl border bg-white p-8 text-center text-sm text-neutral-500">
            Loading order status...
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-2xl border bg-white p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                    Table {order.table.tableNumber} · Updated{" "}
                    {new Date(order.updatedAt).toLocaleTimeString()}
                  </span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    order.status === "SERVED" || order.status === "READY"
                      ? "bg-emerald-100 text-emerald-800"
                      : order.status === "REJECTED" ||
                          order.status === "CANCELLED"
                        ? "bg-red-100 text-red-800"
                        : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {order.status}
                </span>
              </div>

              {order.status === "REJECTED" || order.status === "CANCELLED" ? (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                  Order {order.status.toLowerCase()}:{" "}
                  {order.rejectionReason ||
                    order.cancelReason ||
                    "Please contact restaurant staff."}
                </div>
              ) : (
                <div className="mt-5 grid grid-cols-5 gap-2 text-center text-[10px] font-semibold">
                  {STEPS.map((step, idx) => {
                    const done = idx <= currentStepIdx;
                    const current = idx === currentStepIdx;
                    return (
                      <div key={step} className="space-y-2">
                        <div
                          className={`h-2 rounded-full transition-all ${
                            done
                              ? current
                                ? "bg-emerald-500"
                                : "bg-emerald-600"
                              : "bg-neutral-200"
                          }`}
                        />
                        <span
                          className={`block truncate ${
                            done ? "text-neutral-900" : "text-neutral-400"
                          }`}
                        >
                          {step}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {order.status === "PREPARING" && order.estimatedPrepMinutes && (
                <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-800">
                  Estimated preparation time: {order.estimatedPrepMinutes} mins
                  {estimatedCompletionAt
                    ? ` (approx. ${estimatedCompletionAt.toLocaleTimeString()})`
                    : ""}
                </div>
              )}
            </div>

            <div className="rounded-2xl border bg-white p-5 shadow-xs sm:p-6">
              <h2 className="mb-3 text-sm font-bold text-neutral-900">
                Order Items
              </h2>
              <ul className="divide-y text-sm">
                {order.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="font-medium text-neutral-900">
                        {item.quantity}x {item.itemNameSnapshot}
                        {item.variantNameSnapshot
                          ? ` (${item.variantNameSnapshot})`
                          : ""}
                      </p>
                      {item.addons.length > 0 && (
                        <p className="mt-0.5 text-xs text-neutral-500">
                          +{" "}
                          {item.addons
                            .map((a) => a.addonNameSnapshot)
                            .join(", ")}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">
                      ₹{item.lineTotal}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex justify-between border-t pt-3 text-base font-bold text-neutral-900">
                <span>Subtotal</span>
                <span className="tabular-nums">₹{order.subtotal}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Link
                href={`/customer/${params.restaurantSlug}`}
                className="block w-full rounded-xl bg-neutral-900 py-3.5 text-center text-sm font-semibold text-white transition hover:bg-neutral-800"
              >
                Order More Items
              </Link>
              <Link
                href={`/customer/${params.restaurantSlug}/bill`}
                className="block w-full rounded-xl border border-neutral-300 bg-white py-3.5 text-center text-sm font-semibold text-neutral-900 transition hover:bg-neutral-100"
              >
                View Table Bill
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default function CustomerOrderStatusPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-neutral-500">
          Loading order...
        </div>
      }
    >
      <CustomerOrderStatusContent />
    </Suspense>
  );
}
