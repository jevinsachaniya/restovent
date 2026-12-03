"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { SUPER_ADMIN_NAV } from "@/lib/portal-nav";

const editSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(7),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
});

type EditValues = z.infer<typeof editSchema>;

interface RestaurantDetail {
  id: string;
  name: string;
  slug: string;
  email: string;
  phone: string;
  address: string | null;
  city: string | null;
  state: string | null;
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  createdAt: string;
  branches: {
    id: string;
    name: string;
    code: string;
    isActive: boolean;
    isPrimary: boolean;
  }[];
  restaurantUsers: {
    id: string;
    isActive: boolean;
    branch: { name: string; code: string } | null;
    user: {
      id: string;
      email: string;
      fullName: string;
      userRoles: { role: { name: string } }[];
    };
  }[];
}

function RestaurantDetailContent() {
  const params = useParams<{ id: string }>();
  const [restaurant, setRestaurant] = useState<RestaurantDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create Manager form state
  const [mgrName, setMgrName] = useState("");
  const [mgrEmail, setMgrEmail] = useState("");
  const [mgrPhone, setMgrPhone] = useState("");
  const [mgrPassword, setMgrPassword] = useState("");
  const [mgrBusy, setMgrBusy] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<EditValues>({
    resolver: zodResolver(editSchema),
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<RestaurantDetail>(
        `/super-admin/restaurants/${params.id}`,
      );
      setRestaurant(data);
      reset({
        name: data.name,
        email: data.email,
        phone: data.phone,
        address: data.address ?? "",
        city: data.city ?? "",
        state: data.state ?? "",
      });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load restaurant",
      );
    } finally {
      setLoading(false);
    }
  }, [params.id, reset]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSubmit(values: EditValues) {
    setMessage(null);
    setError(null);
    try {
      await apiFetch(`/super-admin/restaurants/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify(values),
      });
      setMessage("Restaurant details updated.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Update failed");
    }
  }

  async function handleCreateManager(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setMgrBusy(true);
    try {
      const created = await apiFetch<{ email: string }>(
        `/super-admin/restaurants/${params.id}/managers`,
        {
          method: "POST",
          body: JSON.stringify({
            fullName: mgrName,
            email: mgrEmail,
            phone: mgrPhone.trim() || undefined,
            password: mgrPassword,
          }),
        },
      );
      setMgrName("");
      setMgrEmail("");
      setMgrPhone("");
      setMgrPassword("");
      setMessage(
        `Manager account created for ${created.email}. They can now sign in at /manager/login.`,
      );
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to create manager account",
      );
    } finally {
      setMgrBusy(false);
    }
  }

  return (
    <ProtectedPortalShell
      title={restaurant ? restaurant.name : "Restaurant Details"}
      subtitle="RESTOVENT Super Admin"
      requiredRole="SUPER_ADMIN"
      loginPath="/super-admin/login"
      navLinks={SUPER_ADMIN_NAV}
    >
      <div className="mb-4">
        <Link
          href="/super-admin/restaurants"
          className="text-sm text-neutral-600 hover:underline"
        >
          ← Back to Restaurants
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
          {message}
        </div>
      )}

      {loading || !restaurant ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
          Loading restaurant details...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-lg border bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Edit Information</h2>
              <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium">
                {restaurant.status}
              </span>
            </div>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600">
                  Name
                </label>
                <input
                  {...register("name")}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-neutral-600">
                    Email
                  </label>
                  <input
                    {...register("email")}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600">
                    Phone
                  </label>
                  <input
                    {...register("phone")}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600">
                  Address
                </label>
                <input
                  {...register("address")}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-neutral-600">
                    City
                  </label>
                  <input
                    {...register("city")}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600">
                    State
                  </label>
                  <input
                    {...register("state")}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
              >
                {isSubmitting ? "Saving..." : "Save Changes"}
              </button>
            </form>
          </section>

          <section className="space-y-6">
            <div className="rounded-lg border bg-white p-6">
              <h2 className="mb-3 text-lg font-semibold">
                Branches ({restaurant.branches.length})
              </h2>
              {restaurant.branches.length === 0 ? (
                <p className="text-sm text-neutral-500">No branches yet.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {restaurant.branches.map((b) => (
                    <li
                      key={b.id}
                      className="flex items-center justify-between py-2"
                    >
                      <span>
                        {b.name}{" "}
                        <span className="text-xs text-neutral-500">
                          ({b.code})
                        </span>
                      </span>
                      <span className="text-xs text-neutral-600">
                        {b.isActive ? "Active" : "Inactive"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border bg-white p-6">
              <h2 className="mb-3 text-lg font-semibold">
                Assigned Users ({restaurant.restaurantUsers.length})
              </h2>
              {restaurant.restaurantUsers.length === 0 ? (
                <p className="text-sm text-neutral-500">No assigned users.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {restaurant.restaurantUsers.map((ru) => (
                    <li
                      key={ru.id}
                      className="flex items-center justify-between py-2"
                    >
                      <div>
                        <p className="font-medium">{ru.user.fullName}</p>
                        <p className="text-xs text-neutral-500">
                          {ru.user.email}
                        </p>
                      </div>
                      <span className="text-xs text-neutral-600">
                        {ru.user.userRoles
                          .map((ur) => ur.role.name)
                          .join(", ") || "STAFF"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border bg-white p-6">
              <h2 className="mb-1 text-lg font-semibold">
                Create Manager Credentials
              </h2>
              <p className="mb-4 text-xs text-neutral-500">
                Creates a RESTAURANT_MANAGER account for this restaurant to sign
                in at /manager/login.
              </p>
              <form onSubmit={handleCreateManager} className="space-y-3">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={mgrName}
                  onChange={(e) => setMgrName(e.target.value)}
                  placeholder="Manager Full Name"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="email"
                    required
                    value={mgrEmail}
                    onChange={(e) => setMgrEmail(e.target.value)}
                    placeholder="manager@restaurant.com"
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={mgrPhone}
                    onChange={(e) => setMgrPhone(e.target.value)}
                    placeholder="Phone (optional)"
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={mgrPassword}
                  onChange={(e) => setMgrPassword(e.target.value)}
                  placeholder="Initial Password (min 8 characters)"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={mgrBusy}
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
                >
                  {mgrBusy ? "Creating..." : "Create Manager Account"}
                </button>
              </form>
            </div>
          </section>
        </div>
      )}
    </ProtectedPortalShell>
  );
}

export default function RestaurantDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-neutral-500">
          Loading restaurant details...
        </div>
      }
    >
      <RestaurantDetailContent />
    </Suspense>
  );
}
