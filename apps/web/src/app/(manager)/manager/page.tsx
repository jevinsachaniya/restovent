import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { MANAGER_NAV } from "@/lib/portal-nav";
import Link from "next/link";

export default function ManagerDashboardPage() {
  return (
    <ProtectedPortalShell
      title="Restaurant Manager Dashboard"
      subtitle="RESTOVENT"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <section className="grid gap-4 sm:grid-cols-3">
        <Link
          href="/manager/restaurant"
          className="rounded-lg border bg-white p-5 transition hover:border-neutral-400"
        >
          <h2 className="font-semibold text-neutral-900">Restaurant Profile</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Update contact details, address, and opening status.
          </p>
        </Link>
        <Link
          href="/manager/branches"
          className="rounded-lg border bg-white p-5 transition hover:border-neutral-400"
        >
          <h2 className="font-semibold text-neutral-900">Branches</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Create, edit, and activate restaurant branches.
          </p>
        </Link>
        <Link
          href="/manager/staff"
          className="rounded-lg border bg-white p-5 transition hover:border-neutral-400"
        >
          <h2 className="font-semibold text-neutral-900">Kitchen Staff</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Add kitchen staff, assign branches, and manage access.
          </p>
        </Link>
      </section>
    </ProtectedPortalShell>
  );
}
