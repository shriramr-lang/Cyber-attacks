"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatDateTime } from "@/lib/format";

/** Loads data on mount and whenever `deps` change; `reload()` re-runs it. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let live = true;
    setLoading(true);
    loadRef
      .current()
      .then((d) => {
        if (!live) return;
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload, setData };
}

/** Throws the Supabase error so useLoad/useAction can show it. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

/** Runs an async action with a pending flag and a result message. */
export function useAction() {
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const run = useCallback(async (key: string, fn: () => Promise<string | void>) => {
    setPending(key);
    setMessage(null);
    try {
      const text = await fn();
      if (text) setMessage({ kind: "ok", text });
      return true;
    } catch (e) {
      setMessage({ kind: "error", text: e instanceof Error ? e.message : String(e) });
      return false;
    } finally {
      setPending(null);
    }
  }, []);
  return { pending, message, setMessage, run };
}

export function PageHead({ title, children, actions }: { title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-6">
      <div className="max-w-3xl">
        <h1 className="text-3xl tracking-tight sm:text-4xl">{title}</h1>
        {children && <div className="mt-3 text-sm leading-relaxed text-muted-strong">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Notice({ message }: { message: { kind: "ok" | "error"; text: string } | null }) {
  if (!message) return null;
  return (
    <p
      role={message.kind === "error" ? "alert" : "status"}
      className={`mt-4 border-l-2 py-1 pl-3 text-sm ${message.kind === "error" ? "border-accent text-accent" : "border-ink text-ink"}`}
    >
      {message.text}
    </p>
  );
}

export function LoadError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="mt-6 border-l-2 border-accent py-1 pl-3 text-sm text-accent">
      Could not load data: {error}
    </p>
  );
}

const TONE: Record<string, string> = {
  running: "text-accent",
  succeeded: "text-ink",
  ok: "text-ink",
  published: "text-ink",
  partial: "text-accent",
  failed: "text-accent",
  error: "text-accent",
  rejected: "text-muted-strong",
  merged: "text-muted-strong",
  disabled: "text-muted-strong",
  never: "text-muted-strong",
  draft: "text-accent",
  pending_review: "text-accent",
  needs_llm: "text-accent",
  pending: "text-muted-strong",
  processing: "text-muted-strong",
  processed: "text-ink",
  skipped: "text-muted-strong",
};

/** Small mono status label with a dot. */
export function Status({ value, label }: { value: string; label?: string }) {
  const tone = TONE[value] ?? "text-muted-strong";
  return (
    <span className={`label inline-flex items-center gap-1.5 whitespace-nowrap ${tone}`}>
      <span aria-hidden="true" className={`inline-block size-1.5 rounded-full bg-current ${value === "running" ? "animate-pulse" : ""}`} />
      {label ?? value.replace(/_/g, " ")}
    </span>
  );
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export function When({ iso }: { iso: string | null | undefined }) {
  if (!iso) return <span className="text-muted-strong">—</span>;
  return (
    <time dateTime={iso} title={formatDateTime(iso)} className="mono whitespace-nowrap text-[0.8125rem]">
      {timeAgo(iso)}
    </time>
  );
}

export function duration(start: string, end: string | null): string {
  if (!end) return "—";
  const s = Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

export function Th({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <th className={`label py-2.5 pr-4 text-left font-normal text-muted-strong ${className}`}>{children}</th>;
}

export function Td({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <td className={`py-3 pr-4 align-top ${className}`}>{children}</td>;
}

export function Stat({ label, value, href, tone }: { label: string; value: React.ReactNode; href?: string; tone?: "accent" }) {
  const inner = (
    <>
      <span className="label text-muted-strong">{label}</span>
      <span className={`mono mt-2 block text-3xl ${tone === "accent" ? "text-accent" : ""}`}>{value}</span>
    </>
  );
  return href ? (
    <Link href={href} className="block border-t border-rule pt-3 hover:text-accent">
      {inner}
    </Link>
  ) : (
    <div className="border-t border-rule pt-3">{inner}</div>
  );
}
