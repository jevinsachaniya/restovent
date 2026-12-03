import {
  Building,
  CreditCard,
  Layers,
  ReceiptIndianRupee,
} from "lucide-react";
import Link from "next/link";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { SUPER_ADMIN_NAV } from "@/lib/portal-nav";

const adminCards = [
  {
    title: "Restaurants",
    description:
      "Onboard tenants, create manager credentials, and manage status.",
    href: "/super-admin/restaurants",
    icon: Building,
  },
  {
    title: "Subscriptions",
    description:
      "Monitor trials, renewals, suspensions, and run expiry reminders.",
    href: "/super-admin/subscriptions",
    icon: CreditCard,
  },
  {
    title: "SaaS Plans",
    description:
      "Configure Growth Plan pricing, currency, and trial durations.",
    href: "/super-admin/plans",
    icon: Layers,
  },
  {
    title: "Subscription Payments",
    description:
      "Verify pending payments and inspect SaaS billing history.",
    href: "/super-admin/payments",
    icon: ReceiptIndianRupee,
  },
];

export default function SuperAdminPage() {
  return (
    <ProtectedPortalShell
      title="Super Admin Portal"
      subtitle="RESTOVENT Platform Governance"
      requiredRole="SUPER_ADMIN"
      loginPath="/super-admin/login"
      navLinks={SUPER_ADMIN_NAV}
    >
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="inline-block rounded-full border border-[#FF7E18]/40 bg-[#FFF1E5] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#9A4100]">
                Enterprise Governance
              </span>
              <h2 className="mt-2 text-lg font-bold text-[#17243D]">
                Platform Administration
              </h2>
              <p className="mt-1 text-sm text-[#667085]">
                Manage registered restaurants, activation, suspension, SaaS
                subscriptions, and verified payments.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/super-admin/restaurants"
                className="rounded-xl bg-[#001B56] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B2D70]"
              >
                Manage Restaurants
              </Link>
              <Link
                href="/super-admin/restaurants/new"
                className="rounded-xl border border-[#E5EAF2] bg-white px-4 py-2.5 text-sm font-semibold text-[#17243D] transition hover:bg-[#EAF0FA]"
              >
                + Add Restaurant
              </Link>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {adminCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="group rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs transition hover:border-[#001B56] hover:shadow-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#001B56] text-[#FF7E18]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-[#17243D]">
                  {card.title}
                </h3>
                <p className="mt-1 text-sm text-[#667085]">
                  {card.description}
                </p>
              </Link>
            );
          })}
        </section>
      </div>
    </ProtectedPortalShell>
  );
}
