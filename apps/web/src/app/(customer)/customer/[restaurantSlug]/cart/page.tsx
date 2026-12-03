"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { ApiError, apiFetch } from "@/lib/api";
import {
  CartLine,
  clearCart,
  computeCartSubtotal,
  computeLineUnitPrice,
  loadCart,
  saveCart,
} from "@/lib/customer-cart";

interface TableSessionInfo {
  sessionId: string;
  restaurantName: string;
  tableNumber: string;
}

function CustomerCartContent() {
  const params = useParams<{ restaurantSlug: string }>();
  const router = useRouter();
  const restaurantSlug = params.restaurantSlug;

  const [session, setSession] = useState<TableSessionInfo | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [specialNotes, setSpecialNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ session: TableSessionInfo }>(
      "/public/qr-sessions/current",
      {},
      false,
    )
      .then((res) => {
        setSession(res.session);
        setCart(loadCart(res.session.sessionId));
      })
      .catch((err) => {
        setError(
          err instanceof ApiError
            ? err.message
            : "No active table session found. Please scan your table QR code.",
        );
      })
      .finally(() => setLoading(false));
  }, []);

  function updateQty(lineKey: string, delta: number) {
    if (!session) return;
    setCart((prev) => {
      const next = prev
        .map((l) =>
          l.lineKey === lineKey ? { ...l, quantity: l.quantity + delta } : l,
        )
        .filter((l) => l.quantity > 0);
      saveCart(session.sessionId, next);
      return next;
    });
  }

  async function placeOrder() {
    if (!session || cart.length === 0) return;
    setSubmitting(true);
    setError(null);
    const idempotencyKey =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `ord-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    try {
      const order = await apiFetch<{ id: string }>(
        "/public/orders",
        {
          method: "POST",
          body: JSON.stringify({
            idempotencyKey,
            specialNotes: specialNotes.trim() || undefined,
            items: cart.map((l) => ({
              menuItemId: l.menuItemId,
              variantId: l.variantId,
              addonIds: l.addons.map((a) => a.id),
              quantity: l.quantity,
            })),
          }),
        },
        false,
      );
      clearCart(session.sessionId);
      router.push(`/customer/${restaurantSlug}/orders/${order.id}`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to place order",
      );
      setSubmitting(false);
    }
  }

  const subtotal = computeCartSubtotal(cart);
  const totalQty = cart.reduce((sum, l) => sum + l.quantity, 0);

  return (
    <main className="min-h-screen w-full bg-neutral-50">
      <header className="sticky top-0 z-20 border-b bg-white/95 backdrop-blur-md">
        <div className="flex w-full flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-3 lg:px-8">
          <div className="flex items-center justify-between gap-2 sm:min-w-0 sm:justify-start sm:gap-3">
            <RestoventLogo size="sm" />
            <div className="hidden h-7 w-px bg-neutral-200 sm:block" />
            <div className="hidden min-w-0 sm:block">
              <h1 className="truncate text-lg font-bold tracking-tight text-neutral-900">
                Your Cart
              </h1>
              {session && (
                <p className="truncate text-xs text-neutral-500">
                  {session.restaurantName} · Table {session.tableNumber}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
              <Link
                href={`/customer/${restaurantSlug}`}
                className="inline-flex h-8 items-center rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-semibold text-neutral-700"
              >
                ← Menu
              </Link>
              <Link
                href={`/customer/${restaurantSlug}/bill`}
                className="inline-flex h-8 items-center rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-semibold text-neutral-700"
              >
                Bill
              </Link>
              <ThemeToggle />
            </div>
          </div>

          <div className="border-t pt-2 sm:hidden">
            <h1 className="truncate text-sm font-bold text-neutral-900">
              Your Cart
            </h1>
            {session && (
              <p className="truncate text-[11px] text-neutral-500">
                {session.restaurantName} · Table {session.tableNumber}
              </p>
            )}
          </div>

          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            <Link
              href={`/customer/${restaurantSlug}`}
              className="inline-flex h-9 items-center rounded-xl border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
            >
              ← Menu
            </Link>
            <Link
              href={`/customer/${restaurantSlug}/bill`}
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

        {loading ? (
          <div className="rounded-2xl border bg-white p-8 text-center text-sm text-neutral-500">
            Loading cart...
          </div>
        ) : cart.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-white p-10 text-center">
            <p className="text-base font-semibold text-neutral-900">
              Your cart is empty
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Add dishes from the digital menu to place an order for your table.
            </p>
            <Link
              href={`/customer/${restaurantSlug}`}
              className="mt-4 inline-block rounded-xl bg-neutral-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-neutral-800"
            >
              Browse Menu
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="divide-y rounded-2xl border bg-white shadow-xs">
              {cart.map((line) => (
                <div
                  key={line.lineKey}
                  className="flex items-start justify-between gap-4 p-4 sm:p-5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-900">
                      {line.name}
                      {line.variantName ? (
                        <span className="ml-1.5 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                          {line.variantName}
                        </span>
                      ) : null}
                    </p>
                    {line.addons.length > 0 && (
                      <p className="mt-1 text-xs text-neutral-500">
                        + {line.addons.map((a) => a.name).join(", ")}
                      </p>
                    )}
                    <p className="mt-1.5 text-xs font-semibold tabular-nums text-neutral-700">
                      ₹{(computeLineUnitPrice(line) * line.quantity).toFixed(2)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 rounded-xl border bg-neutral-50 px-2.5 py-1 text-sm font-semibold">
                    <button
                      type="button"
                      onClick={() => updateQty(line.lineKey, -1)}
                      className="px-1.5"
                      aria-label="Decrease quantity"
                    >
                      −
                    </button>
                    <span className="min-w-5 text-center tabular-nums">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(line.lineKey, 1)}
                      className="px-1.5"
                      aria-label="Increase quantity"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border bg-white p-4 shadow-xs sm:p-5">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-neutral-500">
                Cooking Instructions (Optional)
              </label>
              <textarea
                value={specialNotes}
                onChange={(e) => setSpecialNotes(e.target.value)}
                placeholder="e.g., Less spicy, no onions, extra napkins..."
                rows={2}
                className="w-full rounded-xl border px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="rounded-2xl border bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-sm text-neutral-600">
                <span>Items ({totalQty})</span>
                <span className="tabular-nums">₹{subtotal.toFixed(2)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t pt-3 text-base font-bold text-neutral-900">
                <span>Estimated Subtotal</span>
                <span className="tabular-nums">₹{subtotal.toFixed(2)}</span>
              </div>
              <p className="mt-1.5 text-[11px] text-neutral-500">
                Final prices, taxes, and availability are verified on the server
                before sending to the kitchen.
              </p>
              <button
                type="button"
                disabled={submitting}
                onClick={placeOrder}
                className="mt-4 w-full rounded-xl bg-neutral-900 py-3.5 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-60"
              >
                {submitting
                  ? "Sending Order to Kitchen..."
                  : `Place Order · ₹${subtotal.toFixed(2)}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default function CustomerCartPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-neutral-500">
          Loading cart...
        </div>
      }
    >
      <CustomerCartContent />
    </Suspense>
  );
}
