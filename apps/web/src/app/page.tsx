import {
  ChefHat,
  LayoutDashboard,
  ShieldCheck,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { RestoventLogo } from "@/components/brand/RestoventLogo";

const portals = [
  {
    badge: "DINE-IN",
    title: "Customer Portal",
    description:
      "Scan-and-order digital menu, item customization, live order tracking, and self-serve table billing.",
    href: "/customer/demo-restaurant",
    cta: "Open Demo Menu",
    icon: UtensilsCrossed,
    isEnterprise: false,
  },
  {
    badge: "OPERATIONS",
    title: "Manager Dashboard",
    description:
      "Configure menus, branches, staff, tables & QR codes, table billing, reports, and SaaS subscription.",
    href: "/manager",
    cta: "Open Manager Portal",
    icon: LayoutDashboard,
    isEnterprise: false,
  },
  {
    badge: "LIVE QUEUE",
    title: "Kitchen Dashboard",
    description:
      "Real-time accepted order queue, preparation timers, ETA updates, and ready-to-serve handoff.",
    href: "/kitchen",
    cta: "Open Kitchen Display",
    icon: ChefHat,
    isEnterprise: false,
  },
  {
    badge: "GOVERNANCE",
    title: "Super Admin Portal",
    description:
      "Manage restaurant tenants, subscription plans, offline/online payment verification, and audit trails.",
    href: "/super-admin",
    cta: "Open Super Admin",
    icon: ShieldCheck,
    isEnterprise: true,
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen w-full bg-[#F4F6FA] text-[#17243D]">
      <header className="border-b border-[#E5EAF2] bg-white">
        <div className="flex w-full items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-10">
          <div className="flex items-center gap-3">
            <RestoventLogo href="/" size="md" />
            <span className="hidden text-xs font-medium text-[#667085] sm:inline">
              Powering Smarter Restaurants
            </span>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-[#E5EAF2] bg-[#EAF0FA] px-3 py-1 text-xs font-semibold text-[#001B56]">
            <span className="h-2 w-2 rounded-full bg-[#FF7E18]" />
            Hospitality SaaS
          </span>
        </div>
      </header>

      <div className="w-full px-4 py-10 sm:px-6 lg:px-10 lg:py-14">
        <section className="mb-10 max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#FF7E18]/30 bg-[#FFF1E5] px-3 py-1 text-xs font-semibold text-[#9A4100]">
            Restaurant Management SaaS
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-[#17243D] sm:text-5xl">
            Powering Smarter Restaurants
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#667085] sm:text-base">
            Select a portal below to manage restaurant operations, track live
            kitchen preparation, verify SaaS subscriptions, or preview the
            dine-in customer experience.
          </p>
        </section>

        <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {portals.map((portal) => {
            const Icon = portal.icon;
            return (
              <Link
                key={portal.href}
                href={portal.href}
                className="group flex flex-col justify-between rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs transition duration-150 hover:border-[#001B56] hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-wider ${
                        portal.isEnterprise
                          ? "border border-[#FF7E18]/40 bg-[#FFF1E5] text-[#9A4100]"
                          : "bg-[#EAF0FA] text-[#001B56]"
                      }`}
                    >
                      {portal.badge}
                    </span>
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                        portal.isEnterprise
                          ? "bg-[#001B56] text-[#FF7E18]"
                          : "bg-[#EAF0FA] text-[#001B56]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <h2 className="mt-4 text-lg font-semibold text-[#17243D]">
                    {portal.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#667085]">
                    {portal.description}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-[#E5EAF2] pt-4 text-xs font-semibold text-[#001B56]">
                  <span>{portal.cta}</span>
                  <span className="text-[#FF7E18] transition-transform group-hover:translate-x-1">
                    →
                  </span>
                </div>
              </Link>
            );
          })}
        </section>
      </div>
    </main>
  );
}
