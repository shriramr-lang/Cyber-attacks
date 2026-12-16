"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { browserDb } from "@/lib/supabase/browser";

export type FunctionName = "ingest" | "generate-briefing";
export interface InvokeResult {
  ok: boolean;
  status: number;
  data: Record<string, unknown> | null;
  /** Human-readable explanation when the call failed. */
  message: string | null;
}

interface AdminContext {
  db: SupabaseClient;
  userId: string;
  email: string | null;
  role: string;
  /** Calls a Supabase Edge Function with the editor's session. */
  invoke: (fn: FunctionName, body?: Record<string, unknown>) => Promise<InvokeResult>;
  /** Refreshes the cached public pages so changes appear immediately. */
  refreshPublic: () => Promise<boolean>;
  /** Bumped whenever a page changes data the nav counts depend on. */
  counts: NavCounts;
  reloadCounts: () => void;
}

interface NavCounts {
  review: number | null;
  reports: number | null;
  drafts: number | null;
}

const Ctx = createContext<AdminContext | null>(null);

export function useAdmin(): AdminContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAdmin must be used inside <AdminGate>");
  return ctx;
}

type GateState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "forbidden"; email: string | null }
  | { kind: "error"; message: string }
  | { kind: "ready"; session: Session; role: string };

/**
 * Client-side gate for /admin. Every query below runs with the editor's own
 * Supabase session; row level security (public.is_admin()) is what actually
 * protects the data — this gate only decides what to render.
 */
export function AdminGate({ children }: { children: React.ReactNode }) {
  const db = browserDb();
  const [state, setState] = useState<GateState>({ kind: "loading" });

  const check = useCallback(
    async (session: Session | null) => {
      if (!db) return;
      if (!session) return setState({ kind: "signed_out" });
      const { data, error } = await db.from("admin_users").select("role").eq("user_id", session.user.id).maybeSingle();
      if (error) return setState({ kind: "error", message: error.message });
      if (!data) return setState({ kind: "forbidden", email: session.user.email ?? null });
      setState({ kind: "ready", session, role: data.role });
    },
    [db],
  );

  useEffect(() => {
    if (!db) return;
    let live = true;
    db.auth.getSession().then(({ data }) => {
      if (live) check(data.session);
    });
    const { data: sub } = db.auth.onAuthStateChange((event, session) => {
      if (!live) return;
      if (event === "SIGNED_OUT") setState({ kind: "signed_out" });
      else if (event === "SIGNED_IN") check(session);
      else if (event === "TOKEN_REFRESHED" && session) setState((s) => (s.kind === "ready" ? { ...s, session } : s));
    });
    return () => {
      live = false;
      sub.subscription.unsubscribe();
    };
  }, [db, check]);

  if (!db) return <NotConfigured what="administration tools" />;
  if (state.kind === "loading") return <p className="label py-20 text-muted-strong">Checking your session…</p>;
  if (state.kind === "signed_out") return <SignIn db={db} />;
  if (state.kind === "error")
    return (
      <Panel title="Could not verify your account">
        <p className="text-muted-strong">{state.message}</p>
      </Panel>
    );
  if (state.kind === "forbidden")
    return (
      <Panel title="Not an editor">
        <p className="text-muted-strong">
          {state.email ?? "This account"} is signed in but is not listed as a Cyberattacks.fyi editor. An existing administrator can add it to{" "}
          <code className="mono">public.admin_users</code> (see the README).
        </p>
        <button className="btn btn-quiet mt-6" onClick={() => db.auth.signOut()}>
          Sign out
        </button>
      </Panel>
    );
  return (
    <Ready db={db} session={state.session} role={state.role}>
      {children}
    </Ready>
  );
}

