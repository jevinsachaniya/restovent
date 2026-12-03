import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { SUPER_ADMIN_NAV } from "@/lib/portal-nav";
import Link from "next/link";

export default function SuperAdminPage() {
  return (
    <ProtectedPortalShell
      title="Super Admin Portal"
      subtitle="RESTOVENT Platform Governance"
      requiredRole="SUPER_ADMIN"
      loginPath="/super-admin/login"
      navLinks={SUPER_ADMIN_NAV}
    >
      <section className="rounded-lg border bg-white p-6">
        <h2 className="text-lg font-semibold text-neutral-900">
          Platform Administration
        </h2>
        <p className="mt-1 text-sm text-neutral-600">
          Manage registered restaurants, activation, suspension, and tenant oversight.
        </p>
        <div className="mt-4 flex gap-3">
          <Link
            href="/super-admin/restaurants"
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Manage Restaurants
          </Link>
          <Link
            href="/super-admin/restaurants/new"
            className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            Add Restaurant
          </Link>
        </div>
      </section>
    </ProtectedPortalShell>
  );
}
