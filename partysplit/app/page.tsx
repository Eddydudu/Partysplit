"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { CURRENCIES } from "@/lib/currency";
import { Wordmark } from "@/app/components/Wordmark";

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startParty(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || pending) return;

    setPending(true);
    setError(null);
    const { data, error } = await supabase
      .from("sessions")
      .insert({ name: trimmed, base_currency: currency })
      .select()
      .single();

    if (error || !data) {
      setError("Couldn't start the party. Check your connection and try again.");
      setPending(false);
      return;
    }
    router.push(`/s/${data.id}`);
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-lg">
        <div className="animate-rise mb-10 text-center" style={{ animationDelay: "40ms" }}>
          <p className="font-mono mb-5 text-xs uppercase tracking-[0.45em] text-cyan text-glow" style={{ color: "var(--color-cyan)" }}>
            who owes who · settled
          </p>
          <Wordmark className="justify-center text-5xl sm:text-6xl" />
          <p className="mx-auto mt-5 max-w-sm text-balance text-lg leading-7 text-muted">
            Split the bill, crown a <span style={{ color: "var(--color-lime)" }} className="text-glow">hero</span>,
            and roast a <span style={{ color: "var(--color-magenta)" }} className="text-glow">freeloader</span>.
          </p>
        </div>

        <form
          onSubmit={startParty}
          className="card animate-rise p-7 sm:p-8"
          style={{ animationDelay: "140ms" }}
        >
          <label className="mb-2 block font-display text-sm font-bold uppercase tracking-wider text-muted">
            Name the party
          </label>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="Sarah's bday rager"
            className="w-full rounded-xl border border-line bg-[var(--color-surface-2)] px-4 py-3.5 text-lg text-text outline-none transition focus:ring-glow-magenta"
          />

          <label className="mb-2 mt-6 block font-display text-sm font-bold uppercase tracking-wider text-muted">
            Settle up in
          </label>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="w-full appearance-none rounded-xl border border-line bg-[var(--color-surface-2)] px-4 py-3.5 text-lg text-text outline-none transition focus:ring-glow-cyan"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code} className="bg-[var(--color-surface-2)]">
                {c.symbol} {c.code} — {c.name}
              </option>
            ))}
          </select>

          {error && (
            <p className="mt-5 text-sm" style={{ color: "var(--color-magenta)" }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!name.trim() || pending}
            className="mt-7 w-full rounded-xl px-6 py-4 font-display text-lg font-extrabold uppercase tracking-wider text-bg transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              background:
                "linear-gradient(100deg, var(--color-lime), var(--color-cyan))",
              boxShadow: "0 0 32px -6px var(--color-cyan)",
            }}
          >
            {pending ? "Starting…" : "Start the party →"}
          </button>
        </form>

        <p className="animate-rise mt-6 text-center text-sm text-muted" style={{ animationDelay: "240ms" }}>
          No signup. No app. Just a link you drop in the group chat.
        </p>
      </div>
    </main>
  );
}
