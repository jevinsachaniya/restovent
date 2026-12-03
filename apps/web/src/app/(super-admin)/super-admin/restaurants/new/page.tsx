"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { SUPER_ADMIN_NAV } from "@/lib/portal-nav";

const createSchema = z.object({
  name: z.string().min(2, "Restaurant name is required"),
  email: z.string().email("Valid email required"),
  phone: z.string().min(7, "Valid phone required"),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
});

type CreateValues = z.infer<typeof createSchema>;

export default function NewRestaurantPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateValues>({
    resolver: zodResolver(createSchema),
  });

  async function onSubmit(values: CreateValues) {
    setServerError(null);
    try {
      const created = await apiFetch<{ id: string }>("/super-admin/restaurants", {
        method: "POST",
        body: JSON.stringify(values),
      });
      router.push(`/super-admin/restaurants/${created.id}`);
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : "Failed to create restaurant",
      );
    }
  }

  return (
    <ProtectedPortalShell
      title="Create Restaurant"
      subtitle="RESTOVENT Super Admin"
      requiredRole="SUPER_ADMIN"
      loginPath="/super-admin/login"
      navLinks={SUPER_ADMIN_NAV}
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
              Restaurant Name
            </label>
            <input
              {...register("name")}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              placeholder="e.g. Kathiyawadi Kitchen"
            />
            {errors.name && (
              <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-neutral-700">
                Email
              </label>
              <input
                type="email"
                {...register("email")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.email.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700">
                Phone
              </label>
              <input
                {...register("phone")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
              {errors.phone && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.phone.message}
                </p>
              )}
            </div>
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-neutral-700">
                City
              </label>
              <input
                {...register("city")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                placeholder="Bhavnagar"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700">
                State
              </label>
              <input
                {...register("state")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                placeholder="Gujarat"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              {isSubmitting ? "Creating..." : "Create Restaurant"}
            </button>
            <Link
              href="/super-admin/restaurants"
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
