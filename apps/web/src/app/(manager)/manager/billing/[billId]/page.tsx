"use client";

import { Download } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { aggregateBillItems, downloadBillReceipt } from "@/lib/download-bill";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface BillDetail {
  id: string;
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
  createdAt?: string;
  restaurantDetails?: {
    restaurantName: string;
    ownerName: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    tableNumber: string | null;
  };
  taxBreakdown: {
    name: string;
    rate: string;
    isInclusive: boolean;
    isServiceFee: boolean;
    amount: string;
  }[];
  tableSession: {
    id: string;
    status: string;
    table: { tableNumber: string; name: string | null };
  };
  items: {
    id: string;
    orderNumber: string;
    itemName: string;
    variantName: string | null;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }[];
  payments: {
    id: string;
    amount: string;
    method: string;
    status: string;
    referenceNote: string | null;
    paidAt: string;
  }[];
}

function BillDetailContent() {
  const params = useParams<{ billId: string }>();
  const [bill, setBill] = useState<BillDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"CASH" | "UPI" | "CARD" | "OTHER">(
    "CASH",
  );
  const [referenceNote, setReferenceNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<BillDetail>(
        `/manager/billing/bills/${params.billId}`,
      );
      setBill(data);
      const rem = (Number(data.grandTotal) - Number(data.paidAmount)).toFixed(
        2,
      );
      setAmount(Number(rem) > 0 ? rem : "");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load bill");
    } finally {
      setLoading(false);
    }
  }, [params.billId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function recordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!bill) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/manager/billing/bills/${bill.id}/payments`, {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: `pay-${bill.id}-${Date.now()}`,
          amount: Number(amount),
          method,
          referenceNote: referenceNote.trim() || undefined,
        }),
      });
      setReferenceNote("");
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to record payment",
      );
    } finally {
      setBusy(false);
    }
  }

  async function closeSession() {
    if (!bill || !window.confirm("Close this table session now?")) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(
        `/manager/billing/sessions/${bill.tableSession.id}/close`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
      );
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to close session",
      );
    } finally {
      setBusy(false);
    }
  }

  const outstanding = bill
    ? Math.max(0, Number(bill.grandTotal) - Number(bill.paidAmount)).toFixed(2)
    : "0.00";

  return (
    <ProtectedPortalShell
      title={bill ? bill.billNumber : "Bill Checkout"}
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="mb-4">
        <Link
          href="/manager/billing"
          className="text-sm text-neutral-600 hover:underline"
        >
          ← Back to Billing
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading || !bill ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading bill...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Itemized Bill */}
          <section className="rounded-lg border bg-white p-6">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-lg font-semibold">
                  Table {bill.tableSession.table.tableNumber}
                </h2>
                <p className="text-xs text-neutral-500">
                  Session: {bill.tableSession.status} · Bill: {bill.billStatus}
                </p>
              </div>
              <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold">
                {bill.paymentStatus}
              </span>
            </div>

            <ul className="mt-4 divide-y text-sm">
              {aggregateBillItems(bill.items).map((item) => (
                <li key={item.id} className="flex justify-between py-2">
                  <div>
                    <p className="font-medium">
                      {item.quantity}x {item.itemName}
                      {item.variantName ? ` (${item.variantName})` : ""}
                    </p>
                    <p className="text-xs text-neutral-500">
                      Order {item.orderNumber}
                    </p>
                  </div>
                  <span className="font-medium">₹{item.lineTotal}</span>
                </li>
              ))}
            </ul>

            <div className="mt-4 space-y-1.5 border-t pt-4 text-sm">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{bill.subtotal}</span>
              </div>
              {Number(bill.discountAmount) > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>−₹{bill.discountAmount}</span>
                </div>
              )}
              <div className="flex justify-between text-xs text-neutral-500">
                <span>Taxable Amount</span>
                <span>₹{bill.taxableAmount}</span>
              </div>
              {bill.taxBreakdown.map((t, i) => (
                <div
                  key={i}
                  className="flex justify-between text-xs text-neutral-600"
                >
                  <span>
                    {t.name} ({t.rate}%{t.isInclusive ? " incl." : ""})
                  </span>
                  <span>₹{t.amount}</span>
                </div>
              ))}
              <div className="flex justify-between border-t pt-2 text-base font-bold">
                <span>Grand Total</span>
                <span>₹{bill.grandTotal}</span>
              </div>
              <div className="flex justify-between text-sm text-neutral-600">
                <span>Paid</span>
                <span>₹{bill.paidAmount}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold">
                <span>Outstanding Balance</span>
                <span>₹{outstanding}</span>
              </div>
            </div>
          </section>

          {/* Payment Recording & Closure */}
          <section className="space-y-6">
            {Number(outstanding) > 0 && (
              <div className="rounded-lg border bg-white p-6">
                <h2 className="mb-3 text-lg font-semibold">Record Payment</h2>
                <form onSubmit={recordPayment} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-neutral-600">
                        Amount (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        required
                        className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600">
                        Method
                      </label>
                      <CustomSelect
                        value={method}
                        onChange={(val) =>
                          setMethod(
                            val as "CASH" | "UPI" | "CARD" | "OTHER",
                          )
                        }
                        options={[
                          { value: "CASH", label: "CASH" },
                          { value: "UPI", label: "UPI" },
                          { value: "CARD", label: "CARD" },
                          { value: "OTHER", label: "OTHER" },
                        ]}
                        className="mt-1"
                      />
                    </div>
                  </div>
                  <input
                    value={referenceNote}
                    onChange={(e) => setReferenceNote(e.target.value)}
                    placeholder="Optional note (e.g. UPI ref / cash drawer)"
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-neutral-900 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {busy ? "Recording..." : "Record Manual Payment"}
                  </button>
                </form>
              </div>
            )}

            <div className="rounded-lg border bg-white p-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Payment History</h2>
                <div className="flex flex-wrap items-center gap-2">
                  {bill.paymentStatus === "PAID" && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadBillReceipt({
                          billNumber: bill.billNumber,
                          restaurantName: bill.restaurantDetails?.restaurantName,
                          ownerName: bill.restaurantDetails?.ownerName,
                          phone: bill.restaurantDetails?.phone,
                          email: bill.restaurantDetails?.email,
                          address: bill.restaurantDetails?.address,
                          tableLabel: `Table ${bill.tableSession.table.tableNumber}`,
                          createdAt: bill.createdAt,
                          subtotal: bill.subtotal,
                          discountAmount: bill.discountAmount,
                          serviceCharge: bill.serviceCharge,
                          grandTotal: bill.grandTotal,
                          paidAmount: bill.paidAmount,
                          paymentStatus: bill.paymentStatus,
                          taxBreakdown: bill.taxBreakdown,
                          items: bill.items,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#001B56] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B2D70]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Payment Bill
                    </button>
                  )}
                  {bill.tableSession.status === "ACTIVE" &&
                    bill.paymentStatus === "PAID" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={closeSession}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Close Table Session
                      </button>
                    )}
                </div>
              </div>
              {bill.payments.length === 0 ? (
                <p className="text-sm text-neutral-500">
                  No payments recorded yet.
                </p>
              ) : (
                <ul className="divide-y text-sm">
                  {bill.payments.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between py-2"
                    >
                      <div>
                        <p className="font-medium">
                          {p.method} · ₹{p.amount}
                        </p>
                        {p.referenceNote && (
                          <p className="text-xs text-neutral-500">
                            {p.referenceNote}
                          </p>
                        )}
                      </div>
                      <span className="text-xs text-neutral-500">
                        {new Date(p.paidAt).toLocaleTimeString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
    </ProtectedPortalShell>
  );
}

export default function ManagerBillDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-neutral-500">
          Loading bill...
        </div>
      }
    >
      <BillDetailContent />
    </Suspense>
  );
}
