"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

const createTableSchema = z.object({
  branchId: z.string().min(1, "Select a branch"),
  tableNumber: z.string().min(1, "Table number is required"),
  name: z.string().optional(),
  capacity: z.coerce.number().int().min(1).default(4),
});

type CreateTableValues = z.input<typeof createTableSchema>;

interface BranchOption {
  id: string;
  name: string;
  code: string;
}

interface TableRow {
  id: string;
  tableNumber: string;
  name: string | null;
  capacity: number;
  isActive: boolean;
  branch: BranchOption;
  qrTokens: { id: string }[];
  sessions: {
    id: string;
    startedAt: string;
    _count: { orders: number };
  }[];
}

interface QrResult {
  tableId?: string;
  tableNumber?: string;
  qrScanUrl: string;
  qrCodeDataUrl: string;
}

export default function ManagerTablesPage() {
  const [tables, setTables] = useState<TableRow[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [qrPreview, setQrPreview] = useState<QrResult | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateTableValues>({
    resolver: zodResolver(createTableSchema),
    defaultValues: { capacity: 4 },
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tableList, branchList] = await Promise.all([
        apiFetch<TableRow[]>("/manager/tables"),
        apiFetch<BranchOption[]>("/manager/branches"),
      ]);
      setTables(tableList);
      setBranches(branchList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load tables");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(raw: CreateTableValues) {
    setError(null);
    const parsed = createTableSchema.parse(raw);
    try {
      const res = await apiFetch<{
        table: { id: string };
        qrScanUrl: string;
        qrCodeDataUrl: string;
      }>("/manager/tables", {
        method: "POST",
        body: JSON.stringify(parsed),
      });
      setQrPreview({
        tableId: res.table.id,
        qrScanUrl: res.qrScanUrl,
        qrCodeDataUrl: res.qrCodeDataUrl,
      });
      reset({ capacity: 4 });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create table");
    }
  }

  async function handleViewQr(tableId: string) {
    setBusyId(tableId);
    setError(null);
    setCopiedUrl(false);
    try {
      const res = await apiFetch<QrResult>(`/manager/tables/${tableId}/qr`);
      setQrPreview(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load QR");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCopyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback ignored if clipboard denied
    }
  }

  async function handleRegenerateQr(tableId: string) {
    if (
      !window.confirm(
        "Regenerating the QR code will revoke the previous QR token. Continue?",
      )
    ) {
      return;
    }
    setBusyId(tableId);
    setError(null);
    try {
      const res = await apiFetch<QrResult>(
        `/manager/tables/${tableId}/qr/regenerate`,
        { method: "POST", body: JSON.stringify({}) },
      );
      setQrPreview(res);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to regenerate QR");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCloseSession(tableId: string) {
    if (!window.confirm("Close the active table session?")) return;
    setBusyId(tableId);
    setError(null);
    try {
      await apiFetch(`/manager/tables/${tableId}/session/close`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to close session");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleActive(table: TableRow) {
    const action = table.isActive ? "deactivate" : "activate";
    setBusyId(table.id);
    setError(null);
    try {
      await apiFetch(`/manager/tables/${table.id}/${action}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update table");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ProtectedPortalShell
      title="Tables & QR Codes"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="space-y-6">
          <div className="rounded-lg border bg-white p-6">
            <h2 className="text-lg font-semibold">Add Table</h2>
            <form onSubmit={handleSubmit(onCreate)} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Branch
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
                  Table Number
                </label>
                <input
                  {...register("tableNumber")}
                  placeholder="e.g. T-01"
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                />
                {errors.tableNumber && (
                  <p className="mt-1 text-xs text-red-600">
                    {errors.tableNumber.message}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Label (optional)
                  </label>
                  <input
                    {...register("name")}
                    placeholder="Window Table"
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Capacity
                  </label>
                  <input
                    type="number"
                    {...register("capacity")}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
              >
                {isSubmitting ? "Creating..." : "Create Table & Generate QR"}
              </button>
            </form>
          </div>

          {qrPreview && (
            <div className="rounded-lg border bg-white p-6 text-center">
              <h3 className="text-sm font-semibold text-neutral-900">
                Printable Table QR Code
                {qrPreview.tableNumber ? ` · ${qrPreview.tableNumber}` : ""}
              </h3>
              <img
                src={qrPreview.qrCodeDataUrl}
                alt="Table QR Code"
                className="mx-auto my-3 h-48 w-48 rounded border p-2"
              />
              <p className="break-all text-xs text-neutral-500">
                {qrPreview.qrScanUrl}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyUrl(qrPreview.qrScanUrl)}
                  className="rounded border px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
                >
                  {copiedUrl ? "Copied!" : "Copy Link"}
                </button>
                <a
                  href={qrPreview.qrScanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded border px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
                >
                  Open Link
                </a>
                <a
                  href={qrPreview.qrCodeDataUrl}
                  download={`table-${qrPreview.tableNumber ?? "qr"}.png`}
                  className="rounded border px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
                >
                  Download PNG
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded border px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
                >
                  Print
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="min-w-0 lg:col-span-2">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-lg border bg-white p-8 text-center text-sm text-neutral-500">
              Loading tables...
            </div>
          ) : tables.length === 0 ? (
            <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-neutral-600">
              No tables created yet. Add your first table on the left.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="space-y-3 md:hidden">
                {tables.map((t) => {
                  const activeSession = t.sessions[0];
                  const orderCount = activeSession?._count.orders ?? 0;
                  return (
                    <div
                      key={t.id}
                      className="rounded-xl border bg-white p-4 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-neutral-900">
                            {t.tableNumber}
                            {t.name ? (
                              <span className="ml-1.5 text-xs font-normal text-neutral-500">
                                ({t.name})
                              </span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 text-xs text-neutral-500">
                            {t.branch.name} · Seats {t.capacity} ·{" "}
                            {t.qrTokens.length > 0 ? "QR Active" : "QR Revoked"}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            t.isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-neutral-200 text-neutral-700"
                          }`}
                        >
                          {t.isActive ? "Active" : "Inactive"}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                        <div className="text-xs">
                          {activeSession ? (
                            <span className="inline-block whitespace-nowrap rounded-full bg-blue-100 px-2.5 py-0.5 font-medium text-blue-800">
                              Active ({orderCount}{" "}
                              {orderCount === 1 ? "order" : "orders"})
                            </span>
                          ) : (
                            <span className="text-neutral-400">
                              Session: Idle
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() => handleViewQr(t.id)}
                            className="whitespace-nowrap rounded-lg bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-800"
                          >
                            View QR
                          </button>
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() => handleRegenerateQr(t.id)}
                            className="whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium hover:bg-neutral-100"
                          >
                            Regenerate QR
                          </button>
                          {activeSession && (
                            <button
                              type="button"
                              disabled={busyId === t.id}
                              onClick={() => handleCloseSession(t.id)}
                              className="whitespace-nowrap rounded-lg border border-amber-300 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50"
                            >
                              Close Session
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() => handleToggleActive(t)}
                            className="whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium hover:bg-neutral-100"
                          >
                            {t.isActive ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto rounded-lg border bg-white md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-neutral-50 text-xs uppercase text-neutral-500">
                    <tr>
                      <th className="px-4 py-3">Table</th>
                      <th className="px-4 py-3">Branch</th>
                      <th className="px-4 py-3">Session</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {tables.map((t) => {
                      const activeSession = t.sessions[0];
                      const orderCount = activeSession?._count.orders ?? 0;
                      return (
                        <tr key={t.id} className="hover:bg-neutral-50">
                          <td className="px-4 py-3">
                            <p className="font-medium text-neutral-900">
                              {t.tableNumber}{" "}
                              {t.name ? (
                                <span className="text-xs text-neutral-500">
                                  ({t.name})
                                </span>
                              ) : null}
                            </p>
                            <p className="text-xs text-neutral-500">
                              Seats {t.capacity} ·{" "}
                              {t.qrTokens.length > 0
                                ? "QR Active"
                                : "QR Revoked"}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-neutral-600">
                            {t.branch.name}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {activeSession ? (
                              <span className="inline-block whitespace-nowrap rounded-full bg-blue-100 px-2.5 py-0.5 font-medium text-blue-800">
                                Active ({orderCount}{" "}
                                {orderCount === 1 ? "order" : "orders"})
                              </span>
                            ) : (
                              <span className="text-neutral-400">Idle</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                t.isActive
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-neutral-200 text-neutral-700"
                              }`}
                            >
                              {t.isActive ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === t.id}
                                onClick={() => handleViewQr(t.id)}
                                className="whitespace-nowrap rounded bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-800"
                              >
                                View QR
                              </button>
                              <button
                                type="button"
                                disabled={busyId === t.id}
                                onClick={() => handleRegenerateQr(t.id)}
                                className="whitespace-nowrap rounded border px-2.5 py-1 text-xs font-medium hover:bg-neutral-100"
                              >
                                Regenerate QR
                              </button>
                              {activeSession && (
                                <button
                                  type="button"
                                  disabled={busyId === t.id}
                                  onClick={() => handleCloseSession(t.id)}
                                  className="whitespace-nowrap rounded border border-amber-300 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50"
                                >
                                  Close Session
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyId === t.id}
                                onClick={() => handleToggleActive(t)}
                                className="whitespace-nowrap rounded border px-2.5 py-1 text-xs font-medium hover:bg-neutral-100"
                              >
                                {t.isActive ? "Deactivate" : "Activate"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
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
