"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ReactNode } from "react";

// Heavy, client-only visualisations are split into their own chunks and only
// load when they are about to scroll into view.
const Placeholder = ({ h }: { h: number }) => <div style={{ minHeight: h }} aria-hidden="true" />;

const AttacksByDay = dynamic(() => import("./AttacksByDay").then((m) => m.AttacksByDay), {
  ssr: false,
  loading: () => <Placeholder h={480} />,
});
const WorldMap = dynamic(() => import("../WorldMap").then((m) => m.WorldMap), { ssr: false, loading: () => <Placeholder h={420} /> });
const Trends = dynamic(() => import("../Trends").then((m) => m.Trends), { ssr: false, loading: () => <Placeholder h={560} /> });

function WhenVisible({ children, minHeight }: { children: ReactNode; minHeight: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) {
      setShow(true);
      return;
    }
    const io = new IntersectionObserver((items) => {
      if (items.some((i) => i.isIntersecting)) {
        setShow(true);
        io.disconnect();
      }
    }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} style={show ? undefined : { minHeight }}>{show ? children : null}</div>;
}

export const LazyAttacksByDay = () => (
  <WhenVisible minHeight={480}>
    <AttacksByDay />
  </WhenVisible>
);
export const LazyMap = () => (
  <WhenVisible minHeight={420}>
    <WorldMap />
  </WhenVisible>
);
export const LazyTrends = () => (
  <WhenVisible minHeight={560}>
    <Trends />
  </WhenVisible>
);
