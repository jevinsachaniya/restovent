import Link from "next/link";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
import { ThemeToggle } from "@/components/theme/ThemeProvider";

const portals = [
  {
    badge: "DINE-IN",
    title: "Customer Portal",
    description:
      "Scan-and-order digital menu, item customization, live order tracking, and self-serve table billing.",
    href: "/customer/demo-restaurant",
    cta: "Open Demo Menu",
  },
  {
    badge: "OPERATIONS",
    title: "Manager Dashboard",
    description:
      "Configure menus, branches, staff, tables & QR codes, table billing, reports, and SaaS subscription.",
    href: "/manager",
    cta: "Open Manager Portal",
  },
  {
    badge: "LIVE QUEUE",
    title: "Kitchen Dashboard",
    description:
      "Real-time accepted order queue, preparation timers, ETA updates, and ready-to-serve handoff.",
    href: "/kitchen",
    cta: "Open Kitchen Display",
  },
  {
    badge: "GOVERNANCE",
    title: "Super Admin Portal",
    description:
      "Manage restaurant tenants, subscription plans, offline/online payment verification, and audit trails.",
    href: "/super-admin",
    cta: "Open Super Admin",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen w-full bg-neutral-50 text-neutral-900">
      <header className="border-b bg-white/90 backdrop-blur-md">
        <div className="flex w-full items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-10">
          <RestoventLogo href="/" size="md" />
          <ThemeToggle />
        </div>
      </header>

      <div className="w-full px-4 py-10 sm:px-6 lg:px-10 lg:py-14">
        <section className="mb-10 max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1 text-xs font-medium text-neutral-600">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Multi-Tenant QR Ordering, Kitchen, Billing &amp; SaaS Platform
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-5xl">
            Powering Smarter Restaurants
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-neutral-600 sm:text-base">
            Select a portal below to manage restaurant operations, track live
            kitchen preparation, verify SaaS subscriptions, or preview the
            dine-in customer experience.
          </p>
        </section>

        <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {portals.map((portal) => (
            <Link
              key={portal.href}
              href={portal.href}
              className="group flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-neutral-400 hover:shadow-md"
            >
              <div>
                <span className="inline-block rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-neutral-700">
                  {portal.badge}
                </span>
                <h2 className="mt-3 text-lg font-semibold text-neutral-900">
                  {portal.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                  {portal.description}
                </p>
              </div>

              <div className="mt-6 flex items-center justify-between border-t pt-4 text-xs font-semibold text-neutral-900">
                <span>{portal.cta}</span>
                <span className="transition-transform group-hover:translate-x-1">
                  →
                </span>
              </div>
            </Link>
          ))}
        </section>
      </div>
    </main>
  );
}
