"use client";

import { useEffect, useId, useRef, useState } from "react";

interface HubSpotForms {
  forms: { create: (options: Record<string, unknown>) => void };
}
declare global {
  interface Window {
    hbspt?: HubSpotForms;
  }
}

const SCRIPT = "https://js.hsforms.net/forms/embed/v2.js";
let loading: Promise<HubSpotForms> | null = null;

/** Loads HubSpot's form script once per page view. */
function loadHubSpot(): Promise<HubSpotForms> {
  loading ??= new Promise<HubSpotForms>((resolve, reject) => {
    if (window.hbspt) return resolve(window.hbspt);
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.charset = "utf-8";
    s.async = true;
    s.onload = () => (window.hbspt ? resolve(window.hbspt) : reject(new Error("HubSpot forms did not start")));
    s.onerror = () => reject(new Error("HubSpot forms script did not load"));
    document.head.appendChild(s);
  }).catch((err) => {
    loading = null; // allow a retry on the next mount
    throw err;
  });
  return loading;
}

/**
 * A HubSpot form rendered with the site's own styles (globals.css, .hs-embed).
 * If the script is blocked or fails, a link to the same form on HubSpot's page is shown.
 */
export function HubSpotForm({
  portalId,
  formId,
  region,
  fallbackUrl,
  fallbackLabel,
  inline = false,
}: {
  portalId: string;
  formId: string;
  region: string;
  fallbackUrl: string;
  fallbackLabel: string;
  /** Email field and button on one line, consent below. */
  inline?: boolean;
}) {
  const target = `hs-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    loadHubSpot()
      .then((hs) => {
        const el = ref.current;
        if (!live || !el || el.dataset.created) return;
        el.dataset.created = "1";
        // css: "" drops HubSpot's own stylesheet so the form matches the site.
        hs.forms.create({ portalId, formId, region, target: `#${target}`, css: "" });
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [portalId, formId, region, target]);

  return (
    <>
      <div id={target} ref={ref} className={inline ? "hs-embed hs-embed-inline" : "hs-embed"} />
      {failed && (
        <p className="text-sm">
          <a href={fallbackUrl} className="link" target="_blank" rel="noopener noreferrer">
            {fallbackLabel}
          </a>
        </p>
      )}
    </>
  );
}
