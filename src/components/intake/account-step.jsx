"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleAlert, FileText, Link2, Mail, User } from "lucide-react";
import { BirdyAvatar, Button, Notice, PasswordField, TextField } from "@/components/by";
import { publicRequest } from "@/lib/api";
import { getReferral } from "@/lib/referral";
import { writeSession } from "@/lib/session";
import { IntakeTopBar, IconTile } from "./intake-shell";

const SESSION_DAYS = 30; // matches JWT_EXPIRY_MINUTES, as the old register page did
const MIN_PASSWORD = 8;

/**
 * The first screen of /start: create the Birdy login (name, email, password). The account exists
 * from here on, so everything after it saves to the account and can be resumed by logging in.
 *
 * @param {(user: {email: string, name: string}) => void} props.onCreated
 */
export function AccountStep({ onCreated }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState(null);
  const [exists, setExists] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const short = form.password.length > 0 && form.password.length < MIN_PASSWORD;

  const submit = async (e) => {
    e.preventDefault();
    if (form.password.length < MIN_PASSWORD) return;
    setBusy(true);
    setError(null);
    setExists(false);
    try {
      const referral = getReferral();
      const res = await publicRequest("/api/register", {
        method: "POST",
        body: JSON.stringify({
          email: form.email.trim(),
          password: form.password,
          name: form.name.trim(),
          ...(referral ? { referral_code: referral } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (/already registered/i.test(data.detail || "")) setExists(true);
        else setError(data.detail || "We couldn't create your account. Please try again.");
        return;
      }
      // Mirror what login persists: ProtectedLayout gates on these keys, and the account is held in setup.
      const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
      localStorage.setItem("user", JSON.stringify(data.user));
      localStorage.setItem("user_authenticated", JSON.stringify({ value: true, expires_at: expiresAt }));
      localStorage.setItem("onboarding_incomplete", "1");
      writeSession({ expiresAt, role: data.user?.role ?? null, onboardingIncomplete: true });
      onCreated({ email: data.user?.email || form.email.trim(), name: form.name.trim() });
    } catch {
      setError("We couldn't create your account. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-svh flex-col bg-by-canvas font-by-body text-by-text">
      <IntakeTopBar />
      <main className="flex flex-1 items-start justify-center px-4 py-[clamp(24px,6vh,64px)] sm:items-center">
        <div className="w-full max-w-[520px] rounded-[26px] border border-by-line bg-by-surface p-[clamp(24px,4vw,40px)] shadow-by-card">
          <BirdyAvatar size={56} />
          <h1 className="mt-5 font-by-display text-[clamp(28px,4vw,34px)] font-bold leading-[1.15] tracking-[-0.02em] [text-wrap:balance]">
            Let&rsquo;s get Birdy set up for your agency.
          </h1>
          <p className="mt-3 text-by-body text-by-muted">Share what you already have. We&rsquo;ll read it and only ask what&rsquo;s missing.</p>

          <div className="mt-6 rounded-by-lg border border-by-line px-4 py-3">
            <h2 className="text-by-caption font-semibold uppercase tracking-wide text-by-muted">What to have handy</h2>
            <ul className="mt-2 space-y-3">
              <Handy icon={<FileText />} tone="accent" title="Client tracker or SOPs">A file, a link, or just talk us through it</Handy>
              <Handy icon={<Link2 />} tone="blue" title="Meta and GoHighLevel details">Your Facebook profile link and agency name</Handy>
            </ul>
          </div>

          <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
            {error && <Notice tone="danger" icon={<CircleAlert aria-hidden="true" />}>{error}</Notice>}
            {exists && (
              <Notice tone="info">
                Already have an account?{" "}
                <Link href="/login" className="font-semibold text-by-accent underline-offset-2 hover:underline">Log in</Link>{" "}
                and you&rsquo;ll pick up where you left off.
              </Notice>
            )}
            <TextField label="Your name" value={form.name} onChange={set("name")} autoComplete="name" leading={<User aria-hidden="true" />} required />
            <TextField label="Work email" type="email" value={form.email} onChange={set("email")} autoComplete="email" leading={<Mail aria-hidden="true" />} placeholder="you@agency.com" required />
            <PasswordField
              label="Password"
              value={form.password}
              onChange={set("password")}
              autoComplete="new-password"
              placeholder="Create a password"
              help="At least 8 characters"
              error={short ? "At least 8 characters" : undefined}
              required
            />
            <Button type="submit" kind="primary" size="lg" loading={busy} disabled={!form.name.trim() || !form.email.trim() || form.password.length < MIN_PASSWORD} className="w-full">
              Create account and start <ArrowRight aria-hidden="true" />
            </Button>
          </form>
          <p className="mt-3 text-center text-by-body-sm text-by-muted">
            About 5 minutes · Already have an account?{" "}
            <Link href="/login" className="font-medium text-by-accent underline-offset-2 hover:underline">Log in</Link>
          </p>
        </div>
      </main>
    </div>
  );
}

function Handy({ icon, tone, title, children }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
      <IconTile tone={tone}>{icon}</IconTile>
      <div className="min-w-0">
        <div className="text-by-body-sm font-semibold">{title}</div>
        <div className="text-by-body-sm text-by-muted">{children}</div>
      </div>
    </li>
  );
}
