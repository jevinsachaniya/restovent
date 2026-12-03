"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

const createStaffSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  email: z.string().email("Valid email required"),
  phone: z.string().optional(),
  branchId: z.string().min(1, "Select a branch"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

type CreateStaffValues = z.infer<typeof createStaffSchema>;

interface BranchOption {
  id: string;
  name: string;
  code: string;
}

interface StaffRow {
  userId: string;
  email: string;
  fullName: string;
  phone: string | null;
  isActive: boolean;
  branch: BranchOption | null;
  roles: string[];
}

export default function ManagerStaffPage() {
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateStaffValues>({
    resolver: zodResolver(createStaffSchema),
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [staffList, branchList] = await Promise.all([
        apiFetch<StaffRow[]>("/manager/staff"),
        apiFetch<BranchOption[]>("/manager/branches"),
      ]);
      setStaff(staffList);
      setBranches(branchList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load staff");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(values: CreateStaffValues) {
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch("/manager/staff", {
        method: "POST",
        body: JSON.stringify(values),
      });
      setSuccessMsg(
        "Kitchen Staff account created. Share the login credentials securely (email invitations are not configured yet).",
      );
      reset();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create staff");
    }
  }

  async function toggleActive(member: StaffRow) {
    const action = member.isActive ? "deactivate" : "activate";
    if (
      !window.confirm(
        `Confirm you want to ${action} access for "${member.fullName}"?`,
      )
    ) {
      return;
    }
    setBusyId(member.userId);
    setError(null);
    try {
      await apiFetch(`/manager/staff/${member.userId}/${action}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ProtectedPortalShell
      title="Staff Management"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-lg border bg-white p-6">
          <h2 className="text-lg font-semibold text-neutral-900">
            Add Kitchen Staff
          </h2>
          <p className="mt-1 text-xs text-neutral-500">
            Creates a KITCHEN_STAFF account scoped to your restaurant and selected branch.
          </p>

          {successMsg && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              {successMsg}
            </div>
          )}

          <form onSubmit={handleSubmit(onCreate)} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-neutral-700">
                Full Name
              </label>
              <input
                {...register("fullName")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
              {errors.fullName && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.fullName.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700">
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
              <label className="block text-xs font-medium text-neutral-700">
                Phone (optional)
              </label>
              <input
                {...register("phone")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700">
                Assigned Branch
              </label>
              <CustomSelect
                value={watch("branchId") ?? ""}
                onChange={(val) =>
                  setValue("branchId", val, { shouldValidate: true })
                }
                placeholder="Select branch..."
                options={branches.map((b) => ({
                  value: b.id,
                  label: `${b.name} (${b.code})`,
                }))}
                className="mt-1"
              />
              {errors.branchId && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.branchId.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700">
                Initial Password
              </label>
              <input
                type="password"
                {...register("password")}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
              {errors.password && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.password.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              {isSubmitting ? "Creating..." : "Create Kitchen Staff"}
            </button>
          </form>
        </section>

        <section className="min-w-0 lg:col-span-2">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
              Loading staff...
            </div>
          ) : staff.length === 0 ? (
            <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-neutral-600">
              No staff members found.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="space-y-3 md:hidden">
                {staff.map((m) => (
                  <div
                    key={m.userId}
                    className="rounded-xl border bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-neutral-900">
                          {m.fullName}
                        </p>
                        <p className="truncate text-xs text-neutral-500">
                          {m.email}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          m.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-neutral-200 text-neutral-700"
                        }`}
                      >
                        {m.isActive ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-neutral-600">
                      <div>
                        <span className="font-medium text-neutral-800">
                          {m.roles.join(", ")}
                        </span>
                        <span className="mx-1.5">·</span>
                        <span>
                          {m.branch
                            ? `${m.branch.name} (${m.branch.code})`
                            : "All Branches"}
                        </span>
                      </div>
                      {!m.roles.includes("RESTAURANT_MANAGER") && (
                        <button
                          type="button"
                          disabled={busyId === m.userId}
                          onClick={() => toggleActive(m)}
                          className="shrink-0 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
                        >
                          {m.isActive ? "Deactivate" : "Activate"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto rounded-lg border bg-white md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-neutral-50 text-xs uppercase text-neutral-500">
                    <tr>
                      <th className="px-4 py-3">Staff</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Branch</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {staff.map((m) => (
                      <tr key={m.userId} className="hover:bg-neutral-50">
                        <td className="px-4 py-3">
                          <p className="font-medium text-neutral-900">
                            {m.fullName}
                          </p>
                          <p className="text-xs text-neutral-500">{m.email}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-neutral-700">
                          {m.roles.join(", ")}
                        </td>
                        <td className="px-4 py-3 text-xs text-neutral-600">
                          {m.branch
                            ? `${m.branch.name} (${m.branch.code})`
                            : "All"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              m.isActive
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-neutral-200 text-neutral-700"
                            }`}
                          >
                            {m.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {!m.roles.includes("RESTAURANT_MANAGER") && (
                            <button
                              type="button"
                              disabled={busyId === m.userId}
                              onClick={() => toggleActive(m)}
                              className="whitespace-nowrap rounded border px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
                            >
                              {m.isActive ? "Deactivate" : "Activate"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </ProtectedPortalShell>
  );
}
