"use client";

import { useEffect, useRef } from "react";

/**
 * Progressive enhancement for plain GET filter forms: submitting on change of
 * any <select> (the Apply button still works without JavaScript).
 */
export function AutoSubmit() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const onChange = (e: Event) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "SELECT" || (t as HTMLInputElement).type === "date") {
        // Reset to page 1 whenever a filter changes.
        const page = form.querySelector<HTMLInputElement>('input[name="page"]');
        if (page) page.disabled = true;
        form.requestSubmit();
      }
    };
    form.addEventListener("change", onChange);
    return () => form.removeEventListener("change", onChange);
  }, []);
  return <span ref={ref} hidden />;
}
