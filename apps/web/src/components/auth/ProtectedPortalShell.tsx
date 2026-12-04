"use client";

import { Bell, Menu, Volume2, VolumeX, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
import { AuthUser, apiFetch } from "@/lib/api";
import {
  NotificationSoundId,
  getSavedNotificationSound,
  playNotificationSound,
  saveNotificationSound,
} from "@/lib/notification-sound";

export interface PortalNavLink {
  label: string;
  href: string;
}

interface ProtectedPortalShellProps {
  title: string;
  subtitle: string;
  requiredRole: string;
  loginPath: string;
  navLinks?: PortalNavLink[];
  children: React.ReactNode;
}

interface LiveToast {
  id: string;
  title: string;
  body: string;
  href: string;
}

const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

const SESSION_CACHE_TTL_MS = 2 * 60 * 1000;
const sessionCache = new Map<string, { user: AuthUser; verifiedAt: number }>();

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function ProtectedPortalShell({
  title,
  subtitle,
  requiredRole,
  loginPath,
  navLinks = [],
  children,
}: ProtectedPortalShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const cachedEntry = sessionCache.get(requiredRole);
  const [user, setUser] = useState<AuthUser | null>(
    cachedEntry ? cachedEntry.user : null,
  );
  const [loading, setLoading] = useState(!cachedEntry);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [soundId, setSoundId] = useState<NotificationSoundId>("chime");
  const [toast, setToast] = useState<LiveToast | null>(null);
  const prevUnreadRef = useRef<number | null>(null);
  const soundIdRef = useRef<NotificationSoundId>("chime");

  const isSuperAdmin = requiredRole === "SUPER_ADMIN";
  const isManager = requiredRole === "RESTAURANT_MANAGER";
  const isKitchen = requiredRole === "KITCHEN_STAFF";
  const soundEnabled = soundId !== "mute";

  useEffect(() => {
    if (!isManager && !isKitchen) return;
    const portal = isManager ? "manager" : "kitchen";
    const syncSound = () => {
      const saved = getSavedNotificationSound(portal);
      setSoundId(saved);
      soundIdRef.current = saved;
    };
    syncSound();
    window.addEventListener("rv:sound-changed", syncSound);
    return () => window.removeEventListener("rv:sound-changed", syncSound);
  }, [isKitchen, isManager]);
  const notificationsPath = isManager
    ? "/manager/notifications"
    : isKitchen
      ? "/kitchen/notifications"
      : null;

  const refreshUnreadCount = useCallback(
    async (playOnIncrease = false) => {
      if (!isManager && !isKitchen) return;
      try {
        const endpoint = isManager
          ? "/manager/notifications"
          : "/kitchen/notifications";
        const data = await apiFetch<{ unreadCount: number }>(endpoint);
        if (
          playOnIncrease &&
          prevUnreadRef.current !== null &&
          data.unreadCount > prevUnreadRef.current &&
          soundIdRef.current !== "mute"
        ) {
          playNotificationSound(soundIdRef.current);
        }
        prevUnreadRef.current = data.unreadCount;
        setUnreadCount(data.unreadCount);
      } catch {
        // Ignore transient errors
      }
    },
    [isKitchen, isManager],
  );

  useEffect(() => {
    let active = true;
    const cached = sessionCache.get(requiredRole);
    const isFresh =
      cached && Date.now() - cached.verifiedAt < SESSION_CACHE_TTL_MS;

    if (cached) {
      setUser(cached.user);
      setLoading(false);
      if (isFresh) {
        return () => {
          active = false;
        };
      }
    }

    apiFetch<{ user: AuthUser }>("/auth/me")
      .then(({ user: current }) => {
        if (!active) return;
        if (!current.roles.includes(requiredRole)) {
          sessionCache.delete(requiredRole);
          router.replace(loginPath);
          return;
        }
        sessionCache.set(requiredRole, { user: current, verifiedAt: Date.now() });
        setUser(current);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          sessionCache.delete(requiredRole);
          router.replace(loginPath);
        }
      });

    return () => {
      active = false;
    };
  }, [loginPath, requiredRole, router]);

  useEffect(() => {
    if (!user || (!isManager && !isKitchen)) return;
    void refreshUnreadCount(false);

    const portal = isManager ? "manager" : "kitchen";
    const socket = io(SOCKET_URL, {
      withCredentials: true,
      auth: { portal },
    });

    const showToast = (t: Omit<LiveToast, "id">) => {
      const id = String(Date.now());
      setToast({ id, ...t });
      if (soundIdRef.current !== "mute") {
        playNotificationSound(soundIdRef.current);
      }
      void refreshUnreadCount(false);
      window.dispatchEvent(new Event("rv:notifications-updated"));
      setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, 6000);
    };

    if (isManager) {
      socket.on(
        "order.created",
        (payload: { orderNumber?: string; tableNumber?: string }) => {
          showToast({
            title: `New Order${payload.tableNumber ? ` · Table ${payload.tableNumber}` : ""}`,
            body: `Order ${payload.orderNumber ?? ""} received from customer.`,
            href: "/manager/orders",
          });
        },
      );
      socket.on(
        "order.status_updated",
        (payload: {
          status?: string;
          orderNumber?: string;
          tableNumber?: string;
        }) => {
          if (payload.status === "ACCEPTED") {
            showToast({
              title: `Order Accepted${payload.tableNumber ? ` · Table ${payload.tableNumber}` : ""}`,
              body: `Order ${payload.orderNumber ?? ""} accepted and sent to kitchen.`,
              href: "/manager/orders",
            });
          } else if (payload.status === "PREPARING") {
            showToast({
              title: `Preparing${payload.tableNumber ? ` · Table ${payload.tableNumber}` : ""}`,
              body: `Kitchen started preparing Order ${payload.orderNumber ?? ""}.`,
              href: "/manager/orders",
            });
          } else if (payload.status === "READY") {
            showToast({
              title: `Ready to Serve${payload.tableNumber ? ` · Table ${payload.tableNumber}` : ""}`,
              body: `Order ${payload.orderNumber ?? ""} is ready for pickup!`,
              href: "/manager/orders",
            });
          }
        },
      );
    }

    if (isKitchen) {
      socket.on(
        "kitchen.order_accepted",
        (payload: { orderNumber?: string; tableNumber?: string }) => {
          showToast({
            title: `New Kitchen Order${payload.tableNumber ? ` · Table ${payload.tableNumber}` : ""}`,
            body: `Order ${payload.orderNumber ?? ""} accepted — start preparation.`,
            href: "/kitchen",
          });
        },
      );
    }

    const pollTimer = setInterval(() => {
      void refreshUnreadCount(true);
    }, 15000);

    return () => {
      clearInterval(pollTimer);
      socket.disconnect();
    };
  }, [isKitchen, isManager, refreshUnreadCount, user]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  async function handleLogout() {
    setLoggingOut(true);
    sessionCache.delete(requiredRole);
    try {
      await apiFetch("/auth/logout", { method: "POST" }, false);
    } catch {
      // Redirect to login even if API is unreachable
    } finally {
      setLoggingOut(false);
      setLogoutConfirmOpen(false);
      router.replace(loginPath);
    }
  }

  if (loading || !user) {
    return (
      <main className="flex min-h-screen w-full items-center justify-center bg-[#F4F6FA] px-4">
        <div className="flex items-center gap-3 rounded-xl border border-[#E5EAF2] bg-white px-5 py-3 shadow-xs">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#FF7E18]" />
          <p className="text-sm font-medium text-[#667085]">
            Verifying session...
          </p>
        </div>
      </main>
    );
  }

  const resolvedNavLinks =
    navLinks.length > 0
      ? navLinks
      : [
          { label: "Live Queue", href: "/kitchen" },
          { label: "Notifications", href: "/kitchen/notifications" },
        ];

  function renderNavItems() {
    return (
      <nav
        aria-label="Portal navigation"
        className="flex-1 space-y-1 overflow-y-auto px-3 py-3"
      >
        {resolvedNavLinks.map((item) => {
          const active =
            pathname === item.href ||
            (item.href !== "/manager" &&
              item.href !== "/kitchen" &&
              item.href !== "/super-admin" &&
              pathname.startsWith(item.href));
          const isNotifLink = item.href.endsWith("/notifications");
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-[#0B2D70] text-white shadow-xs"
                  : "text-[#EAF0FA] hover:bg-[#0B2D70]/60 hover:text-white"
              }`}
            >
              <span>{item.label}</span>
              <span className="flex items-center gap-2">
                {isNotifLink && unreadCount > 0 && (
                  <span className="rounded-full bg-[#FF7E18] px-2 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
                {active && (
                  <span className="h-2 w-2 rounded-full bg-[#FF7E18]" />
                )}
              </span>
            </Link>
          );
        })}
      </nav>
    );
  }

  function renderPortalBadge() {
    return (
      <div className="px-4 pt-4 pb-1">
        <span
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest ${
            isSuperAdmin
              ? "border border-[#FF7E18]/40 bg-[#0B2D70] text-[#FFF1E5]"
              : "bg-[#0B2D70] text-[#EAF0FA]"
          }`}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#FF7E18]" />
          {subtitle}
        </span>
      </div>
    );
  }

  function renderSidebarFooter() {
    if (!user) return null;
    return (
      <div className="border-t border-[#0B2D70] p-3">
        <div className="mb-2.5 flex items-center gap-2.5 rounded-xl bg-[#0B2D70] px-3 py-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#001B56] text-xs font-semibold text-white">
            {getInitials(user.fullName)}
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-xs font-semibold text-white">
              {user.fullName}
            </p>
            <p className="truncate text-[11px] text-[#EAF0FA]/80">
              {user.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          className="w-full rounded-xl border border-[#EAF0FA]/25 bg-[#001B56] px-3 py-2 text-xs font-semibold text-[#EAF0FA] transition hover:bg-[#0B2D70] hover:text-white"
        >
          Logout
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full bg-[#F4F6FA] text-[#17243D] lg:h-screen lg:overflow-hidden">
      {/* Desktop Sidebar — Primary Navy (#001B56), locked full height */}
      <aside className="hidden lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#0B2D70] lg:bg-[#001B56]">
        <div className="flex h-16 shrink-0 items-center justify-center border-b border-[#0B2D70] px-4">
          <RestoventLogo href="/" size="md" />
        </div>

        {renderPortalBadge()}
        {renderNavItems()}
        {renderSidebarFooter()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#001B56]/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-[#001B56] text-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-[#0B2D70] px-4">
              <RestoventLogo href="/" size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#EAF0FA]/25 text-[#EAF0FA] hover:bg-[#0B2D70]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderPortalBadge()}
            {renderNavItems()}
            {renderSidebarFooter()}
          </aside>
        </div>
      )}

      {/* Main Content Area — fixed header & footer with scrollable main */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden lg:h-screen">
        <header className="sticky top-0 z-20 w-full shrink-0 border-b border-[#E5EAF2] bg-white px-4 py-2.5 sm:px-6 lg:flex lg:h-16 lg:items-center lg:justify-between lg:px-8 lg:py-0">
          <div className="flex items-center justify-between gap-2 lg:min-w-0">
            <div className="flex items-center gap-2.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E5EAF2] bg-white text-[#17243D] hover:bg-[#EAF0FA]"
              >
                <Menu className="h-4 w-4" />
              </button>
              <RestoventLogo href="/" size="sm" />
            </div>

            <div className="hidden min-w-0 lg:block">
              <h1 className="truncate text-xl font-bold tracking-tight text-[#17243D]">
                {title}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-2 lg:hidden">
              {notificationsPath && (
                <Link
                  href={notificationsPath}
                  aria-label="Notifications"
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5EAF2] bg-white text-[#17243D] hover:bg-[#EAF0FA]"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF7E18] px-1 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </Link>
              )}
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(true)}
                className="rounded-xl border border-[#E5EAF2] bg-white px-3 py-1.5 text-xs font-semibold text-[#17243D] hover:bg-[#EAF0FA]"
              >
                Logout
              </button>
            </div>
          </div>

          <div className="hidden shrink-0 items-center gap-2.5 lg:flex">
            {notificationsPath && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const portal = isManager ? "manager" : "kitchen";
                    const next: NotificationSoundId = soundEnabled
                      ? "mute"
                      : "chime";
                    saveNotificationSound(portal, next);
                    if (next !== "mute") playNotificationSound(next);
                  }}
                  title={soundEnabled ? "Mute alert sound" : "Unmute alert sound"}
                  aria-label={
                    soundEnabled ? "Mute alert sound" : "Unmute alert sound"
                  }
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5EAF2] bg-white text-[#17243D] transition hover:bg-[#EAF0FA]"
                >
                  {soundEnabled ? (
                    <Volume2 className="h-4 w-4 text-[#001B56]" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-[#667085]" />
                  )}
                </button>
                <Link
                  href={notificationsPath}
                  aria-label="Notifications"
                  className="relative inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E5EAF2] bg-white px-3 text-xs font-semibold text-[#17243D] transition hover:bg-[#EAF0FA]"
                >
                  <Bell className="h-4 w-4 text-[#001B56]" />
                  <span>Alerts</span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-[#FF7E18] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </Link>
              </>
            )}
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                isSuperAdmin
                  ? "border border-[#FF7E18]/40 bg-[#FFF1E5] text-[#9A4100]"
                  : "bg-[#EAF0FA] text-[#001B56]"
              }`}
            >
              {user.fullName}
            </span>
          </div>

          <div className="mt-2 border-t border-[#E5EAF2] pt-2 lg:hidden">
            <h1 className="truncate text-base font-bold tracking-tight text-[#17243D]">
              {title}
            </h1>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:overflow-y-auto lg:px-8">
          {children}
        </main>

        <footer className="sticky bottom-0 z-20 flex w-full shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#E5EAF2] bg-white px-4 py-2.5 text-xs text-[#667085] sm:px-6 lg:px-8">
          <p className="truncate">
            <span className="font-semibold text-[#17243D]">{subtitle}</span> ·
            Powering Smarter Restaurants
          </p>
          <span className="shrink-0 rounded-full bg-[#EAF0FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#001B56]">
            v0.1.1
          </span>
        </footer>
      </div>

      {/* Logout Confirmation Modal */}
      {logoutConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#001B56]/45 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xl">
            <h2
              id="logout-dialog-title"
              className="text-base font-bold text-[#17243D]"
            >
              Confirm Logout
            </h2>
            <p className="mt-1.5 text-sm text-[#667085]">
              Are you sure you want to log out of your Restovent session?
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setLogoutConfirmOpen(false)}
                className="rounded-xl border border-[#E5EAF2] bg-white px-4 py-2 text-xs font-semibold text-[#17243D] transition hover:bg-[#EAF0FA] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="rounded-xl bg-[#001B56] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0B2D70] disabled:opacity-60"
              >
                {loggingOut ? "Logging out..." : "Yes, Logout"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Order / Kitchen Toast Alert */}
      {toast && (
        <div className="fixed bottom-14 right-4 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#001B56]/20 bg-white p-4 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#FF7E18]" />
              <p className="text-sm font-bold text-[#17243D]">{toast.title}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs text-[#667085] hover:text-[#17243D]"
            >
              ×
            </button>
          </div>
          <p className="mt-1 text-xs text-[#667085]">{toast.body}</p>
          <div className="mt-2.5 flex justify-end">
            <Link
              href={toast.href}
              onClick={() => setToast(null)}
              className="rounded-lg bg-[#001B56] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0B2D70]"
            >
              View →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
