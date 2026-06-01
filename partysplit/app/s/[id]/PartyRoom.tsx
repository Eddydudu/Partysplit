"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase, type Session, type Participant, type Expense } from "@/lib/supabase";
import { currencyByCode, formatMoney } from "@/lib/currency";
import { Wordmark } from "@/app/components/Wordmark";
import { BackButton } from "@/app/components/BackButton";
import { ExpenseForm } from "./ExpenseForm";

// --- Idempotent list helpers (shared by optimistic updates + realtime) ----

type Row = { id: string; created_at: string };

function byCreated(a: Row, b: Row) {
  return a.created_at.localeCompare(b.created_at);
}
function upsert<T extends Row>(list: T[], row: T): T[] {
  const i = list.findIndex((x) => x.id === row.id);
  if (i === -1) return [...list, row].sort(byCreated);
  const copy = list.slice();
  copy[i] = row;
  return copy;
}
function removeById<T extends Row>(list: T[], id: string): T[] {
  return list.filter((x) => x.id !== id);
}

export function PartyRoom({ sessionId }: { sessionId: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [newName, setNewName] = useState("");
  const [copied, setCopied] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [lastTouchedId, setLastTouchedId] = useState<string | null>(null);

  // Initial load.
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

  // Realtime: keep everyone in the session in sync without refreshing.
  useEffect(() => {
    const channel = supabase
      .channel(`room:${sessionId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "participants", filter: `session_id=eq.${sessionId}` },
        (payload) => {
          if (payload.eventType === "DELETE") {
            setParticipants((prev) => removeById(prev, (payload.old as { id: string }).id));
          } else {
            setParticipants((prev) => upsert(prev, payload.new as Participant));
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "expenses", filter: `session_id=eq.${sessionId}` },
        (payload) => {
          if (payload.eventType === "DELETE") {
            setExpenses((prev) => removeById(prev, (payload.old as { id: string }).id));
          } else {
            const row = payload.new as Expense;
            setExpenses((prev) => upsert(prev, row));
            if (payload.eventType === "INSERT") setLastTouchedId(row.id);
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [sessionId]);

  async function reload() {
    const [{ data: ps }, { data: es }] = await Promise.all([
      supabase.from("participants").select().eq("session_id", sessionId).order("created_at"),
      supabase.from("expenses").select().eq("session_id", sessionId).order("created_at"),
    ]);
    setParticipants((ps as Participant[]) ?? []);
    setExpenses((es as Expense[]) ?? []);
  }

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
    if (data) setParticipants((prev) => upsert(prev, data as Participant));
  }

  async function removeParticipant(p: Participant) {
    if (
      !window.confirm(
        `Remove ${p.name}? Expenses they paid for will be deleted, and they'll be dropped from other splits.`,
      )
    ) {
      return;
    }
    setParticipants((prev) => removeById(prev, p.id));
    const { error } = await supabase.rpc("remove_participant", { p_id: p.id });
    // Resync expenses (the RPC rewrites splits / deletes rows) whether or not
    // realtime is enabled on this project.
    await reload();
    if (error) console.error("remove_participant failed:", error.message);
  }

  async function deleteExpense(id: string) {
    if (!window.confirm("Delete this expense?")) return;
    setExpenses((prev) => removeById(prev, id));
    if (editingId === id) setEditingId(null);
    await supabase.from("expenses").delete().eq("id", id);
  }

  function handleSaved(exp: Expense) {
    setExpenses((prev) => upsert(prev, exp));
    setLastTouchedId(exp.id);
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
        <div className="flex items-center gap-3">
          <BackButton
            fallback="/"
            className="font-mono rounded-full border border-line px-3 py-2 text-xs uppercase tracking-wider text-muted transition hover:text-text hover:ring-glow-cyan"
          >
            ←
          </BackButton>
          <Wordmark href="/" className="text-2xl" />
        </div>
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
                className="flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium"
                style={{ borderColor: accent, color: accent }}
              >
                {p.name}
                <button
                  type="button"
                  onClick={() => removeParticipant(p)}
                  aria-label={`Remove ${p.name}`}
                  className="-mr-1 grid h-4 w-4 place-items-center rounded-full text-xs opacity-60 transition hover:opacity-100"
                >
                  ×
                </button>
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
          <ExpenseForm
            sessionId={sessionId}
            baseCurrency={base}
            participants={participants}
            onSaved={handleSaved}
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
            if (editingId === e.id) {
              return (
                <ExpenseForm
                  key={e.id}
                  sessionId={sessionId}
                  baseCurrency={base}
                  participants={participants}
                  expense={e}
                  onSaved={handleSaved}
                  onCancel={() => setEditingId(null)}
                />
              );
            }
            const payer = participants.find((p) => p.id === e.payer_id);
            const cur = currencyByCode(e.currency);
            const foreign = e.currency !== base;
            return (
              <div
                key={e.id}
                className={`card flex items-center justify-between gap-4 px-5 py-4 ${
                  e.id === lastTouchedId ? "animate-pop" : ""
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{e.description || "Untitled expense"}</p>
                  <p className="font-mono mt-0.5 text-xs text-muted">
                    {payer?.name ?? "someone"} paid · split {e.participant_ids.length} ways
                  </p>
                  <div className="mt-1.5 flex gap-3">
                    <button
                      onClick={() => setEditingId(e.id)}
                      className="font-mono text-[11px] uppercase tracking-wider text-muted transition hover:text-cyan"
                      style={{ color: "var(--color-muted)" }}
                    >
                      edit
                    </button>
                    <button
                      onClick={() => deleteExpense(e.id)}
                      className="font-mono text-[11px] uppercase tracking-wider transition hover:opacity-100"
                      style={{ color: "var(--color-magenta)", opacity: 0.7 }}
                    >
                      delete
                    </button>
                  </div>
                </div>
                <div className="shrink-0 text-right">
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
            {canSettle ? "Ready when you are." : "Need 2+ people and 1+ expense to settle."}
          </p>
          <Link
            href={canSettle ? `/s/${sessionId}/results` : "#"}
            aria-disabled={!canSettle}
            className={`rounded-xl px-6 py-3 font-display text-sm font-extrabold uppercase tracking-wider text-bg transition ${
              canSettle ? "animate-ready active:scale-[0.99]" : "pointer-events-none opacity-40"
            }`}
            style={{
              background: "linear-gradient(100deg, var(--color-magenta), var(--color-violet))",
            }}
          >
            Settle up →
          </Link>
        </div>
      </div>
    </main>
  );
}
