"use client";

import { Bell, CheckCheck, RefreshCw, Volume2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import {
  NOTIFICATION_SOUND_OPTIONS,
  NotificationSoundId,
  getSavedNotificationSound,
  playNotificationSound,
  saveNotificationSound,
} from "@/lib/notification-sound";
import { MANAGER_NAV } from "@/lib/portal-nav";

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

export default function ManagerNotificationsPage() {
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [soundId, setSoundId] = useState<NotificationSoundId>("chime");

  useEffect(() => {
    setSoundId(getSavedNotificationSound("manager"));
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<{
        items: NotificationRow[];
        unreadCount: number;
      }>("/manager/notifications");
      setItems(data.items);
      setUnreadCount(data.unreadCount);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load notifications",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      withCredentials: true,
      auth: { portal: "manager" },
    });
    socket.on("order.created", () => void load());
    socket.on("order.status_updated", () => void load());
    const onUpdated = () => void load();
    window.addEventListener("rv:notifications-updated", onUpdated);
    const timer = setInterval(() => void load(), 5000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("rv:notifications-updated", onUpdated);
      socket.disconnect();
    };
  }, [load]);

  async function markRead(id: string) {
    await apiFetch(`/manager/notifications/${id}/read`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    await load();
  }

  async function markAllRead() {
    await apiFetch("/manager/notifications/read-all", {
      method: "POST",
      body: JSON.stringify({}),
    });
    await load();
  }

  return (
    <ProtectedPortalShell
      title="Order & Kitchen Notifications"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF0FA] text-[#001B56]">
            <Bell className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#17243D]">
              Live Order Updates
            </p>
            <p className="text-xs text-[#667085]">
              {unreadCount} unread notification{unreadCount === 1 ? "" : "s"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CustomSelect
            value={soundId}
            onChange={(val) => {
              const next = val as NotificationSoundId;
              setSoundId(next);
              saveNotificationSound("manager", next);
              playNotificationSound(next);
            }}
            options={NOTIFICATION_SOUND_OPTIONS}
            className="w-52"
          />
          <button
            type="button"
            onClick={() => playNotificationSound(soundId)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#001B56] hover:bg-[#EAF0FA]"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Test Sound
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#17243D] hover:bg-[#EAF0FA]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#001B56] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B2D70]"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark All Read
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-[#DC4040]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC4040]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#E5EAF2] bg-white p-8 text-center text-sm text-[#667085]">
          Loading notifications...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E5EAF2] bg-white p-10 text-center text-sm text-[#667085]">
          No notifications yet. New customer orders and kitchen ready alerts
          will appear here automatically.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => {
            const isReady = n.type === "ORDER_READY_TO_SERVE";
            const isNew = n.type === "ORDER_NEW";
            return (
              <div
                key={n.id}
                className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 shadow-xs sm:flex-row sm:items-center ${
                  n.isRead
                    ? "border-[#E5EAF2] bg-white"
                    : "border-[#001B56]/30 bg-[#EAF0FA]/40"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        isReady
                          ? "bg-[#E8F5EF] text-[#16834A]"
                          : isNew
                            ? "bg-[#FFF1E5] text-[#9A4100]"
                            : "bg-[#EAF0FA] text-[#001B56]"
                      }`}
                    >
                      {n.type.replace(/_/g, " ")}
                    </span>
                    <span className="text-xs text-[#667085]">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-sm font-bold text-[#17243D]">
                    {n.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#667085]">{n.body}</p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href="/manager/orders"
                    className="rounded-xl border border-[#E5EAF2] bg-white px-3 py-1.5 text-xs font-semibold text-[#001B56] hover:bg-[#EAF0FA]"
                  >
                    Open Orders
                  </Link>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => void markRead(n.id)}
                      className="rounded-xl bg-[#001B56] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B2D70]"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ProtectedPortalShell>
  );
}
