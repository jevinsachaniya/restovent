"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { ApiError, AuthUser, apiFetch } from "@/lib/api";

const loginSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

type LoginValues = z.infer<typeof loginSchema>;

interface PortalLoginFormProps {
  portal: "manager" | "kitchen" | "super-admin";
  title: string;
  subtitle: string;
  requiredRole: string;
  redirectTo: string;
}

export function PortalLoginForm({
  portal,
  title,
  subtitle,
  requiredRole,
  redirectTo,
}: PortalLoginFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    let active = true;
    apiFetch<{ user: AuthUser }>("/auth/me")
      .then(({ user }) => {
        if (active && user.roles.includes(requiredRole)) {
          router.replace(redirectTo);
        }
      })
      .catch(() => {
        // Not logged in; stay on login page
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [redirectTo, requiredRole, router]);

  async function onSubmit(values: LoginValues) {
    setServerError(null);
    try {
      await apiFetch<{ user: AuthUser }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: values.email,
          password: values.password,
          portal,
        }),
      });
      router.replace(redirectTo);
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError("Unable to sign in right now. Please try again.");
      }
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-neutral-50 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-7 shadow-sm sm:p-8">
        <div className="mb-6 flex items-start justify-between gap-3">
          <div>
            <RestoventLogo href="/" size="md" />
            <div className="mt-3">
              <span className="inline-block rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-neutral-600">
                {portal.replace("-", " ")}
              </span>
              <h1 className="mt-1.5 text-xl font-bold tracking-tight text-neutral-900 sm:text-2xl">
                {title}
              </h1>
              <p className="mt-1 text-xs text-neutral-600 sm:text-sm">
                {subtitle}
              </p>
            </div>
          </div>
          <ThemeToggle />
        </div>

        {checkingSession ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-neutral-500">
            <span className="h-2 w-2 animate-pulse rounded-full bg-neutral-900" />
            Checking session...
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {serverError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {serverError}
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold uppercase tracking-wider text-neutral-600"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                {...register("email")}
                className="mt-1.5 w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm text-neutral-900 focus:border-neutral-900"
                placeholder="name@restaurant.com"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold uppercase tracking-wider text-neutral-600"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  {...register("password")}
                  className="w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 pr-16 text-sm text-neutral-900 focus:border-neutral-900"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-medium text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.password.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 w-full rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-60"
            >
              {isSubmitting ? "Signing in..." : "Sign In"}
            </button>
          </form>
        )}
      </div>
      <Link
        href="/"
        className="mt-5 text-xs font-medium text-neutral-500 hover:text-neutral-900 hover:underline"
      >
        ← Back to RESTOVENT Portals
      </Link>
    </main>
  );
}
