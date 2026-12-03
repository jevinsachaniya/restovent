import { PortalLoginForm } from "@/components/auth/PortalLoginForm";

export default function KitchenLoginPage() {
  return (
    <PortalLoginForm
      portal="kitchen"
      title="Kitchen Display Sign In"
      subtitle="View accepted orders and manage kitchen preparation."
      requiredRole="KITCHEN_STAFF"
      redirectTo="/kitchen"
    />
  );
}
