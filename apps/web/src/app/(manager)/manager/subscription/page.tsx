"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface ManagerSubscriptionResponse {
  subscription: {
    id: string;
    planNameSnapshot: string;
    priceSnapshot: string;
    currencySnapshot: string;
    status: string;
    startDate: string;
    trialStartedAt: string | null;
    trialEndsAt: string | null;
    currentPeriodEnd: string;
    nextRenewalDate: string | null;
    plan: {
      name: string;
      priceInr: string;
      currency: string;
      billingDays: number;
    };
    payments: {
      id: string;
      amountInr: string;
      currency: string;
      paymentMethod: string;
      status: string;
      paymentReference: string | null;
      createdAt: string;
    }[];
  } | null;
  notifications: {
    id: string;
    title: string;
    body: string;
    createdAt: string;
  }[];
}

export default function ManagerSubscriptionPage() {
  const [data, setData] = useState<ManagerSubscriptionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [method, setMethod] = useState("UPI");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ManagerSubscriptionResponse>(
        "/manager/subscription",
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load subscription",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function initiateRenewal(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ message: string }>(
        "/manager/subscription/renew",
        {
          method: "POST",
          body: JSON.stringify({
            idempotencyKey: `mgr-renew-${Date.now()}`,
            paymentMethod: method,
            paymentReference: ref.trim() || undefined,
          }),
        },
      );
      setMessage(res.message);
      setRef("");
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to initiate renewal",
      );
    } finally {
      setBusy(false);
    }
  }

  const sub = data?.subscription;

  return (
    <ProtectedPortalShell
      title="Subscription & Plan"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
          {message}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading subscription details...
        </div>
      ) : !sub ? (
        <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-neutral-600">
          No subscription record found for this restaurant. Contact RESTOVENT support.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="space-y-6">
            <div className="rounded-lg border bg-white p-6">
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <h2 className="text-lg font-bold">{sub.planNameSnapshot}</h2>
                  <p className="text-sm text-neutral-600">
                    ₹{sub.priceSnapshot} {sub.currencySnapshot} /{" "}
                    {sub.plan.billingDays} days
                  </p>
                </div>
                <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold">
                  {sub.status}
                </span>
              </div>

              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-neutral-500">Subscription Start</dt>
                  <dd>{new Date(sub.startDate).toLocaleDateString()}</dd>
                </div>
                {sub.trialEndsAt && (
                  <div className="flex justify-between">
                    <dt className="text-neutral-500">Trial Expiry</dt>
                    <dd>{new Date(sub.trialEndsAt).toLocaleDateString()}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-neutral-500">Next Renewal / Expiry</dt>
                  <dd>
                    {new Date(
                      sub.nextRenewalDate ?? sub.currentPeriodEnd,
                    ).toLocaleDateString()}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-lg border bg-white p-6">
              <h2 className="mb-2 text-base font-semibold">Initiate Renewal</h2>
              <p className="mb-4 text-xs text-neutral-500">
                Submit a renewal request for ₹{sub.plan.priceInr}{" "}
                {sub.plan.currency}. Your subscription activates once payment is verified by RESTOVENT.
              </p>
              <form onSubmit={initiateRenewal} className="space-y-3">
                <CustomSelect
                  value={method}
                  onChange={setMethod}
                  options={[
                    { value: "UPI", label: "UPI" },
                    { value: "BANK_TRANSFER", label: "BANK_TRANSFER" },
                    { value: "CARD", label: "CARD" },
                    { value: "NET_BANKING", label: "NET_BANKING" },
                    { value: "CASH", label: "CASH" },
                    { value: "OTHER", label: "OTHER" },
                  ]}
                />
                <input
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                  placeholder="Optional payment reference / UTR"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-neutral-900 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {busy ? "Submitting..." : "Request Renewal"}
                </button>
              </form>
            </div>
          </section>

          <section className="space-y-6">
            <div className="rounded-lg border bg-white p-6">
              <h2 className="mb-3 text-base font-semibold">Payment History</h2>
              {sub.payments.length === 0 ? (
                <p className="text-sm text-neutral-500">
                  No subscription payments recorded yet.
                </p>
              ) : (
                <ul className="divide-y text-sm">
                  {sub.payments.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between py-2"
                    >
                      <div>
                        <p className="font-medium">
                          ₹{p.amountInr} {p.currency} · {p.paymentMethod}
                        </p>
                        <p className="text-xs text-neutral-500">
                          {new Date(p.createdAt).toLocaleDateString()}
                          {p.paymentReference ? ` · ${p.paymentReference}` : ""}
                        </p>
                      </div>
                      <span className="text-xs font-semibold">{p.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {data.notifications.length > 0 && (
              <div className="rounded-lg border bg-white p-6">
                <h2 className="mb-3 text-base font-semibold">Reminders</h2>
                <ul className="space-y-2 text-xs">
                  {data.notifications.map((n) => (
                    <li key={n.id} className="rounded border p-2.5">
                      <p className="font-semibold text-neutral-900">
                        {n.title}
                      </p>
                      <p className="mt-0.5 text-neutral-600">{n.body}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}
    </ProtectedPortalShell>
  );
}
