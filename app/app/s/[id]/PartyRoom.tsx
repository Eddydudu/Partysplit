"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase, type Session, type Participant, type Expense } from "@/lib/supabase";
import { currencyByCode, formatMoney } from "@/lib/currency";
import { Wordmark } from "@/app/components/Wordmark";
import { AddExpense } from "./AddExpense";

export function PartyRoom({ sessionId }: { sessionId: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [newName, setNewName] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [{ data: s }, { data: ps }, { data: es }] = await Promise.all([
        supabase.from("sessions").select().eq("id", sessionId).maybeSingle(),
        supabase.from("participants").select().eq("session_id", sessionId).order("created_at"),
        supabase.from("expenses").select().eq("session_id", sessionId).order("created_at"),
      ]);
      if (!active) return;
      if (!s) {
        setNotFound(true);
      } else {
        setSession(s as Session);
        setParticipants((ps as Participant[]) ?? []);
        setExpenses((es as Expense[]) ?? []);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [sessionId]);

  async function addParticipant(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setNewName("");
    const { data } = await supabase
      .from("participants")
      .insert({ session_id: sessionId, name })
      .select()
      .single();
    if (data) setParticipants((prev) => [...prev, data as Participant]);
  }

  async function copyLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  if (loading) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <p className="font-mono animate-pulse text-muted">loading the party…</p>
      </main>
    );
  }

  if (notFound || !session) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="font-display text-2xl font-bold">This party doesn&apos;t exist 👻</p>
        <Link href="/" className="text-glow" style={{ color: "var(--color-cyan)" }}>
          Start a new one →
        </Link>
      </main>
    );
  }

  const base = session.base_currency;
  const baseTotal = expenses.reduce((sum, e) => sum + e.amount * e.exchange_rate, 0);
  const canSettle = participants.length >= 2 && expenses.length >= 1;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-8 pb-28">
      {/* Header */}
      <header className="animate-rise mb-8 flex items-center justify-between gap-4">
        <Wordmark href="/" className="text-2xl" />
        <button
          onClick={copyLink}
          className="font-mono rounded-full border border-line px-4 py-2 text-xs uppercase tracking-wider text-muted transition hover:text-text hover:ring-glow-cyan"
        >
          {copied ? "copied ✓" : "share link"}
        </button>
      </header>

      <div className="animate-rise mb-8" style={{ animationDelay: "60ms" }}>
        <h1 className="font-display text-4xl font-extrabold leading-tight">{session.name}</h1>
        <p className="font-mono mt-2 text-sm text-muted">
          {formatMoney(baseTotal, base)} across {expenses.length}{" "}
          {expenses.length === 1 ? "expense" : "expenses"} · settling in {base}
        </p>
      </div>

      {/* Participants */}
      <section className="card animate-rise mb-6 p-6" style={{ animationDelay: "120ms" }}>
        <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-wider text-muted">
          Who&apos;s here
        </h2>
        <div className="mb-4 flex flex-wrap gap-2">
          {participants.length === 0 && (
            <p className="text-sm text-muted">Add everyone who&apos;s splitting tonight.</p>
          )}
          {participants.map((p, i) => {
            const accent = ["var(--color-magenta)", "var(--color-cyan)", "var(--color-lime)", "var(--color-violet)"][i % 4];
            return (
              <span
                key={p.id}
                className="rounded-full border px-3.5 py-1.5 text-sm font-medium"
                style={{ borderColor: accent, color: accent }}
              >
                {p.name}
              </span>
            );
          })}
        </div>
        <form onSubmit={addParticipant} className="flex gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={60}
            placeholder="Add a name…"
            className="min-w-0 flex-1 rounded-xl border border-line bg-[var(--color-surface-2)] px-4 py-3 text-text outline-none transition focus:ring-glow-magenta"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="rounded-xl border border-line px-5 font-display text-sm font-bold uppercase tracking-wide transition hover:ring-glow-magenta disabled:opacity-40"
          >
            Add
          </button>
        </form>
      </section>

      {/* Add expense */}
      {participants.length >= 1 && (
        <div className="animate-rise mb-6" style={{ animationDelay: "180ms" }}>
          <AddExpense
            sessionId={sessionId}
            baseCurrency={base}
            participants={participants}
            onAdded={(exp) => setExpenses((prev) => [...prev, exp])}
          />
        </div>
      )}

      {/* Expense list */}
      {expenses.length > 0 && (
        <section className="animate-rise space-y-2" style={{ animationDelay: "220ms" }}>
          <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wider text-muted">
            The damage
          </h2>
          {expenses.map((e) => {
            const payer = participants.find((p) => p.id === e.payer_id);
            const cur = currencyByCode(e.currency);
            const foreign = e.currency !== base;
            return (
              <div key={e.id} className="card flex items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {e.description || "Untitled expense"}
                  </p>
                  <p className="font-mono mt-0.5 text-xs text-muted">
                    {payer?.name ?? "someone"} paid · split {e.participant_ids.length} ways
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono font-bold" style={{ color: "var(--color-lime)" }}>
                    {cur.symbol}
                    {e.amount.toFixed(2)}
                  </p>
                  {foreign && (
                    <p className="font-mono text-[11px] text-muted">
                      ≈ {formatMoney(e.amount * e.exchange_rate, base)}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Sticky settle-up CTA */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-[color-mix(in_srgb,var(--color-bg)_80%,transparent)] px-5 py-4 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
          <p className="font-mono text-xs text-muted">
            {canSettle
              ? "Ready when you are."
              : "Need 2+ people and 1+ expense to settle."}
          </p>
          <Link
            href={canSettle ? `/s/${sessionId}/results` : "#"}
            aria-disabled={!canSettle}
            className={`rounded-xl px-6 py-3 font-display text-sm font-extrabold uppercase tracking-wider text-bg transition ${
              canSettle ? "active:scale-[0.99]" : "pointer-events-none opacity-40"
            }`}
            style={{
              background: "linear-gradient(100deg, var(--color-magenta), var(--color-violet))",
              boxShadow: canSettle ? "0 0 28px -6px var(--color-magenta)" : "none",
            }}
          >
            Settle up →
          </Link>
        </div>
      </div>
    </main>
  );
}
