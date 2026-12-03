import { PortalLoginForm } from "@/components/auth/PortalLoginForm";

export default function SuperAdminLoginPage() {
  return (
    <PortalLoginForm
      portal="super-admin"
      title="Super Admin Sign In"
      subtitle="RESTOVENT platform governance and tenant administration."
      requiredRole="SUPER_ADMIN"
      redirectTo="/super-admin"
    />
  );
}
