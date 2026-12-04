"use client";

import { Download, Printer, QrCode } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { Suspense, useCallback, useEffect, useState } from "react";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { ApiError, apiFetch } from "@/lib/api";
import { aggregateBillItems, downloadBillReceipt } from "@/lib/download-bill";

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
    createdAt?: string;
    restaurantDetails?: {
      restaurantName: string;
      ownerName: string | null;
      phone: string | null;
      email: string | null;
      address: string | null;
      tableNumber: string | null;
      upiId?: string | null;
      upiPayeeName?: string | null;
    };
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

  // Temporary Test Online Payment UI state (QR Code only)
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [generatingQr, setGeneratingQr] = useState(false);
  const [referenceNote, setReferenceNote] = useState("");
  const [paying, setPaying] = useState(false);
  const [paySuccess, setPaySuccess] = useState<string | null>(null);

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

  async function handleGenerateQr() {
    if (!data) return;
    setGeneratingQr(true);
    setError(null);
    try {
      const payeeName =
        data.bill.restaurantDetails?.upiPayeeName?.trim() ||
        data.bill.restaurantDetails?.restaurantName ||
        "RESTOVENT";
      const upiId =
        data.bill.restaurantDetails?.upiId?.trim() || "restovent@upi";
      const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${outstanding.toFixed(2)}&cu=INR&tn=${encodeURIComponent(data.bill.billNumber)}`;
      const url = await QRCode.toDataURL(upiUri, {
        width: 240,
        margin: 2,
        color: {
          dark: "#001B56",
          light: "#FFFFFF",
        },
      });
      setQrDataUrl(url);
    } catch {
      setError("Unable to generate QR code right now");
    } finally {
      setGeneratingQr(false);
    }
  }

  async function handleTestOnlinePayment() {
    if (!data) return;
    setPaying(true);
    setError(null);
    const idempotencyKey =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `pay-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    try {
      const res = await apiFetch<CustomerBillResponse>(
        "/public/bill/pay-test",
        {
          method: "POST",
          body: JSON.stringify({
            idempotencyKey,
            method: "UPI",
            referenceNote: referenceNote.trim() || undefined,
          }),
        },
        false,
      );
      setData(res);
      setPayModalOpen(false);
      setQrDataUrl(null);
      setReferenceNote("");
      setPaySuccess(
        "Payment completed via QR Code (Temporary Test Mode). Manager portal is updated.",
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to complete test payment right now",
      );
    } finally {
      setPaying(false);
    }
  }

  const outstanding = data
    ? Math.max(
        0,
        Number(data.bill.grandTotal) - Number(data.bill.paidAmount),
      )
    : 0;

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

        {paySuccess && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
            {paySuccess}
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
          <div className="rounded-2xl border bg-white p-5 shadow-xs sm:p-6">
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
              {aggregateBillItems(data.bill.items).map((item) => (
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

            {data.bill.paymentStatus !== "PAID" && outstanding > 0 && (
              <div className="mt-5 space-y-3 border-t pt-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-neutral-900">
                      Payable Balance: ₹{outstanding.toFixed(2)}
                    </p>
                    <p className="text-xs text-neutral-500">
                      Temporary Online Payment (for testing) or pay at the
                      counter.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQrDataUrl(null);
                      setPayModalOpen(true);
                    }}
                    className="shrink-0 rounded-xl bg-neutral-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800"
                  >
                    Pay Now · ₹{outstanding.toFixed(2)}
                  </button>
                </div>
              </div>
            )}

            {data.bill.paymentStatus === "PAID" && (
              <div className="mt-5 flex flex-col gap-3 border-t border-[#E5EAF2] pt-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#16834A]">
                    Payment Complete · Bill Settled
                  </p>
                  <p className="text-xs text-[#667085]">
                    Download or print a copy of your payment bill.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadBillReceipt({
                        billNumber: data.bill.billNumber,
                        restaurantName:
                          data.bill.restaurantDetails?.restaurantName,
                        ownerName: data.bill.restaurantDetails?.ownerName,
                        phone: data.bill.restaurantDetails?.phone,
                        email: data.bill.restaurantDetails?.email,
                        address: data.bill.restaurantDetails?.address,
                        tableLabel: data.bill.restaurantDetails?.tableNumber
                          ? `Table ${data.bill.restaurantDetails.tableNumber}`
                          : undefined,
                        createdAt: data.bill.createdAt,
                        subtotal: data.bill.subtotal,
                        discountAmount: data.bill.discountAmount,
                        serviceCharge: data.bill.serviceCharge,
                        grandTotal: data.bill.grandTotal,
                        paidAmount: data.bill.paidAmount,
                        paymentStatus: data.bill.paymentStatus,
                        taxBreakdown: data.bill.taxBreakdown,
                        items: data.bill.items,
                      })
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-[#001B56] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0B2D70]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Payment Bill
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#E5EAF2] bg-white px-4 py-2.5 text-xs font-semibold text-[#17243D] transition hover:bg-[#EAF0FA]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print / PDF
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {payModalOpen && data && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3 border-b pb-4">
              <div>
                <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-800">
                  Temporary Test Payment
                </span>
                <h3 className="mt-1.5 text-lg font-bold text-neutral-900">
                  Pay ₹{outstanding.toFixed(2)}
                </h3>
                <p className="text-xs text-neutral-500">
                  Select a payment option to test end-to-end bill settlement.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPayModalOpen(false);
                  setQrDataUrl(null);
                }}
                className="rounded-lg border px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-100"
              >
                Close
              </button>
            </div>

            {/* Single Online Payment Option: QR Code */}
            <div className="mt-4">
              <div className="flex items-center justify-between rounded-xl border border-[#001B56] bg-[#F4F6FA] px-3.5 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#001B56] text-white">
                    <QrCode className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="font-semibold text-[#17243D]">QR Code</p>
                    <p className="text-xs text-[#667085]">
                      Scan &amp; Pay via UPI QR Code
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[#001B56] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                  Selected
                </span>
              </div>
            </div>

            {!qrDataUrl ? (
              <div className="mt-4">
                <button
                  type="button"
                  disabled={generatingQr}
                  onClick={handleGenerateQr}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#001B56] py-3 text-sm font-semibold text-white transition hover:bg-[#0B2D70] disabled:opacity-60"
                >
                  <QrCode className="h-4 w-4" />
                  {generatingQr ? "Generating QR..." : "Generate QR"}
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex flex-col items-center rounded-2xl border border-[#E5EAF2] bg-[#F4F6FA] p-4">
                  <p className="mb-2.5 text-center text-xs font-semibold text-[#001B56]">
                    Scan &amp; Pay with any UPI app
                  </p>
                  <img
                    src={qrDataUrl}
                    alt={`UPI QR Code for ${data.bill.billNumber}`}
                    className="h-44 w-44 rounded-xl border border-[#E5EAF2] bg-white p-2 shadow-xs"
                  />
                  <p className="mt-2 text-xs font-semibold text-[#17243D]">
                    Amount: ₹{outstanding.toFixed(2)}
                  </p>
                  <p className="text-[11px] text-[#667085]">
                    UPI ID:{" "}
                    <span className="font-mono font-semibold text-[#17243D]">
                      {data.bill.restaurantDetails?.upiId?.trim() ||
                        "restovent@upi"}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#667085]">
                    Bill {data.bill.billNumber}
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    Reference / UPI ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={referenceNote}
                    onChange={(e) => setReferenceNote(e.target.value)}
                    placeholder="e.g. customer@upi or TXN12345"
                    className="w-full rounded-xl border px-3.5 py-2 text-sm"
                  />
                </div>

                <button
                  type="button"
                  disabled={paying}
                  onClick={handleTestOnlinePayment}
                  className="w-full rounded-xl bg-neutral-900 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-60"
                >
                  {paying
                    ? "Processing Payment..."
                    : `Confirm & Pay ₹${outstanding.toFixed(2)}`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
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
