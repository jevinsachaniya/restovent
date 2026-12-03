"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { SUPER_ADMIN_NAV } from "@/lib/portal-nav";

interface SubDetail {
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
  restaurant: { id: string; name: string; email: string; slug: string };
  payments: {
    id: string;
    amountInr: string;
    paymentMethod: string;
    status: string;
    paymentReference: string | null;
    verificationNote: string | null;
    createdAt: string;
  }[];
  auditLogs: {
    id: string;
    action: string;
    reason: string | null;
    createdAt: string;
  }[];
}

function SubscriptionDetailContent() {
  const params = useParams<{ id: string }>();
  const [sub, setSub] = useState<SubDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("799");
  const [method, setMethod] = useState("UPI");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<SubDetail>(
        `/super-admin/subscriptions/${params.id}`,
      );
      setSub(data);
      setAmount(data.priceSnapshot);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load subscription",
      );
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction(action: "suspend" | "reactivate" | "cancel") {
    const reason = window.prompt(`Mandatory reason to ${action} (min 5 chars):`);
    if (!reason || reason.trim().length < 5) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/super-admin/subscriptions/${params.id}/${action}`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  async function extendDays(days: number) {
    if (!sub) return;
    const reason = window.prompt(
      `Mandatory reason to extend by ${days} days (min 5 chars):`,
    );
    if (!reason || reason.trim().length < 5) return;
    const nextEnd = new Date(
      Math.max(Date.now(), new Date(sub.currentPeriodEnd).getTime()) +
        days * 24 * 60 * 60 * 1000,
    ).toISOString();
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/super-admin/subscriptions/${params.id}/adjust`, {
        method: "PATCH",
        body: JSON.stringify({
          reason: reason.trim(),
          currentPeriodEnd: nextEnd,
          ...(sub.status === "TRIAL" ? { trialEndsAt: nextEnd } : {}),
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Adjustment failed");
    } finally {
      setBusy(false);
    }
  }

  async function recordManualPayment(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch(
        `/super-admin/subscriptions/${params.id}/payments/manual`,
        {
          method: "POST",
          body: JSON.stringify({
            idempotencyKey: `sa-pay-${params.id}-${Date.now()}`,
            amountInr: Number(amount),
            paymentMethod: method,
            paymentReference: ref.trim() || undefined,
            verificationNote: note.trim(),
          }),
        },
      );
      setRef("");
      setNote("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Payment failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProtectedPortalShell
      title={sub ? sub.restaurant.name : "Subscription Details"}
      subtitle="RESTOVENT Super Admin"
      requiredRole="SUPER_ADMIN"
      loginPath="/super-admin/login"
      navLinks={SUPER_ADMIN_NAV}
    >
      <div className="mb-4">
        <Link
          href="/super-admin/subscriptions"
          className="text-sm text-neutral-600 hover:underline"
        >
          ← Back to Subscriptions
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading || !sub ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading subscription...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="space-y-6">
            <div className="rounded-lg border bg-white p-6">
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <h2 className="text-lg font-semibold">
                    {sub.planNameSnapshot}
                  </h2>
                  <p className="text-xs text-neutral-500">
                    ₹{sub.priceSnapshot} {sub.currencySnapshot} / month
                  </p>
                </div>
                <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold">
                  {sub.status}
                </span>
              </div>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-neutral-500">Start Date</dt>
                  <dd>{new Date(sub.startDate).toLocaleDateString()}</dd>
                </div>
                {sub.trialEndsAt && (
                  <div className="flex justify-between">
                    <dt className="text-neutral-500">Trial Ends</dt>
                    <dd>{new Date(sub.trialEndsAt).toLocaleDateString()}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-neutral-500">Current Period End</dt>
                  <dd>{new Date(sub.currentPeriodEnd).toLocaleDateString()}</dd>
                </div>
              </dl>

              <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => extendDays(7)}
                  className="rounded border px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
                >
                  + Extend 7 Days
                </button>
                {sub.status !== "SUSPENDED" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction("suspend")}
                    className="rounded border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Suspend
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction("reactivate")}
                    className="rounded border border-emerald-300 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                  >
                    Reactivate
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction("cancel")}
                  className="rounded border px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
                >
                  Cancel
                </button>
              </div>
            </div>

            <div className="rounded-lg border bg-white p-6">
              <h2 className="mb-3 text-base font-semibold">
                Record Verified Manual Payment
              </h2>
              <form onSubmit={recordManualPayment} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="number"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    placeholder="Amount (₹)"
                    className="rounded-lg border px-3 py-2 text-sm"
                  />
                  <CustomSelect
                    value={method}
                    onChange={setMethod}
                    options={[
                      { value: "UPI", label: "UPI" },
                      { value: "BANK_TRANSFER", label: "BANK_TRANSFER" },
                      { value: "CASH", label: "CASH" },
                      { value: "CARD", label: "CARD" },
                      { value: "NET_BANKING", label: "NET_BANKING" },
                      { value: "OTHER", label: "OTHER" },
                    ]}
                  />
                </div>
                <input
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                  placeholder="Transaction Reference (optional)"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Verification Note (mandatory, min 5 chars)"
                  required
                  minLength={5}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-neutral-900 py-2 text-sm font-semibold text-white"
                >
                  Verify Payment &amp; Activate 30 Days
                </button>
              </form>
            </div>
          </section>

          <section className="space-y-6">
            <div className="rounded-lg border bg-white p-6">
              <h2 className="mb-3 text-base font-semibold">
                Payment History ({sub.payments.length})
              </h2>
              {sub.payments.length === 0 ? (
                <p className="text-sm text-neutral-500">No payments yet.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {sub.payments.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between py-2"
                    >
                      <div>
                        <p className="font-medium">
                          ₹{p.amountInr} · {p.paymentMethod}
                        </p>
                        <p className="text-xs text-neutral-500">
                          {p.paymentReference || p.verificationNote || "—"}
                        </p>
                      </div>
                      <span className="text-xs font-semibold">{p.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border bg-white p-6">
              <h2 className="mb-3 text-base font-semibold">Audit Trail</h2>
              {sub.auditLogs.length === 0 ? (
                <p className="text-sm text-neutral-500">No audit entries.</p>
              ) : (
                <ul className="space-y-2 text-xs text-neutral-600">
                  {sub.auditLogs.map((a) => (
                    <li key={a.id} className="border-b pb-1.5">
                      <span className="font-semibold text-neutral-900">
                        {a.action}
                      </span>
                      {a.reason ? ` — ${a.reason}` : ""} ·{" "}
                      {new Date(a.createdAt).toLocaleString()}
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

export default function SuperAdminSubscriptionDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-neutral-500">
          Loading subscription...
        </div>
      }
    >
      <SubscriptionDetailContent />
    </Suspense>
  );
}
