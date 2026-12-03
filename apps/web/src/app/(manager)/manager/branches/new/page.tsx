"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

const branchSchema = z.object({
  name: z.string().min(2, "Branch name is required"),
  code: z.string().min(2, "Branch code is required"),
  address: z.string().optional(),
  phone: z.string().optional(),
});

type BranchValues = z.infer<typeof branchSchema>;

export default function NewBranchPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<BranchValues>({
    resolver: zodResolver(branchSchema),
  });

  async function onSubmit(values: BranchValues) {
    setServerError(null);
    try {
      await apiFetch("/manager/branches", {
        method: "POST",
        body: JSON.stringify(values),
      });
      router.push("/manager/branches");
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : "Failed to create branch",
      );
    }
  }

  return (
    <ProtectedPortalShell
      title="Create Branch"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="w-full rounded-lg border bg-white p-4 sm:p-6">
        {serverError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700">
              Branch Name
            </label>
            <input
              {...register("name")}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              placeholder="e.g. Waghawadi Road Outlet"
            />
            {errors.name && (
              <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700">
              Branch Code
            </label>
            <input
              {...register("code")}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm uppercase"
              placeholder="e.g. WAGHA-01"
            />
            {errors.code && (
              <p className="mt-1 text-xs text-red-600">{errors.code.message}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700">
              Address
            </label>
            <input
              {...register("address")}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700">
              Contact Number
            </label>
            <input
              {...register("phone")}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              {isSubmitting ? "Creating..." : "Create Branch"}
            </button>
            <Link
              href="/manager/branches"
              className="rounded-lg border px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </ProtectedPortalShell>
  );
}
