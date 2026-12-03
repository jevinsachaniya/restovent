"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { ApiError, apiFetch } from "@/lib/api";

interface CustomerBillResponse {
  sessionStatus: string;
  bill: {
    billNumber: string;
    billStatus: string;
    subtotal: string;
    discountAmount: string;
    taxableAmount: string;
    taxTotal: string;
    serviceCharge: string;
    grandTotal: string;
    paidAmount: string;
    paymentStatus: string;
    taxBreakdown: {
      name: string;
      rate: string;
      isInclusive: boolean;
      amount: string;
    }[];
    items: {
      id: string;
      orderNumber: string;
      itemName: string;
      variantName: string | null;
      quantity: number;
      lineTotal: string;
    }[];
  };
}

function CustomerBillContent() {
  const params = useParams<{ restaurantSlug: string }>();
  const [data, setData] = useState<CustomerBillResponse | null>(null);
  const [noBillYet, setNoBillYet] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBill = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNoBillYet(false);
    try {
      const res = await apiFetch<CustomerBillResponse>(
        "/public/bill",
        {},
        false,
      );
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNoBillYet(true);
        setData(null);
      } else {
        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to load bill for this table session",
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBill();
  }, [loadBill]);

  async function handleGenerateOrSync() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<CustomerBillResponse>(
        "/public/bill/generate",
        { method: "POST", body: JSON.stringify({}) },
        false,
      );
      setData(res);
      setNoBillYet(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to generate bill right now",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen w-full bg-neutral-50">
      <header className="sticky top-0 z-20 border-b bg-white/95 backdrop-blur-md">
        <div className="flex w-full flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-3 lg:px-8">
          <div className="flex items-center justify-between gap-2 sm:min-w-0 sm:justify-start sm:gap-3">
            <RestoventLogo size="sm" />
            <div className="hidden h-7 w-px bg-neutral-200 sm:block" />
            <div className="hidden min-w-0 sm:block">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                Table Bill &amp; Receipt
              </p>
              <h1 className="truncate text-lg font-bold tracking-tight text-neutral-900">
                {data ? data.bill.billNumber : "Your Table Bill"}
              </h1>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
              <Link
                href={`/customer/${params.restaurantSlug}`}
                className="inline-flex h-8 items-center rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-semibold text-neutral-700"
              >
                ← Menu
              </Link>
              <ThemeToggle />
            </div>
          </div>

          <div className="border-t pt-2 sm:hidden">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
              Table Bill &amp; Receipt
            </p>
            <h1 className="truncate text-sm font-bold text-neutral-900">
              {data ? data.bill.billNumber : "Your Table Bill"}
            </h1>
          </div>

          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            <Link
              href={`/customer/${params.restaurantSlug}`}
              className="inline-flex h-9 items-center rounded-xl border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
            >
              ← Back to Menu
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border bg-white p-8 text-center text-sm text-neutral-500">
            Loading bill...
          </div>
        ) : noBillYet ? (
          <div className="rounded-2xl border bg-white p-8 text-center shadow-xs">
            <h2 className="text-lg font-bold text-neutral-900">
              No bill generated yet
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-neutral-600 sm:text-sm">
              Once your orders are accepted, you can generate your table bill
              here. If you order more items later, the bill updates
              automatically.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateOrSync}
              className="mt-5 rounded-xl bg-neutral-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-60"
            >
              {busy ? "Generating..." : "Generate Table Bill"}
            </button>
          </div>
        ) : !data ? null : (
          <div className="rounded-2xl border bg-white p-6 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                  Session: {data.sessionStatus}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {data.sessionStatus === "ACTIVE" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGenerateOrSync}
                    className="rounded-xl border px-3 py-1.5 text-xs font-semibold hover:bg-neutral-50 disabled:opacity-50"
                  >
                    {busy ? "Syncing..." : "Refresh Bill"}
                  </button>
                )}
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    data.bill.paymentStatus === "PAID"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {data.bill.paymentStatus}
                </span>
              </div>
            </div>

            <ul className="divide-y text-sm">
              {data.bill.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="font-medium text-neutral-900">
                      {item.quantity}x {item.itemName}
                      {item.variantName ? ` (${item.variantName})` : ""}
                    </p>
                    <p className="text-[11px] text-neutral-500">
                      Order {item.orderNumber}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    ₹{item.lineTotal}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-4 space-y-2 border-t pt-4 text-sm">
              <div className="flex justify-between text-neutral-600">
                <span>Subtotal</span>
                <span className="tabular-nums">₹{data.bill.subtotal}</span>
              </div>
              {Number(data.bill.discountAmount) > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="tabular-nums">
                    −₹{data.bill.discountAmount}
                  </span>
                </div>
              )}
              {Number(data.bill.serviceCharge) > 0 && (
                <div className="flex justify-between text-xs text-neutral-600">
                  <span>Service Charge</span>
                  <span className="tabular-nums">
                    ₹{data.bill.serviceCharge}
                  </span>
                </div>
              )}
              {data.bill.taxBreakdown.map((t, idx) => (
                <div
                  key={idx}
                  className="flex justify-between text-xs text-neutral-600"
                >
                  <span>
                    {t.name} ({t.rate}%{t.isInclusive ? " incl." : ""})
                  </span>
                  <span className="tabular-nums">₹{t.amount}</span>
                </div>
              ))}
              <div className="flex justify-between border-t pt-3 text-base font-bold text-neutral-900">
                <span>Grand Total</span>
                <span className="tabular-nums">₹{data.bill.grandTotal}</span>
              </div>
              <div className="flex justify-between text-sm text-neutral-600">
                <span>Paid Amount</span>
                <span className="tabular-nums">₹{data.bill.paidAmount}</span>
              </div>
            </div>

            {data.bill.paymentStatus !== "PAID" && (
              <div className="mt-5 rounded-xl bg-neutral-100 px-4 py-3 text-xs text-neutral-600">
                Your bill is ready. Online payment gateway integration will be
                enabled in a future release — please pay via Cash/UPI/Card at
                the counter.
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

export default function CustomerBillPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-neutral-500">
          Loading bill...
        </div>
      }
    >
      <CustomerBillContent />
    </Suspense>
  );
}
