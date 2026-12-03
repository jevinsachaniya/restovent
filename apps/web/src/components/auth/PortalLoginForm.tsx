"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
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
      await apiFetch<{ user: AuthUser }>(
        "/auth/login",
        {
          method: "POST",
          body: JSON.stringify({
            email: values.email,
            password: values.password,
            portal,
          }),
        },
        false,
      );
      router.replace(redirectTo);
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else if (err instanceof Error && err.message) {
        setServerError(err.message);
      } else {
        setServerError("Unable to sign in right now. Please try again.");
      }
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F4F6FA] px-4 py-12 text-[#17243D]">
      <div className="w-full max-w-md rounded-2xl border border-[#E5EAF2] bg-white p-7 shadow-xs sm:p-8">
        <div className="mb-6">
          <div className="flex items-center justify-between gap-3">
            <RestoventLogo href="/" size="md" />
            <span
              className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest ${
                portal === "super-admin"
                  ? "border border-[#FF7E18]/40 bg-[#FFF1E5] text-[#9A4100]"
                  : "bg-[#EAF0FA] text-[#001B56]"
              }`}
            >
              {portal.replace("-", " ")}
            </span>
          </div>
          <p className="mt-2 text-[11px] font-medium text-[#667085]">
            Powering Smarter Restaurants
          </p>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#17243D]">
            {title}
          </h1>
          <p className="mt-1 text-sm text-[#667085]">{subtitle}</p>
        </div>

        {checkingSession ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#667085]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#FF7E18]" />
            Checking session...
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {serverError && (
              <div
                role="alert"
                className="rounded-xl border border-[#DC4040]/30 bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#DC4040]"
              >
                {serverError}
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold uppercase tracking-wider text-[#667085]"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                {...register("email")}
                className="mt-1.5 w-full rounded-xl border border-[#E5EAF2] px-3.5 py-2.5 text-sm text-[#17243D]"
                placeholder="name@restaurant.com"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-[#DC4040]">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold uppercase tracking-wider text-[#667085]"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  {...register("password")}
                  className="w-full rounded-xl border border-[#E5EAF2] px-3.5 py-2.5 pr-11 text-sm text-[#17243D]"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#667085] hover:bg-[#EAF0FA] hover:text-[#001B56]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-[#DC4040]">
                  {errors.password.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 h-10 w-full rounded-xl bg-[#001B56] px-4 text-sm font-semibold text-white transition hover:bg-[#0B2D70] disabled:opacity-60"
            >
              {isSubmitting ? "Signing in..." : "Sign In"}
            </button>
          </form>
        )}
      </div>
      <Link
        href="/"
        className="mt-5 text-xs font-semibold text-[#001B56] hover:text-[#0B2D70] hover:underline"
      >
        ← Back to RESTOVENT Portals
      </Link>
    </main>
  );
}
