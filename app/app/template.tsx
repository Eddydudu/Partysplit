"use client";

// A template re-mounts on every navigation (unlike a layout), so wrapping the
// app here makes the `route-in` animation replay on each page transition.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="route-transition flex flex-1 flex-col">{children}</div>;
}
