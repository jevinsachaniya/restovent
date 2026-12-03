"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { SUPER_ADMIN_NAV } from "@/lib/portal-nav";

interface PlanRow {
  id: string;
  code: string;
  name: string;
  priceInr: string;
  currency: string;
  billingDays: number;
  trialDays: number;
  isActive: boolean;
}

export default function SuperAdminPlansPage() {
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<PlanRow[]>("/super-admin/plans");
      setPlans(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load plans");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function updatePrice(plan: PlanRow) {
    const nextPriceStr = window.prompt(
      `Enter new future price for "${plan.name}" (${plan.currency}):`,
      plan.priceInr,
    );
    if (nextPriceStr === null) return;
    const priceInr = Number(nextPriceStr);
    if (Number.isNaN(priceInr) || priceInr < 0) return;

    try {
      await apiFetch(`/super-admin/plans/${plan.id}`, {
        method: "PATCH",
        body: JSON.stringify({ priceInr }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update plan");
    }
  }

  return (
    <ProtectedPortalShell
      title="Subscription Plans"
      subtitle="RESTOVENT Super Admin"
      requiredRole="SUPER_ADMIN"
      loginPath="/super-admin/login"
      navLinks={SUPER_ADMIN_NAV}
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading plans...
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((p) => (
            <div key={p.id} className="rounded-lg border bg-white p-6">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-xs text-neutral-500">{p.code}</p>
                  <h2 className="mt-1 text-lg font-bold">{p.name}</h2>
                </div>
                <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium">
                  {p.isActive ? "Active" : "Inactive"}
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold">
                ₹{p.priceInr}{" "}
                <span className="text-xs font-normal text-neutral-500">
                  {p.currency} / {p.billingDays} days
                </span>
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Free Trial: {p.trialDays} days
              </p>
              <button
                type="button"
                onClick={() => updatePrice(p)}
                className="mt-4 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
              >
                Edit Future Price
              </button>
            </div>
          ))}
        </div>
      )}
    </ProtectedPortalShell>
  );
}
