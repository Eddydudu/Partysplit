"use client";

import { useRouter } from "next/navigation";

/**
 * Goes back to the actual previous page via browser history, falling back to a
 * known route when there's no history (e.g. the link was opened cold).
 */
export function BackButton({
  fallback,
  className = "",
  children,
}: {
  fallback: string;
  className?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();

  function goBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(fallback);
    }
  }

  return (
    <button type="button" onClick={goBack} className={className}>
      {children}
    </button>
  );
}