function Ready({ db, session, role, children }: { db: SupabaseClient; session: Session; role: string; children: React.ReactNode }) {
  const [counts, setCounts] = useState<NavCounts>({ review: null, reports: null, drafts: null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    const head = { count: "exact" as const, head: true };
    Promise.all([
      db.from("incidents").select("id", head).eq("publication_status", "pending_review"),
      db.from("source_items").select("id", head).in("status", ["failed", "needs_llm"]),
      db.from("briefings").select("id", head).eq("status", "draft"),
    ]).then(([r, s, b]) => {
      if (live) setCounts({ review: r.count ?? null, reports: s.count ?? null, drafts: b.count ?? null });
    });
    return () => {
      live = false;
    };
  }, [db, tick]);

  const value = useMemo<AdminContext>(() => {
    const token = async () => (await db.auth.getSession()).data.session?.access_token ?? session.access_token;
    return {
      db,
      userId: session.user.id,
      email: session.user.email ?? null,
      role,
      counts,
      reloadCounts: () => setTick((t) => t + 1),
      invoke: async (fn, body = {}) => {
        try {
          const res = await fetch(`${SUPABASE_URL}/functions/v1/${fn}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}`, apikey: SUPABASE_ANON_KEY },
            body: JSON.stringify(body),
          });
          const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
          const message = res.ok
            ? null
            : typeof data?.error === "string"
              ? data.error
              : res.status === 404
                ? `The "${fn}" Edge Function is not deployed (see the README: supabase functions deploy ${fn}).`
                : `The "${fn}" function returned HTTP ${res.status}.`;
          return { ok: res.ok, status: res.status, data, message };
        } catch {
          return {
            ok: false,
            status: 0,
            data: null,
            message: `Could not reach the "${fn}" Edge Function. Check that it is deployed and that the Supabase URL is correct.`,
          };
        }
      },
      refreshPublic: async () => {
        try {
          const res = await fetch("/api/revalidate", { method: "POST", headers: { Authorization: `Bearer ${await token()}` } });
          return res.ok;
        } catch {
          return false;
        }
      },
    };
  }, [db, session, role, counts]);

  return (
    <Ctx.Provider value={value}>
      <AdminNav />
      <div className="mt-10">{children}</div>
    </Ctx.Provider>
  );
}

const NAV: { href: string; label: string; count?: keyof NavCounts }[] = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/review", label: "Review queue", count: "review" },
  { href: "/admin/incidents", label: "Records" },
  { href: "/admin/reports", label: "Reports", count: "reports" },
  { href: "/admin/sources", label: "Sources" },
  { href: "/admin/briefings", label: "Briefings", count: "drafts" },
];

function AdminNav() {
  const { db, email, counts } = useAdmin();
  const pathname = usePathname();
  return (
    <div className="border-b border-rule">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="label text-accent">Editorial dashboard</p>
        <p className="flex items-baseline gap-4 text-[0.8125rem] text-muted-strong">
          <span className="truncate">{email}</span>
          <button className="link" onClick={() => db.auth.signOut()}>
            Sign out
          </button>
        </p>
      </div>
      <nav aria-label="Administration" className="-mb-px mt-5 flex gap-6 overflow-x-auto">
        {NAV.map((item) => {
          const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
          const n = item.count ? counts[item.count] : null;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex shrink-0 items-baseline gap-2 border-b-2 pb-3 text-sm ${
                active ? "border-accent text-ink" : "border-transparent text-muted-strong hover:text-ink"
              }`}
            >
              {item.label}
              {n ? <span className="mono text-[0.6875rem] text-accent">{n}</span> : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function SignIn({ db }: { db: SupabaseClient }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Panel title="Editor sign-in">
      <p className="text-muted-strong">The dashboard is for Cyberattacks.fyi editors. Accounts are created in Supabase Auth.</p>
      <form
        className="mt-8 grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
          setBusy(false);
          if (error) setError(error.message);
        }}
      >
        <label className="grid gap-1.5">
          <span className="label text-muted-strong">Email</span>
          <input className="field" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="grid gap-1.5">
          <span className="label text-muted-strong">Password</span>
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-accent">
            {error}
          </p>
        )}
        <div>
          <button className="btn" type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </div>
      </form>
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-16">
      <p className="label text-accent">Editorial dashboard</p>
      <h1 className="mt-3 text-3xl tracking-tight">{title}</h1>
      <div className="mt-4 text-sm leading-relaxed">{children}</div>
    </div>
  );
}
