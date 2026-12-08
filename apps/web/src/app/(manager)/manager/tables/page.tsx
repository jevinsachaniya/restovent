"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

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
  allocatedSeats?: number;
  availableSeats?: number;
  activeGroupCount?: number;
  isActive: boolean;
  branch: BranchOption;
  qrTokens: { id: string }[];
  sessions: {
    id: string;
    groupCode?: string;
    guestCount?: number;
    startedAt: string;
    _count: { orders: number };
    bill?: {
      id: string;
      billNumber: string;
      paymentStatus: string;
    } | null;
  }[];
}

interface TableGroupDetail {
  id: string;
  groupCode: string;
  guestCount: number;
  status: string;
  startedAt: string;
  closedAt: string | null;
  orders: {
    id: string;
    orderNumber: string;
    status: string;
    subtotal: string;
    createdAt: string;
  }[];
  bill: {
    id: string;
    billNumber: string;
    grandTotal: string;
    paidAmount: string;
    paymentStatus: string;
    billStatus: string;
  } | null;
  invitations: { id: string; expiresAt: string; createdAt: string }[];
}

interface TableSessionsModalData {
  table: {
    id: string;
    tableNumber: string;
    name: string | null;
    capacity: number;
    allocatedSeats: number;
    availableSeats: number;
    activeGroupCount: number;
    branch: BranchOption;
  };
  activeGroups: TableGroupDetail[];
  history: TableGroupDetail[];
}

interface QrResult {
  tableId?: string;
  tableNumber?: string;
  qrScanUrl: string;
  qrCodeDataUrl: string;
}

