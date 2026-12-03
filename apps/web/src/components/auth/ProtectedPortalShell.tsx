"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
import { AuthUser, apiFetch } from "@/lib/api";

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
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isSuperAdmin = requiredRole === "SUPER_ADMIN";

  useEffect(() => {
    let active = true;
    apiFetch<{ user: AuthUser }>("/auth/me")
      .then(({ user: current }) => {
        if (!active) return;
        if (!current.roles.includes(requiredRole)) {
          router.replace(loginPath);
          return;
        }
        setUser(current);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          router.replace(loginPath);
        }
      });

    return () => {
      active = false;
    };
  }, [loginPath, requiredRole, router]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  async function handleLogout() {
    try {
      await apiFetch("/auth/logout", { method: "POST" }, false);
    } finally {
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
      : [{ label: "Live Queue", href: pathname || "/kitchen" }];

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
              item.href !== "/super-admin" &&
              pathname.startsWith(item.href));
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
              {active && (
                <span className="h-2 w-2 rounded-full bg-[#FF7E18]" />
              )}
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
          onClick={handleLogout}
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
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-xl border border-[#E5EAF2] bg-white px-3 py-1.5 text-xs font-semibold text-[#17243D] hover:bg-[#EAF0FA]"
              >
                Logout
              </button>
            </div>
          </div>

          <div className="hidden shrink-0 items-center gap-2 lg:flex">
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
            v0.1.0
          </span>
        </footer>
      </div>
    </div>
  );
}
