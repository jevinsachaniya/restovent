"use client";

import {
  BarChart3,
  Clock,
  IndianRupee,
  Receipt,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { DatePicker } from "@/components/ui/DatePicker";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface HourlyOrderBucket {
  hour: number;
  label: string;
  ordersCount: number;
  revenue: string;
}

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
  ordersSummary?: {
    totalOrders: number;
    activeOrders: number;
    averageOrderValue: string;
    peakHour: HourlyOrderBucket | null;
  };
  hourlyOrders?: HourlyOrderBucket[];
  orderStatusBreakdown?: {
    status: string;
    count: number;
  }[];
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

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export default function ManagerDashboardPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [report, setReport] = useState<SalesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredHour, setHoveredHour] = useState<HourlyOrderBucket | null>(
    null,
  );

  const load = useCallback(
    async (overrideFrom?: string, overrideTo?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        const f = overrideFrom !== undefined ? overrideFrom : from;
        const t = overrideTo !== undefined ? overrideTo : to;
        if (f) params.set("from", f);
        if (t) params.set("to", t);
        const data = await apiFetch<SalesReport>(
          `/manager/reports/summary?${params.toString()}`,
        );
        setReport(data);
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Failed to load dashboard",
        );
      } finally {
        setLoading(false);
      }
    },
    [from, to],
  );

  useEffect(() => {
    void load();
  }, [load]);

  function applyPreset(days: number) {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (days - 1));
    const f = toIsoDate(start);
    const t = toIsoDate(end);
    setFrom(f);
    setTo(t);
    void load(f, t);
  }

  const hourlyData = report?.hourlyOrders ?? [];
  const maxHourlyOrders = Math.max(
    1,
    ...hourlyData.map((h) => h.ordersCount),
  );
  const peakHour = report?.ordersSummary?.peakHour ?? null;

  const dailySales = report?.dailySales ?? [];
  const maxDailySales = Math.max(
    1,
    ...dailySales.map((d) => Number(d.totalSales) || 0),
  );

  const totalPaymentsAmount = (report?.paymentMethodBreakdown ?? []).reduce(
    (sum, p) => sum + Number(p.total),
    0,
  );

  return (
    <ProtectedPortalShell
      title="Overview & Sales Analytics"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      {/* Filter & Quick Presets Bar */}
      <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-4 shadow-xs lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-[#667085]">
            Quick Range:
          </span>
          <button
            type="button"
            onClick={() => applyPreset(1)}
            className="rounded-xl border border-[#E5EAF2] bg-[#F4F6FA] px-3 py-1.5 text-xs font-semibold text-[#17243D] transition hover:border-[#001B56] hover:bg-[#EAF0FA]"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => applyPreset(7)}
            className="rounded-xl border border-[#E5EAF2] bg-[#F4F6FA] px-3 py-1.5 text-xs font-semibold text-[#17243D] transition hover:border-[#001B56] hover:bg-[#EAF0FA]"
          >
            Last 7 Days
          </button>
          <button
            type="button"
            onClick={() => applyPreset(30)}
            className="rounded-xl border border-[#E5EAF2] bg-[#F4F6FA] px-3 py-1.5 text-xs font-semibold text-[#17243D] transition hover:border-[#001B56] hover:bg-[#EAF0FA]"
          >
            Last 30 Days
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <DatePicker
            value={from}
            onChange={setFrom}
            placeholder="From Date"
            align="left"
          />
          <DatePicker
            value={to}
            onChange={setTo}
            placeholder="To Date"
            align="right"
          />
          <button
            type="button"
            onClick={() => void load()}
            className="h-9 rounded-xl bg-[#001B56] px-4 text-xs font-semibold text-white transition hover:bg-[#0B2D70]"
          >
            Apply Filter
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-[#DC4040]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC4040]">
          {error}
        </div>
      )}

      {loading || !report ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 animate-pulse rounded-2xl border border-[#E5EAF2] bg-white p-5"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Primary KPI Dashboard Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              icon={IndianRupee}
              label="Total Sales"
              value={`₹${report.totals.totalSales}`}
              subtext={`Paid ₹${report.totals.paidAmount} · Due ₹${report.totals.outstandingAmount}`}
            />
            <KpiCard
              icon={ShoppingBag}
              label="Orders Volume"
              value={String(report.ordersSummary?.totalOrders ?? 0)}
              subtext={`Avg Order Value ₹${report.ordersSummary?.averageOrderValue ?? "0.00"}`}
            />
            <KpiCard
              icon={Clock}
              label="Peak Order Hour"
              value={peakHour ? peakHour.label : "No orders"}
              subtext={
                peakHour
                  ? `${peakHour.ordersCount} orders · ₹${peakHour.revenue}`
                  : "Orders by hour will appear here"
              }
              accent
            />
            <KpiCard
              icon={Receipt}
              label="Bills & Taxes"
              value={`${report.totals.totalBills} Bills`}
              subtext={`Tax ₹${report.totals.taxCollected} · Service ₹${report.totals.serviceCharges}`}
            />
          </div>

          {/* Hourly Order Traffic Bar Chart */}
          <section className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <BarChart3 className="h-4 w-4 text-[#001B56]" />
                  <h2 className="text-base font-bold text-[#17243D]">
                    Hourly Order Distribution (Peak Hours)
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-[#667085]">
                  Shows which hours of the day receive the highest order volume.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                {hoveredHour && (
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[#E5EAF2] bg-[#EAF0FA] px-3 py-1 text-xs font-semibold text-[#001B56]">
                    <span>{hoveredHour.label}</span>
                    <span>·</span>
                    <span>{hoveredHour.ordersCount} orders</span>
                    <span>·</span>
                    <span>₹{hoveredHour.revenue}</span>
                  </div>
                )}
                <span className="inline-flex items-center gap-1.5 text-[#667085]">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#001B56]" />
                  Regular Hour
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#9A4100]">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#FF7E18]" />
                  Peak Hour
                </span>
              </div>
            </div>

            <div className="overflow-x-auto pb-2">
              <div className="flex h-52 min-w-[640px] items-end gap-1.5 border-b border-[#E5EAF2] px-1 pt-6 pb-2">
                {hourlyData.map((bucket) => {
                  const pct =
                    bucket.ordersCount > 0
                      ? Math.max(
                          10,
                          Math.round(
                            (bucket.ordersCount / maxHourlyOrders) * 100,
                          ),
                        )
                      : 4;
                  const isPeak =
                    peakHour !== null &&
                    bucket.hour === peakHour.hour &&
                    bucket.ordersCount > 0;

                  return (
                    <div
                      key={bucket.hour}
                      onMouseEnter={() => setHoveredHour(bucket)}
                      onMouseLeave={() => setHoveredHour(null)}
                      title={`${bucket.label}: ${bucket.ordersCount} orders (₹${bucket.revenue})`}
                      className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                    >
                      <span className="text-[10px] font-semibold tabular-nums text-[#667085] opacity-0 transition group-hover:opacity-100">
                        {bucket.ordersCount}
                      </span>
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t-md transition-all ${
                          bucket.ordersCount === 0
                            ? "bg-[#E5EAF2]"
                            : isPeak
                              ? "bg-[#FF7E18] hover:bg-[#e56d10]"
                              : "bg-[#001B56] hover:bg-[#0B2D70]"
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex min-w-[640px] gap-1.5 px-1 text-center text-[10px] font-medium text-[#667085]">
                {hourlyData.map((bucket) => (
                  <span key={bucket.hour} className="flex-1 truncate">
                    {bucket.hour % 2 === 0 ? bucket.label.replace(" ", "") : ""}
                  </span>
                ))}
              </div>
            </div>
          </section>

          {/* Daily Sales Chart + Payment & Order Status Breakdown */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs sm:p-6">
              <div className="mb-4 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#001B56]" />
                <h2 className="text-base font-bold text-[#17243D]">
                  Daily Sales Trend
                </h2>
              </div>
              {dailySales.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#667085]">
                  No bills recorded in selected range.
                </p>
              ) : (
                <div className="space-y-3">
                  {dailySales.map((d) => {
                    const widthPct = Math.max(
                      6,
                      Math.round((Number(d.totalSales) / maxDailySales) * 100),
                    );
                    return (
                      <div key={d.date} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#17243D]">
                            {d.date}{" "}
                            <span className="text-[#667085]">
                              ({d.billsCount}{" "}
                              {d.billsCount === 1 ? "bill" : "bills"})
                            </span>
                          </span>
                          <span className="font-bold tabular-nums text-[#001B56]">
                            ₹{d.totalSales}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EAF0FA]">
                          <div
                            style={{ width: `${widthPct}%` }}
                            className="h-full rounded-full bg-[#001B56]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="space-y-6 rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs sm:p-6">
              <div>
                <h2 className="mb-3 text-base font-bold text-[#17243D]">
                  Payment Method Breakdown
                </h2>
                {report.paymentMethodBreakdown.length === 0 ? (
                  <p className="text-sm text-[#667085]">
                    No payments recorded in selected range.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {report.paymentMethodBreakdown.map((m) => {
                      const pct =
                        totalPaymentsAmount > 0
                          ? Math.round(
                              (Number(m.total) / totalPaymentsAmount) * 100,
                            )
                          : 0;
                      return (
                        <div key={m.method} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#17243D]">
                              {m.method}{" "}
                              <span className="font-normal text-[#667085]">
                                ({m.count} txns · {pct}%)
                              </span>
                            </span>
                            <span className="font-bold tabular-nums text-[#001B56]">
                              ₹{m.total}
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EAF0FA]">
                            <div
                              style={{ width: `${Math.max(4, pct)}%` }}
                              className="h-full rounded-full bg-[#FF7E18]"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {(report.orderStatusBreakdown?.length ?? 0) > 0 && (
                <div className="border-t border-[#E5EAF2] pt-4">
                  <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#667085]">
                    Order Status Summary
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {report.orderStatusBreakdown!.map((s) => (
                      <span
                        key={s.status}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E5EAF2] bg-[#F4F6FA] px-3 py-1 text-xs font-semibold text-[#17243D]"
                      >
                        <span>{s.status}</span>
                        <span className="rounded-full bg-[#001B56] px-1.5 py-0.5 text-[10px] text-white">
                          {s.count}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-t border-[#E5EAF2] pt-4 text-xs text-[#667085]">
                Discounts Applied:{" "}
                <span className="font-semibold text-[#17243D]">
                  ₹{report.totals.discounts}
                </span>
              </div>
            </section>
          </div>
        </div>
      )}
    </ProtectedPortalShell>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  subtext,
  accent = false,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  subtext: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
          {label}
        </p>
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-xl ${
            accent
              ? "bg-[#FFF1E5] text-[#9A4100]"
              : "bg-[#EAF0FA] text-[#001B56]"
          }`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-2.5 text-2xl font-bold tabular-nums text-[#17243D]">
        {value}
      </p>
      <p className="mt-1 text-xs text-[#667085]">{subtext}</p>
    </div>
  );
}
