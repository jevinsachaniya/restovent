import { PortalLoginForm } from "@/components/auth/PortalLoginForm";

export default function ManagerLoginPage() {
  return (
    <PortalLoginForm
      portal="manager"
      title="Manager Sign In"
      subtitle="Access your restaurant menus, tables, orders, and billing."
      requiredRole="RESTAURANT_MANAGER"
      redirectTo="/manager"
    />
  );
}