export default function ManagerTablesPage() {
  const [tables, setTables] = useState<TableRow[]>([]);
  const [qrPreview, setQrPreview] = useState<QrResult | null>(null);
  const [groupsModal, setGroupsModal] = useState<TableSessionsModalData | null>(
    null,
  );
  const [groupsBusy, setGroupsBusy] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tableList = await apiFetch<TableRow[]>("/manager/tables");
      setTables(tableList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load tables");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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

  async function handleOpenGroups(tableId: string) {
    setBusyId(tableId);
    setError(null);
    try {
      const data = await apiFetch<TableSessionsModalData>(
        `/manager/tables/${tableId}/sessions`,
      );
      setGroupsModal(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load table groups",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevokeGroupInvites(tableId: string, sessionId: string) {
    if (
      !window.confirm(
        "Revoke all active invitation codes for this group? New devices will no longer be able to join.",
      )
    ) {
      return;
    }
    setGroupsBusy(true);
    setError(null);
    try {
      await apiFetch(
        `/manager/tables/${tableId}/sessions/${sessionId}/invitations/revoke`,
        { method: "POST", body: JSON.stringify({}) },
      );
      const updated = await apiFetch<TableSessionsModalData>(
        `/manager/tables/${tableId}/sessions`,
      );
      setGroupsModal(updated);
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to revoke invitations",
      );
    } finally {
      setGroupsBusy(false);
    }
  }

  async function handleCloseSingleGroup(tableId: string, sessionId: string) {
    if (
      !window.confirm(
        "Close this group's dining session and release its allocated seats?",
      )
    ) {
      return;
    }
    setGroupsBusy(true);
    setError(null);
    try {
      await apiFetch(`/manager/billing/sessions/${sessionId}/close`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      const updated = await apiFetch<TableSessionsModalData>(
        `/manager/tables/${tableId}/sessions`,
      );
      setGroupsModal(updated);
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Cannot close group session (ensure bill is generated and fully paid)",
      );
    } finally {
      setGroupsBusy(false);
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium text-[#667085]">
          Showing {tables.length} {tables.length === 1 ? "table" : "tables"}
        </p>
        <Link
          href="/manager/tables/new"
          className="rounded-xl bg-[#001B56] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0B2D70]"
        >
          + Add Table
        </Link>
      </div>

      <div className="w-full space-y-6">
        <section className="w-full min-w-0">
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
                  const activeGroups = t.sessions;
                  const allocatedSeats =
                    t.allocatedSeats ??
                    activeGroups.reduce(
                      (sum, s) => sum + (s.guestCount ?? 1),
                      0,
                    );
                  const availableSeats =
                    t.availableSeats ??
                    Math.max(0, t.capacity - allocatedSeats);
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
                            {t.branch.name} · Cap {t.capacity} · Alloc{" "}
                            {allocatedSeats} · Avail {availableSeats} ·{" "}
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

                      {activeGroups.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {activeGroups.map((g) => (
                            <span
                              key={g.id}
                              className="rounded-full bg-[#EAF0FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#001B56]"
                            >
                              {g.groupCode ?? "Group"} ({g.guestCount ?? 1}{" "}
                              {(g.guestCount ?? 1) === 1 ? "guest" : "guests"}) ·{" "}
                              {g._count.orders}{" "}
                              {g._count.orders === 1 ? "order" : "orders"}
                              {g.bill ? ` · ${g.bill.paymentStatus}` : ""}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                        <div className="text-xs">
                          {activeGroups.length > 0 ? (
                            <span className="inline-block whitespace-nowrap rounded-full bg-blue-100 px-2.5 py-0.5 font-medium text-blue-800">
                              {activeGroups.length} Active Group
                              {activeGroups.length > 1 ? "s" : ""}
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
                            onClick={() => handleOpenGroups(t.id)}
                            className="whitespace-nowrap rounded-lg border border-[#001B56]/30 bg-[#EAF0FA] px-2.5 py-1 text-xs font-medium text-[#001B56] hover:bg-[#DCE6F7]"
                          >
                            Groups ({activeGroups.length})
                          </button>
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
                          {activeGroups.length > 0 && (
                            <button
                              type="button"
                              disabled={busyId === t.id}
                              onClick={() => handleCloseSession(t.id)}
                              className="whitespace-nowrap rounded-lg border border-amber-300 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50"
                            >
                              Close All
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
                      const activeGroups = t.sessions;
                      const allocatedSeats =
                        t.allocatedSeats ??
                        activeGroups.reduce(
                          (sum, s) => sum + (s.guestCount ?? 1),
                          0,
                        );
                      const availableSeats =
                        t.availableSeats ??
                        Math.max(0, t.capacity - allocatedSeats);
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
                              Cap {t.capacity} · Alloc {allocatedSeats} · Avail{" "}
                              {availableSeats} ·{" "}
                              {t.qrTokens.length > 0
                                ? "QR Active"
                                : "QR Revoked"}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-neutral-600">
                            {t.branch.name}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {activeGroups.length > 0 ? (
                              <div className="space-y-1">
                                <span className="inline-block whitespace-nowrap rounded-full bg-blue-100 px-2.5 py-0.5 font-medium text-blue-800">
                                  {activeGroups.length} Active Group
                                  {activeGroups.length > 1 ? "s" : ""}
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  {activeGroups.map((g) => (
                                    <span
                                      key={g.id}
                                      className="rounded bg-[#EAF0FA] px-1.5 py-0.5 text-[10px] font-semibold text-[#001B56]"
                                    >
                                      {g.groupCode ?? "Group"} (
                                      {g.guestCount ?? 1}) · {g._count.orders}o
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <span className="text-neutral-400">Available</span>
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
                                onClick={() => handleOpenGroups(t.id)}
                                className="whitespace-nowrap rounded border border-[#001B56]/30 bg-[#EAF0FA] px-2.5 py-1 text-xs font-medium text-[#001B56] hover:bg-[#DCE6F7]"
                              >
                                Groups ({activeGroups.length})
                              </button>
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
                              {activeGroups.length > 0 && (
                                <button
                                  type="button"
                                  disabled={busyId === t.id}
                                  onClick={() => handleCloseSession(t.id)}
                                  className="whitespace-nowrap rounded border border-amber-300 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50"
                                >
                                  Close All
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

      {qrPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#001B56]/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-[#E5EAF2] bg-white p-6 text-center shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E5EAF2] pb-3">
              <h3 className="text-sm font-bold text-[#001B56]">
                Printable Table QR Code
                {qrPreview.tableNumber ? ` · ${qrPreview.tableNumber}` : ""}
              </h3>
              <button
                type="button"
                onClick={() => setQrPreview(null)}
                className="rounded-lg border px-2.5 py-1 text-xs font-semibold text-[#17243D] hover:bg-[#EAF0FA]"
              >
                Close
              </button>
            </div>
            <img
              src={qrPreview.qrCodeDataUrl}
              alt="Table QR Code"
              className="mx-auto my-4 h-52 w-52 rounded-xl border border-[#E5EAF2] p-2"
            />
            <p className="break-all text-xs text-[#667085]">
              {qrPreview.qrScanUrl}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => handleCopyUrl(qrPreview.qrScanUrl)}
                className="rounded-xl border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold hover:bg-[#EAF0FA]"
              >
                {copiedUrl ? "Copied!" : "Copy Link"}
              </button>
              <a
                href={qrPreview.qrScanUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold hover:bg-[#EAF0FA]"
              >
                Open Link
              </a>
              <a
                href={qrPreview.qrCodeDataUrl}
                download={`table-${qrPreview.tableNumber ?? "qr"}.png`}
                className="rounded-xl border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold hover:bg-[#EAF0FA]"
              >
                Download PNG
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-xl bg-[#001B56] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B2D70]"
              >
                Print
              </button>
            </div>
          </div>
        </div>
      )}

      {groupsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#001B56]/45 p-4 backdrop-blur-[1px]">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#E5EAF2] pb-3">
              <div>
                <h3 className="text-lg font-bold text-[#001B56]">
                  Table {groupsModal.table.tableNumber} · Dining Groups
                </h3>
                <p className="text-xs text-[#667085]">
                  Capacity: {groupsModal.table.capacity} · Allocated:{" "}
                  {groupsModal.table.allocatedSeats} · Available:{" "}
                  {groupsModal.table.availableSeats} · Active Groups:{" "}
                  {groupsModal.table.activeGroupCount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGroupsModal(null)}
                className="rounded-lg border px-3 py-1 text-xs font-semibold text-[#17243D] hover:bg-[#EAF0FA]"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#667085]">
                  Active Groups ({groupsModal.activeGroups.length})
                </h4>
                {groupsModal.activeGroups.length === 0 ? (
                  <p className="rounded-xl border border-dashed p-4 text-center text-xs text-[#667085]">
                    No active dining groups on this table.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {groupsModal.activeGroups.map((g) => (
                      <div
                        key={g.id}
                        className="rounded-xl border border-[#E5EAF2] bg-[#F4F6FA] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[#001B56]">
                              {g.groupCode} · {g.guestCount}{" "}
                              {g.guestCount === 1 ? "guest" : "guests"}
                            </p>
                            <p className="text-[11px] text-[#667085]">
                              Started{" "}
                              {new Date(g.startedAt).toLocaleTimeString()} ·{" "}
                              {g.orders.length}{" "}
                              {g.orders.length === 1 ? "order" : "orders"} ·{" "}
                              {g.invitations.length} active invite
                              {g.invitations.length === 1 ? "" : "s"}
                            </p>
                          </div>
                          {g.bill ? (
                            <Link
                              href={`/manager/billing/${g.bill.id}`}
                              className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-[#001B56] shadow-xs hover:bg-[#EAF0FA]"
                            >
                              {g.bill.billNumber} · ₹{g.bill.grandTotal} (
                              {g.bill.paymentStatus}) →
                            </Link>
                          ) : (
                            <span className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-[#667085]">
                              No bill yet
                            </span>
                          )}
                        </div>

                        {g.orders.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {g.orders.map((o) => (
                              <Link
                                key={o.id}
                                href={`/manager/orders/${o.id}`}
                                className="rounded border border-[#E5EAF2] bg-white px-2 py-0.5 text-[11px] text-[#17243D] hover:underline"
                              >
                                {o.orderNumber} ({o.status}) · ₹{o.subtotal}
                              </Link>
                            ))}
                          </div>
                        )}

                        <div className="mt-3 flex flex-wrap gap-2">
                          {g.invitations.length > 0 && (
                            <button
                              type="button"
                              disabled={groupsBusy}
                              onClick={() =>
                                void handleRevokeGroupInvites(
                                  groupsModal.table.id,
                                  g.id,
                                )
                              }
                              className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              Revoke Invitations
                            </button>
                          )}
                          {g.bill && g.bill.paymentStatus === "PAID" && (
                            <button
                              type="button"
                              disabled={groupsBusy}
                              onClick={() =>
                                void handleCloseSingleGroup(
                                  groupsModal.table.id,
                                  g.id,
                                )
                              }
                              className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              Close Group Session
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {groupsModal.history.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#667085]">
                    Recent Session History
                  </h4>
                  <div className="divide-y rounded-xl border border-[#E5EAF2] bg-white text-xs">
                    {groupsModal.history.slice(0, 8).map((h) => (
                      <div
                        key={h.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                      >
                        <span className="font-semibold text-[#17243D]">
                          {h.groupCode} ({h.guestCount} guests) · {h.status}
                        </span>
                        <span className="text-[#667085]">
                          {new Date(h.startedAt).toLocaleString()}
                          {h.bill ? ` · ${h.bill.billNumber}` : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </ProtectedPortalShell>
  );
}
