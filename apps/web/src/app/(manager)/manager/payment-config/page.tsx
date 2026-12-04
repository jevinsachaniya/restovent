"use client";

import {
  CreditCard,
  History,
  Percent,
  QrCode,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface BillingSettings {
  discountAllowed: boolean;
  maxDiscountPercent: number;
  upiId: string | null;
  upiPayeeName: string | null;
  enableOnlineQrPayment: boolean;
}

interface TaxConfigRow {
  id: string;
  name: string;
  type: "PERCENTAGE" | "FIXED";
  rate: string;
  isInclusive: boolean;
  isServiceFee: boolean;
  isActive: boolean;
}

interface PaymentHistoryRow {
  id: string;
  billId: string;
  billNumber: string;
  tableNumber: string;
  tableName: string | null;
  amount: string;
  billGrandTotal: string;
  method: string;
  status: string;
  transactionId: string;
  referenceNote: string | null;
  paidBy: string;
  paidAt: string;
}

type ActiveTab = "upi" | "tax" | "history";

export default function ManagerPaymentConfigPage() {
  const [tab, setTab] = useState<ActiveTab>("upi");
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [creatingTax, setCreatingTax] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Payment & UPI settings
  const [upiId, setUpiId] = useState("");
  const [upiPayeeName, setUpiPayeeName] = useState("");
  const [enableOnlineQrPayment, setEnableOnlineQrPayment] = useState(true);
  const [discountAllowed, setDiscountAllowed] = useState(true);
  const [maxDiscountPercent, setMaxDiscountPercent] = useState("100");

  // Tax configs
  const [taxes, setTaxes] = useState<TaxConfigRow[]>([]);
  const [taxName, setTaxName] = useState("");
  const [taxType, setTaxType] = useState<"PERCENTAGE" | "FIXED">("PERCENTAGE");
  const [taxRate, setTaxRate] = useState("");
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [taxServiceFee, setTaxServiceFee] = useState(false);

  // Payment history
  const [payments, setPayments] = useState<PaymentHistoryRow[]>([]);
  const [historySearch, setHistorySearch] = useState("");

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [settingsData, taxData, paymentData] = await Promise.all([
        apiFetch<BillingSettings>("/manager/billing/settings"),
        apiFetch<TaxConfigRow[]>("/manager/billing/tax-configs"),
        apiFetch<PaymentHistoryRow[]>("/manager/billing/payments"),
      ]);
      setUpiId(settingsData.upiId ?? "");
      setUpiPayeeName(settingsData.upiPayeeName ?? "");
      setEnableOnlineQrPayment(settingsData.enableOnlineQrPayment ?? true);
      setDiscountAllowed(settingsData.discountAllowed ?? true);
      setMaxDiscountPercent(String(settingsData.maxDiscountPercent ?? 100));
      setTaxes(taxData);
      setPayments(paymentData);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to load payment configuration",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setError(null);
    setSuccess(null);
    try {
      const parsedDiscount = Math.min(
        100,
        Math.max(0, Number(maxDiscountPercent) || 0),
      );
      await apiFetch<BillingSettings>("/manager/billing/settings", {
        method: "PATCH",
        body: JSON.stringify({
          upiId: upiId.trim(),
          upiPayeeName: upiPayeeName.trim(),
          enableOnlineQrPayment,
          discountAllowed,
          maxDiscountPercent: parsedDiscount,
        }),
      });
      setSuccess(
        "Payment & UPI settings saved. Customer QR codes will now use this UPI ID.",
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save settings",
      );
    } finally {
      setSavingSettings(false);
    }
  }

  async function createTax(e: React.FormEvent) {
    e.preventDefault();
    if (!taxName.trim() || Number(taxRate) < 0) return;
    setCreatingTax(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/manager/billing/tax-configs", {
        method: "POST",
        body: JSON.stringify({
          name: taxName.trim(),
          type: taxType,
          rate: Number(taxRate),
          isInclusive: taxInclusive,
          isServiceFee: taxServiceFee,
          isActive: true,
        }),
      });
      setTaxName("");
      setTaxRate("");
      setTaxInclusive(false);
      setTaxServiceFee(false);
      setSuccess("Tax configuration added.");
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to create tax rule",
      );
    } finally {
      setCreatingTax(false);
    }
  }

  async function toggleTaxActive(item: TaxConfigRow) {
    setError(null);
    try {
      await apiFetch(`/manager/billing/tax-configs/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to update tax rule",
      );
    }
  }

  async function deleteTax(id: string) {
    if (!window.confirm("Delete this tax configuration?")) return;
    setError(null);
    try {
      await apiFetch(`/manager/billing/tax-configs/${id}`, {
        method: "DELETE",
      });
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to delete tax rule",
      );
    }
  }

  const filteredPayments = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter(
      (p) =>
        p.billNumber.toLowerCase().includes(q) ||
        p.tableNumber.toLowerCase().includes(q) ||
        p.paidBy.toLowerCase().includes(q) ||
        p.transactionId.toLowerCase().includes(q) ||
        p.method.toLowerCase().includes(q),
    );
  }, [historySearch, payments]);

  return (
    <ProtectedPortalShell
      title="Payment Configuration"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      {/* Top Tabs */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("upi")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === "upi"
                ? "bg-[#001B56] text-white shadow-xs"
                : "border border-[#E5EAF2] bg-white text-[#17243D] hover:bg-[#EAF0FA]"
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" />
            UPI &amp; Payment Settings
          </button>
          <button
            type="button"
            onClick={() => setTab("tax")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === "tax"
                ? "bg-[#001B56] text-white shadow-xs"
                : "border border-[#E5EAF2] bg-white text-[#17243D] hover:bg-[#EAF0FA]"
            }`}
          >
            <Percent className="h-3.5 w-3.5" />
            Tax Configuration
          </button>
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === "history"
                ? "bg-[#001B56] text-white shadow-xs"
                : "border border-[#E5EAF2] bg-white text-[#17243D] hover:bg-[#EAF0FA]"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Payment History ({payments.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#17243D] hover:bg-[#EAF0FA]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {success}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#E5EAF2] bg-white p-8 text-center text-sm text-[#667085]">
          Loading payment configuration...
        </div>
      ) : tab === "upi" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={saveSettings}
            className="space-y-4 rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs lg:col-span-2"
          >
            <div>
              <h2 className="text-base font-bold text-[#17243D]">
                UPI &amp; Billing Settings
              </h2>
              <p className="text-xs text-[#667085]">
                Enter your restaurant UPI ID. When customers scan the QR code on
                the Customer Portal, payments go directly to this UPI ID.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#667085]">
                  Merchant / Restaurant UPI ID
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="e.g. restaurant@okaxis"
                  className="w-full rounded-xl border border-[#E5EAF2] px-3.5 py-2.5 text-sm text-[#17243D] outline-none focus:border-[#001B56]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#667085]">
                  UPI Payee Display Name
                </label>
                <input
                  type="text"
                  value={upiPayeeName}
                  onChange={(e) => setUpiPayeeName(e.target.value)}
                  placeholder="e.g. Spice Garden Restaurant"
                  className="w-full rounded-xl border border-[#E5EAF2] px-3.5 py-2.5 text-sm text-[#17243D] outline-none focus:border-[#001B56]"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E5EAF2] bg-[#F4F6FA] px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-[#17243D]">
                    Enable Online QR Payment
                  </p>
                  <p className="text-xs text-[#667085]">
                    Allow customers to pay bills via UPI QR
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={enableOnlineQrPayment}
                  onChange={(e) => setEnableOnlineQrPayment(e.target.checked)}
                  className="h-4 w-4 accent-[#001B56]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E5EAF2] bg-[#F4F6FA] px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-[#17243D]">
                    Allow Bill Discounts
                  </p>
                  <p className="text-xs text-[#667085]">
                    Permit discounts during bill generation
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={discountAllowed}
                  onChange={(e) => setDiscountAllowed(e.target.checked)}
                  className="h-4 w-4 accent-[#001B56]"
                />
              </label>
            </div>

            <div className="max-w-xs">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#667085]">
                Max Discount Allowed (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={maxDiscountPercent}
                onChange={(e) => setMaxDiscountPercent(e.target.value)}
                className="w-full rounded-xl border border-[#E5EAF2] px-3.5 py-2.5 text-sm text-[#17243D] outline-none focus:border-[#001B56]"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 rounded-xl bg-[#001B56] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0B2D70] disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {savingSettings ? "Saving..." : "Save Payment Settings"}
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2 text-[#001B56]">
              <QrCode className="h-5 w-5" />
              <h3 className="text-sm font-bold">Active Customer QR Target</h3>
            </div>
            <p className="mt-2 text-xs text-[#667085]">
              Whenever a customer clicks <strong>Generate QR</strong> on their
              bill page, the generated UPI QR code uses:
            </p>
            <div className="mt-4 space-y-2 rounded-xl border border-[#E5EAF2] bg-[#F4F6FA] p-4 text-xs">
              <div>
                <span className="font-semibold text-[#667085]">UPI ID:</span>
                <p className="mt-0.5 font-mono text-sm font-bold text-[#17243D]">
                  {upiId.trim() || "Not set (fallback: restovent@upi)"}
                </p>
              </div>
              <div>
                <span className="font-semibold text-[#667085]">Payee Name:</span>
                <p className="mt-0.5 font-semibold text-[#17243D]">
                  {upiPayeeName.trim() || "Restaurant Name"}
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : tab === "tax" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs lg:col-span-2">
            <h2 className="mb-3 text-base font-bold text-[#17243D]">
              Configured Taxes &amp; Service Charges
            </h2>
            {taxes.length === 0 ? (
              <p className="text-sm text-[#667085]">
                No tax rules configured yet.
              </p>
            ) : (
              <div className="divide-y divide-[#E5EAF2]">
                {taxes.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#17243D]">
                        {t.name}{" "}
                        <span className="ml-1.5 rounded-full bg-[#EAF0FA] px-2 py-0.5 text-[11px] font-semibold text-[#001B56]">
                          {t.type === "PERCENTAGE"
                            ? `${t.rate}%`
                            : `₹${t.rate}`}
                        </span>
                      </p>
                      <p className="text-xs text-[#667085]">
                        {t.isServiceFee ? "Service Charge" : "Tax"} ·{" "}
                        {t.isInclusive ? "Inclusive" : "Exclusive"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void toggleTaxActive(t)}
                        className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                          t.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-neutral-100 text-neutral-600"
                        }`}
                      >
                        {t.isActive ? "Active" : "Inactive"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteTax(t.id)}
                        aria-label={`Delete ${t.name}`}
                        className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={createTax}
            className="space-y-3 rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs"
          >
            <h3 className="text-base font-bold text-[#17243D]">
              Add Tax / Charge
            </h3>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#667085]">
                Name
              </label>
              <input
                type="text"
                required
                value={taxName}
                onChange={(e) => setTaxName(e.target.value)}
                placeholder="e.g. CGST, SGST, Service Charge"
                className="w-full rounded-xl border border-[#E5EAF2] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#667085]">
                  Type
                </label>
                <CustomSelect
                  value={taxType}
                  onChange={(v) => setTaxType(v as "PERCENTAGE" | "FIXED")}
                  options={[
                    { value: "PERCENTAGE", label: "Percentage (%)" },
                    { value: "FIXED", label: "Fixed (₹)" },
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#667085]">
                  Rate
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  placeholder="2.5"
                  className="w-full rounded-xl border border-[#E5EAF2] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-[#17243D]">
              <input
                type="checkbox"
                checked={taxInclusive}
                onChange={(e) => setTaxInclusive(e.target.checked)}
                className="accent-[#001B56]"
              />
              Price Inclusive Tax
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-[#17243D]">
              <input
                type="checkbox"
                checked={taxServiceFee}
                onChange={(e) => setTaxServiceFee(e.target.checked)}
                className="accent-[#001B56]"
              />
              Mark as Service Charge
            </label>
            <button
              type="submit"
              disabled={creatingTax}
              className="w-full rounded-xl bg-[#001B56] py-2.5 text-xs font-semibold text-white hover:bg-[#0B2D70] disabled:opacity-60"
            >
              {creatingTax ? "Adding..." : "Add Tax Rule"}
            </button>
          </form>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#17243D]">
                Payment History
              </h2>
              <p className="text-xs text-[#667085]">
                All recorded payments with payer, table number, time, and
                transaction ID.
              </p>
            </div>
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search table, bill, payer, or txn ID..."
              className="w-full max-w-xs rounded-xl border border-[#E5EAF2] px-3.5 py-2 text-xs"
            />
          </div>

          {filteredPayments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E5EAF2] p-8 text-center text-sm text-[#667085]">
              No payment records found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF2] bg-[#F4F6FA] text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                    <th className="px-3 py-2.5">Paid By</th>
                    <th className="px-3 py-2.5">Table</th>
                    <th className="px-3 py-2.5">Bill</th>
                    <th className="px-3 py-2.5">Amount</th>
                    <th className="px-3 py-2.5">Method</th>
                    <th className="px-3 py-2.5">Transaction ID</th>
                    <th className="px-3 py-2.5">Payment Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF2]">
                  {filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F4F6FA]/60">
                      <td className="px-3 py-3 font-semibold text-[#17243D]">
                        {p.paidBy}
                      </td>
                      <td className="px-3 py-3 text-[#17243D]">
                        Table {p.tableNumber}
                      </td>
                      <td className="px-3 py-3">
                        <Link
                          href={`/manager/billing/${p.billId}`}
                          className="font-semibold text-[#001B56] hover:underline"
                        >
                          {p.billNumber}
                        </Link>
                      </td>
                      <td className="px-3 py-3 font-bold tabular-nums text-[#16834A]">
                        ₹{p.amount}
                      </td>
                      <td className="px-3 py-3">
                        <span className="rounded-full bg-[#EAF0FA] px-2.5 py-0.5 text-[10px] font-semibold text-[#001B56]">
                          {p.method} · {p.status}
                        </span>
                      </td>
                      <td className="max-w-[220px] truncate px-3 py-3 font-mono text-[11px] text-[#667085]">
                        {p.transactionId}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-[#667085]">
                        {new Date(p.paidAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </ProtectedPortalShell>
  );
}
