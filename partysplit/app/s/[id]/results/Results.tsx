"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase, type Session, type Participant, type Expense } from "@/lib/supabase";
import { formatMoney } from "@/lib/currency";
import {
  computeBalances,
  computeTransfers,
  assignTitles,
  type Title,
} from "@/lib/settlement";
import { Wordmark } from "@/app/components/Wordmark";
import { BackButton } from "@/app/components/BackButton";

export function Results({ sessionId }: { sessionId: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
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
      setSession((s as Session) ?? null);
      setParticipants((ps as Participant[]) ?? []);
      setExpenses((es as Expense[]) ?? []);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [sessionId]);

  // Keep the tally live if someone edits in the room while results are open.
  useEffect(() => {
    const refetch = async () => {
      const [{ data: ps }, { data: es }] = await Promise.all([
        supabase.from("participants").select().eq("session_id", sessionId).order("created_at"),
        supabase.from("expenses").select().eq("session_id", sessionId).order("created_at"),
      ]);
      setParticipants((ps as Participant[]) ?? []);
      setExpenses((es as Expense[]) ?? []);
    };
    const channel = supabase
      .channel(`results:${sessionId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "participants", filter: `session_id=eq.${sessionId}` }, refetch)
      .on("postgres_changes", { event: "*", schema: "public", table: "expenses", filter: `session_id=eq.${sessionId}` }, refetch)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [sessionId]);

  const { balances, transfers, titles, base } = useMemo(() => {
    const base = session?.base_currency ?? "USD";
    const pInput = participants.map((p) => ({ id: p.id, name: p.name }));
    const eInput = expenses.map((e) => ({
      id: e.id,
      payerId: e.payer_id,
      amount: e.amount,
      exchangeRate: e.exchange_rate,
      participantIds: e.participant_ids,
    }));
    const balances = computeBalances(pInput, eInput);
    return {
      base,
      balances,
      transfers: computeTransfers(balances),
      titles: assignTitles(balances, eInput, pInput),
    };
  }, [session, participants, expenses]);

  const byKey = useMemo(
    () => Object.fromEntries(titles.map((t) => [t.key, t])) as Record<string, Title>,
    [titles],
  );

  async function copySummary() {
    const lines = [`🎉 ${session?.name ?? "Party"} — settled with Party Split`, ""];
    if (transfers.length === 0) {
      lines.push("✨ All square — nobody owes anybody!");
    } else {
      for (const t of transfers) {
        lines.push(`💸 ${t.fromName} → ${t.toName}: ${formatMoney(t.amount, base)}`);
      }
    }
    lines.push("");
    for (const t of titles) lines.push(`${t.emoji} ${t.label}: ${t.name}`);
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (loading) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <p className="font-mono animate-pulse text-muted">tallying the chaos…</p>
      </main>
    );
  }

  const hero = byKey.hero;
  const loser = byKey.loser;
  const sideQuests = titles.filter((t) => t.key !== "hero" && t.key !== "loser");

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-8">
      <header className="animate-rise mb-8 flex items-center justify-between gap-4">
        <Wordmark href="/" className="text-2xl" />
        <BackButton
          fallback={`/s/${sessionId}`}
          className="font-mono rounded-full border border-line px-4 py-2 text-xs uppercase tracking-wider text-muted transition hover:text-text"
        >
          ← back
        </BackButton>
      </header>

      <div className="animate-rise mb-8 text-center" style={{ animationDelay: "60ms" }}>
        <p className="font-mono mb-2 text-xs uppercase tracking-[0.4em] text-muted">
          the final tally
        </p>
        <h1 className="font-display text-4xl font-extrabold leading-tight">
          {session?.name ?? "Party"}
        </h1>
      </div>

      {/* Hero + Loser spotlights */}
      {(hero || loser) && (
        <section className="animate-rise mb-6 grid gap-4 sm:grid-cols-2" style={{ animationDelay: "120ms" }}>
          {hero && <Spotlight title={hero} accent="var(--color-lime)" />}
          {loser && <Spotlight title={loser} accent="var(--color-magenta)" />}
        </section>
      )}

      {/* Side-quest titles */}
      {sideQuests.length > 0 && (
        <section className="animate-rise mb-8 grid gap-3 sm:grid-cols-2" style={{ animationDelay: "180ms" }}>
          {sideQuests.map((t) => (
            <div key={t.key} className="card flex items-center gap-3 px-4 py-3.5">
              <span className="text-2xl">{t.emoji}</span>
              <div className="min-w-0">
                <p className="font-display text-xs font-bold uppercase tracking-wider text-muted">
                  {t.label}
                </p>
                <p className="truncate font-medium">{t.name}</p>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Settlement */}
      <section className="animate-rise mb-8" style={{ animationDelay: "220ms" }}>
        <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wider text-muted">
          Who pays who
        </h2>
        {transfers.length === 0 ? (
          <div className="card px-5 py-8 text-center">
            <p className="text-3xl">✨</p>
            <p className="mt-2 font-display text-xl font-bold">All square!</p>
            <p className="mt-1 text-sm text-muted">Nobody owes anybody. Rare. Respect.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {transfers.map((t, i) => (
              <div key={i} className="card flex items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-2 font-medium">
                  <span style={{ color: "var(--color-magenta)" }}>{t.fromName}</span>
                  <span className="text-muted">→</span>
                  <span style={{ color: "var(--color-cyan)" }}>{t.toName}</span>
                </div>
                <span className="font-mono font-bold" style={{ color: "var(--color-lime)" }}>
                  {formatMoney(t.amount, base)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Full balance breakdown */}
      <section className="animate-rise mb-8" style={{ animationDelay: "260ms" }}>
        <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wider text-muted">
          The receipts
        </h2>
        <div className="card divide-y divide-[var(--color-line)]">
          {balances.map((b) => (
            <div key={b.participantId} className="flex items-center justify-between px-5 py-3">
              <span className="font-medium">{b.name}</span>
              <span
                className="font-mono text-sm"
                style={{
                  color:
                    b.net > 0
                      ? "var(--color-lime)"
                      : b.net < 0
                        ? "var(--color-magenta)"
                        : "var(--color-muted)",
                }}
              >
                {b.net > 0 ? "+" : ""}
                {formatMoney(b.net, base)}
              </span>
            </div>
          ))}
        </div>
      </section>

      <button
        onClick={copySummary}
        className="animate-rise w-full rounded-xl px-6 py-4 font-display text-base font-extrabold uppercase tracking-wider text-bg transition active:scale-[0.99]"
        style={{
          animationDelay: "300ms",
          background: "linear-gradient(100deg, var(--color-cyan), var(--color-lime))",
          boxShadow: "0 0 30px -6px var(--color-cyan)",
        }}
      >
        {copied ? "Copied to clipboard ✓" : "Copy summary for the group chat"}
      </button>
    </main>
  );
}

function Spotlight({ title, accent }: { title: Title; accent: string }) {
  return (
    <div className="card relative overflow-hidden p-6" style={{ boxShadow: `0 0 30px -12px ${accent}` }}>
      <div
        className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-30 blur-2xl"
        style={{ background: accent }}
      />
      <div className="text-5xl">{title.emoji}</div>
      <p className="font-display mt-3 text-xs font-bold uppercase tracking-[0.3em]" style={{ color: accent }}>
        {title.label}
      </p>
      <p className="font-display text-2xl font-extrabold">{title.name}</p>
      <p className="mt-1 text-sm text-muted">{title.blurb}</p>
    </div>
  );
}
