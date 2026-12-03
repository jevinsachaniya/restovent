"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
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
      <main className="flex min-h-screen w-full items-center justify-center bg-neutral-50 px-4">
        <div className="flex items-center gap-3 rounded-xl border bg-white px-5 py-3 shadow-xs">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-neutral-900" />
          <p className="text-sm font-medium text-neutral-600">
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
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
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
                  ? "bg-neutral-900 text-white shadow-xs"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              }`}
            >
              <span>{item.label}</span>
              {active && <span className="text-xs opacity-75">•</span>}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden bg-neutral-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:bg-white">
        <div className="flex h-16 shrink-0 items-center border-b px-4">
          <RestoventLogo href="/" size="md" />
        </div>

        <div className="px-4 pt-4 pb-1">
          <span className="inline-block rounded-md bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-neutral-600">
            {subtitle}
          </span>
        </div>

        {renderNavItems()}

        <div className="border-t p-3">
          <div className="mb-2.5 flex items-center gap-2.5 rounded-xl border bg-neutral-50 px-3 py-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-900 text-xs font-semibold text-white">
              {getInitials(user.fullName)}
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-xs font-semibold text-neutral-900">
                {user.fullName}
              </p>
              <p className="truncate text-[11px] text-neutral-500">
                {user.email}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100"
            >
              Logout
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r bg-white shadow-xl">
            <div className="flex items-center justify-between border-b px-4 py-3.5">
              <RestoventLogo href="/" size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg border px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-100"
              >
                Close
              </button>
            </div>
            <p className="px-5 pt-3 text-[10px] font-semibold uppercase tracking-widest text-neutral-500">
              {subtitle}
            </p>
            {renderNavItems()}
            <div className="border-t p-3">
              <div className="mb-2.5 flex items-center gap-2.5 rounded-xl border bg-neutral-50 px-3 py-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-900 text-xs font-semibold text-white">
                  {getInitials(user.fullName)}
                </div>
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-xs font-semibold text-neutral-900">
                    {user.fullName}
                  </p>
                  <p className="truncate text-[11px] text-neutral-500">
                    {user.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100"
              >
                Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 w-full shrink-0 border-b bg-white/95 px-4 py-2.5 backdrop-blur-md sm:px-6 lg:flex lg:h-16 lg:items-center lg:justify-between lg:px-8 lg:py-0">
          <div className="flex items-center justify-between gap-2 lg:min-w-0">
            <div className="flex items-center gap-2.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="shrink-0 rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
              >
                ☰
              </button>
              <RestoventLogo href="/" size="sm" />
            </div>

            <div className="hidden min-w-0 lg:block">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-neutral-500">
                {subtitle}
              </p>
              <h1 className="truncate text-xl font-bold tracking-tight text-neutral-900">
                {title}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-2 lg:hidden">
              <ThemeToggle />
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
              >
                Logout
              </button>
            </div>
          </div>

          <div className="mt-2 border-t pt-2 lg:hidden">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-neutral-500">
              {subtitle}
            </p>
            <h1 className="truncate text-base font-bold tracking-tight text-neutral-900">
              {title}
            </h1>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
