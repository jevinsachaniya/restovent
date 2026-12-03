"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface SalesReport {
  totals: {
    totalBills: number;
    totalSales: string;
    paidAmount: string;
    outstandingAmount: string;
    taxCollected: string;
    serviceCharges: string;
    discounts: string;
  };
  paymentMethodBreakdown: {
    method: string;
    count: number;
    total: string;
  }[];
  dailySales: {
    date: string;
    billsCount: number;
    totalSales: string;
    paidAmount: string;
  }[];
}

export default function ManagerReportsPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [report, setReport] = useState<SalesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const data = await apiFetch<SalesReport>(
        `/manager/reports/summary?${params.toString()}`,
      );
      setReport(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load reports",
      );
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ProtectedPortalShell
      title="Sales & Tax Reports"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border bg-white p-4">
        <div>
          <label className="block text-xs text-neutral-600">From Date</label>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="mt-1 rounded-lg border px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-neutral-600">To Date</label>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="mt-1 rounded-lg border px-3 py-1.5 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg bg-neutral-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Apply Filter
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading || !report ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading reports...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
            <MetricCard label="Total Bills" value={String(report.totals.totalBills)} />
            <MetricCard label="Total Sales" value={`₹${report.totals.totalSales}`} />
            <MetricCard label="Paid" value={`₹${report.totals.paidAmount}`} />
            <MetricCard label="Outstanding" value={`₹${report.totals.outstandingAmount}`} />
            <MetricCard label="Tax Collected" value={`₹${report.totals.taxCollected}`} />
            <MetricCard label="Service Charges" value={`₹${report.totals.serviceCharges}`} />
            <MetricCard label="Discounts" value={`₹${report.totals.discounts}`} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg border bg-white p-5">
              <h2 className="mb-3 text-base font-semibold">
                Payment Method Breakdown
              </h2>
              {report.paymentMethodBreakdown.length === 0 ? (
                <p className="text-sm text-neutral-500">No payments in range.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {report.paymentMethodBreakdown.map((m) => (
                    <li
                      key={m.method}
                      className="flex justify-between py-2"
                    >
                      <span>
                        {m.method} ({m.count})
                      </span>
                      <span className="font-semibold">₹{m.total}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border bg-white p-5">
              <h2 className="mb-3 text-base font-semibold">Daily Sales</h2>
              {report.dailySales.length === 0 ? (
                <p className="text-sm text-neutral-500">No bills in range.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {report.dailySales.map((d) => (
                    <li key={d.date} className="flex justify-between py-2">
                      <span>
                        {d.date} ({d.billsCount} bills)
                      </span>
                      <span className="font-semibold">₹{d.totalSales}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </ProtectedPortalShell>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-white p-4">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="mt-1 text-lg font-bold text-neutral-900">{value}</p>
    </div>
  );
}
