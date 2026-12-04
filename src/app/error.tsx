"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="container-page pt-20">
      <p className="label text-accent">Something went wrong</p>
      <h1 className="mt-3 text-headline font-medium uppercase">Could not load this page</h1>
      <p className="mt-4 max-w-xl text-lg text-muted-strong">
        The database did not respond as expected. This is usually temporary.
        {error.digest && <span className="mono block text-sm">Reference: {error.digest}</span>}
      </p>
      <div className="mt-8 flex gap-3">
        <button type="button" className="btn" onClick={reset}>Try again</button>
        <Link href="/" className="btn btn-quiet">Home</Link>
      </div>
    </div>
  );
}
