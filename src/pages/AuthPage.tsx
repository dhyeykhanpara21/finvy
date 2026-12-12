import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight, Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import { authClient } from "@/lib/authClient";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

type AuthMode = "welcome1" | "welcome2" | "signin" | "signup" | "forgot" | "reset";

export default function AuthPage({ onAuthSuccess }: { onAuthSuccess: () => void }) {
  const [searchParams] = useSearchParams();
  const resetToken = searchParams.get("token");

  const [mode, setMode] = useState<AuthMode>(resetToken ? "reset" : "welcome1");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    apiFetch<{ googleOAuthEnabled: boolean }>("/api/health")
      .then((res) => setGoogleEnabled(Boolean(res.googleOAuthEnabled)))
      .catch(() => {});
  }, []);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authClient.signIn.email({ email, password });
      if (res.error) setError(res.error.message || "Invalid email or password");
      else onAuthSuccess();
    } catch (err) {
      setError((err as Error).message || "Sign in failed");
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!agreed) return setError("Please accept the Terms & Privacy Policy");
    if (password.length < 8) return setError("Password must be at least 8 characters");
    if (password !== confirmPassword) return setError("Passwords do not match");

    setLoading(true);
    try {
      const res = await authClient.signUp.email({
        name: fullName.trim(),
        email: email.trim(),
        password,
      });
      if (res.error) setError(res.error.message || "Registration failed");
      else onAuthSuccess();
    } catch (err) {
      setError((err as Error).message || "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: `${window.location.origin}/auth`,
      });
      if (res.error) setError(res.error.message || "Could not send reset link");
      else setInfo("If an account exists for that email, a password reset link has been sent.");
    } catch (err) {
      setError((err as Error).message || "Request failed");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken) return;
    if (password.length < 8) return setError("New password must be at least 8 characters");
    setError(null);
    setLoading(true);
    try {
      const res = await authClient.resetPassword({ newPassword: password, token: resetToken });
      if (res.error) setError(res.error.message || "Reset token invalid or expired");
      else {
        setInfo("Password updated! You can now sign in.");
        setMode("signin");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await authClient.signIn.social({ provider: "google", callbackURL: "/" });
      if (res?.error) {
        setError(res.error.message || "Google sign-in failed");
      }
    } catch (err) {
      setError((err as Error).message || "Google sign-in failed");
    } finally {
      setLoading(false);
    }
  };

  if (mode === "welcome1") {
    return (
      <div className="relative min-h-[100dvh] bg-[#060813] text-white flex flex-col justify-between overflow-hidden px-6 pt-[calc(2rem+env(safe-area-inset-top,0px))] pb-[calc(2.25rem+env(safe-area-inset-bottom,0px))]">
        <svg
          viewBox="0 0 400 720"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
        >
          <defs>
            <linearGradient id="wave1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#168BFF" stopOpacity="0.85" />
              <stop offset="50%" stopColor="#7C3AED" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#070914" stopOpacity="0.1" />
            </linearGradient>
            <linearGradient id="wave2" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#24D5F5" stopOpacity="0.7" />
              <stop offset="60%" stopColor="#6D28D9" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#070914" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M-30,180 C90,90 220,250 430,80 L430,220 C240,360 110,200 -30,300 Z" fill="url(#wave1)" />
          <path d="M-30,340 C120,240 240,420 430,280 L430,420 C230,520 110,360 -30,470 Z" fill="url(#wave2)" />
        </svg>

        <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center max-w-sm mx-auto">
          <div className="mb-20 mt-6">
            <BrandLogo size="lg" variant="dark" />
          </div>

          <h1 className="text-3xl font-bold tracking-tight leading-tight">
            Your Money.
            <br />
            Your Control.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#A4A9C4]">
            Manage income, expenses, accounts, EMIs, budgets and savings — all in one smart app.
          </p>
        </div>

        <div className="relative z-10 flex items-center justify-between max-w-sm mx-auto w-full pt-6">
          <div className="w-12" />
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-white" />
            <span className="h-2 w-2 rounded-full bg-white/30" />
            <span className="h-2 w-2 rounded-full bg-white/30" />
          </div>
          <button
            onClick={() => setMode("welcome2")}
            aria-label="Next onboarding screen"
            className="finvy-gradient flex h-12 w-12 items-center justify-center rounded-full text-white shadow-lg"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </div>
      </div>
    );
  }

  if (mode === "welcome2") {
    return (
      <div className="relative min-h-[100dvh] bg-[#060813] text-white flex flex-col justify-between overflow-hidden px-6 pt-[calc(2.5rem+env(safe-area-inset-top,0px))] pb-[calc(2rem+env(safe-area-inset-bottom,0px))]">
        <div className="pointer-events-none absolute top-1/4 left-1/2 -translate-x-1/2 h-72 w-72 rounded-full bg-[#7C3AED]/25 blur-3xl" />

        <div className="relative z-10 max-w-sm mx-auto w-full text-center space-y-6 my-auto">
          <p className="text-xs font-medium tracking-normal text-[#A4A9C4]">
            Track • Plan • Save • Grow
          </p>

          {/* Sleek Apple-Wallet Glassmorphic Card Stack (replaces cartoonish illustration) */}
          <div className="mx-auto flex items-center justify-center py-4">
            <div className="relative h-44 w-64">
              <div className="absolute inset-x-4 top-0 h-32 rounded-2xl bg-gradient-to-br from-[#1E293B] to-[#0F172A] border border-white/10 -rotate-6 shadow-xl" />
              <div className="absolute inset-x-2 top-3 h-34 rounded-2xl bg-gradient-to-br from-[#2563EB]/70 to-[#7C3AED]/80 border border-white/15 rotate-3 backdrop-blur-md shadow-xl" />
              <div className="relative mt-6 h-36 w-full rounded-2xl finvy-hero-card p-4 flex flex-col justify-between text-left border border-white/20 shadow-2xl">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wide uppercase text-white/70">
                    FINVY VAULT
                  </span>
                  <span className="h-5 w-7 rounded bg-white/15 border border-white/20" />
                </div>
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-[10px] text-white/60">Total Net Worth</p>
                    <p className="text-lg font-bold tracking-tight text-white tabular-nums">
                      ₹10,45,600
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#24D5F5]">+4.2%</span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <h1 className="text-3xl font-bold tracking-tight leading-tight">
              Take Control
              <br />
              of Your <span className="finvy-gradient-text">Finances</span>
            </h1>
            <p className="text-sm text-[#A4A9C4] leading-relaxed">
              All your accounts, expenses, EMIs, budgets and goals in one place.
            </p>
          </div>

          <div className="flex justify-center gap-2 pt-1">
            <span className="h-2 w-2 rounded-full bg-white/30" />
            <span className="h-2 w-2 rounded-full bg-white" />
            <span className="h-2 w-2 rounded-full bg-white/30" />
          </div>

          <div className="space-y-3 pt-2">
            <Button size="lg" className="w-full" onClick={() => setMode("signup")}>
              Get Started
            </Button>
            <button
              onClick={() => setMode("signin")}
              className="w-full py-2.5 text-sm font-semibold text-white/90 hover:text-white"
            >
              Sign In
            </button>
          </div>
        </div>

        <div />
      </div>
    );
  }

  return (
    <div className="relative min-h-[100dvh] bg-[#060813] text-white flex flex-col justify-center px-6 py-10 pt-safe pb-safe overflow-hidden">
      <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#7C3AED]/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-[#168BFF]/15 blur-3xl" />

      <div className="relative z-10 mx-auto w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center text-center gap-4">
          <BrandLogo size="lg" variant="dark" />
          <div>
            <h1 className="text-2xl font-bold">
              {mode === "signin"
                ? "Welcome Back"
                : mode === "signup"
                ? "Create Your Account"
                : mode === "forgot"
                ? "Reset Password"
                : "Set New Password"}
            </h1>
            <p className="text-xs text-[#9AA0BD] mt-1">
              {mode === "signin"
                ? "Sign in to your account"
                : mode === "signup"
                ? "Get started with Finvy"
                : mode === "forgot"
                ? "We'll send a reset link to your email"
                : "Enter your new secure password"}
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-[#FF5B70]/40 bg-[#FF5B70]/15 px-3.5 py-2.5 text-xs text-[#FF5B70]">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-xl border border-[#21C77A]/40 bg-[#21C77A]/15 px-3.5 py-2.5 text-xs text-[#21C77A]">
            {info}
          </div>
        )}

        {mode === "signin" && (
          <form onSubmit={handleSignIn} className="space-y-3.5">
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9AA0BD]" />
              <Input
                type="email"
                required
                autoComplete="email"
                placeholder="john@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-11 bg-[#13172C]"
              />
            </div>

            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9AA0BD]" />
              <Input
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-11 pr-11 bg-[#13172C]"
              />
              <button
                type="button"
                aria-label="Toggle password visibility"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#9AA0BD]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode("forgot");
                }}
                className="text-xs font-medium text-[#818CF8] hover:underline"
              >
                Forgot Password?
              </button>
            </div>

            <Button type="submit" disabled={loading} className="w-full" size="lg">
              {loading ? "Signing In..." : "Sign In"}
            </Button>
          </form>
        )}

        {mode === "signup" && (
          <form onSubmit={handleSignUp} className="space-y-3.5">
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9AA0BD]" />
              <Input
                required
                autoComplete="name"
                placeholder="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="pl-11 bg-[#13172C]"
              />
            </div>

            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9AA0BD]" />
              <Input
                type="email"
                required
                autoComplete="email"
                placeholder="Email Address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-11 bg-[#13172C]"
              />
            </div>

            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9AA0BD]" />
              <Input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-11 pr-11 bg-[#13172C]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#9AA0BD]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9AA0BD]" />
              <Input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Confirm Password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="pl-11 bg-[#13172C]"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#9AA0BD] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="h-4 w-4 rounded accent-[#7C3AED]"
              />
              <span>
                I agree to the <span className="text-[#818CF8]">Terms & Privacy Policy</span>
              </span>
            </label>

            <Button type="submit" disabled={loading} className="w-full" size="lg">
              {loading ? "Creating Account..." : "Sign Up"}
            </Button>
          </form>
        )}

        {mode === "forgot" && (
          <form onSubmit={handleForgot} className="space-y-4">
            <Input
              type="email"
              required
              placeholder="Enter your account email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="bg-[#13172C]"
            />
            <Button type="submit" disabled={loading} className="w-full" size="lg">
              {loading ? "Sending Link..." : "Send Reset Link"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setMode("signin")} className="w-full">
              Back to Sign In
            </Button>
          </form>
        )}

        {mode === "reset" && (
          <form onSubmit={handleReset} className="space-y-4">
            <Input
              type="password"
              required
              minLength={8}
              placeholder="New password (min 8 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="bg-[#13172C]"
            />
            <Button type="submit" disabled={loading} className="w-full" size="lg">
              {loading ? "Updating..." : "Update Password"}
            </Button>
          </form>
        )}

        {(mode === "signin" || mode === "signup") && (
          <>
            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-white/10" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-[#060813] px-3 text-[#9AA0BD]">or continue with</span>
              </div>
            </div>

            <button
              type="button"
              disabled={!googleEnabled}
              onClick={handleGoogleSignIn}
              className="flex w-full min-h-[48px] items-center justify-center gap-2.5 rounded-2xl border border-white/12 bg-[#13172C] text-sm font-semibold text-white hover:bg-[#191E38] disabled:opacity-60"
            >
              <span className="font-bold text-[#38BDF8]">G</span>
              <span>
                {googleEnabled ? "Continue with Google" : "Continue with Google (Configure OAuth)"}
              </span>
            </button>
          </>
        )}

        {(mode === "signin" || mode === "signup") && (
          <p className="text-center text-xs text-[#9AA0BD] pt-2">
            {mode === "signin" ? "Don't have an account? " : "Already have an account? "}
            <button
              onClick={() => {
                setError(null);
                setInfo(null);
                setMode(mode === "signin" ? "signup" : "signin");
              }}
              className="font-semibold text-[#818CF8] hover:underline"
            >
              {mode === "signin" ? "Sign Up" : "Sign In"}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
