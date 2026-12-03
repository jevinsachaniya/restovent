"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

const profileSchema = z.object({
  name: z.string().min(2, "Restaurant name is required"),
  email: z.string().email("Valid email required"),
  phone: z.string().min(7, "Valid phone required"),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  isOpen: z.boolean(),
});

type ProfileValues = z.infer<typeof profileSchema>;

interface RestaurantProfile extends ProfileValues {
  id: string;
  slug: string;
  status: string;
}

export default function ManagerRestaurantProfilePage() {
  const [profile, setProfile] = useState<RestaurantProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<RestaurantProfile>("/manager/restaurant");
      setProfile(data);
      reset({
        name: data.name,
        email: data.email,
        phone: data.phone,
        address: data.address ?? "",
        city: data.city ?? "",
        state: data.state ?? "",
        isOpen: data.isOpen,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load profile");
    } finally {
      setLoading(false);
    }
  }, [reset]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSubmit(values: ProfileValues) {
    setSavedMsg(null);
    setError(null);
    try {
      const updated = await apiFetch<RestaurantProfile>("/manager/restaurant", {
        method: "PATCH",
        body: JSON.stringify(values),
      });
      setProfile(updated);
      setSavedMsg("Restaurant profile updated.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update");
    }
  }

  return (
    <ProtectedPortalShell
      title="Restaurant Profile"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      {loading ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading restaurant profile...
        </div>
      ) : (
        <div className="w-full rounded-lg border bg-white p-4 sm:p-6">
          {profile && (
            <div className="mb-4 flex items-center justify-between border-b pb-3 text-xs text-neutral-500">
              <span>Slug: {profile.slug}</span>
              <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 font-medium text-neutral-800">
                Status: {profile.status}
              </span>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}
          {savedMsg && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {savedMsg}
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
              />
              {errors.name && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.name.message}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-neutral-700">
                  Contact Email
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
                  Contact Phone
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
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-700">
                  State
                </label>
                <input
                  {...register("state")}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" {...register("isOpen")} />
              Restaurant is currently open for orders
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              {isSubmitting ? "Saving..." : "Save Profile"}
            </button>
          </form>
        </div>
      )}
    </ProtectedPortalShell>
  );
}
