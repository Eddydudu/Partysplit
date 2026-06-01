"use client";

import { useMemo, useState } from "react";
import { supabase, type Participant, type Expense } from "@/lib/supabase";
import { CURRENCIES, currencyByCode, getExchangeRate } from "@/lib/currency";

export function AddExpense({
  sessionId,
  baseCurrency,
  participants,
  onAdded,
}: {
  sessionId: string;
  baseCurrency: string;
  participants: Participant[];
  onAdded: (expense: Expense) => void;
}) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(baseCurrency);
  const [payerId, setPayerId] = useState(participants[0]?.id ?? "");
  // Track who's been turned OFF rather than who's on, so anyone added later is
  // included in the split by default — no syncing effect needed.
  const [deselected, setDeselected] = useState<Set<string>>(() => new Set());
  const [manualRate, setManualRate] = useState("");
  const [needManualRate, setNeedManualRate] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Derive the effective values during render so they never go stale against
  // the participants prop.
  const effectivePayer = participants.some((p) => p.id === payerId)
    ? payerId
    : (participants[0]?.id ?? "");
  const selectedIds = participants
    .filter((p) => !deselected.has(p.id))
    .map((p) => p.id);

  const isForeign = currency !== baseCurrency;
  const numericAmount = Number(amount);
  const valid =
    Boolean(effectivePayer) &&
    selectedIds.length >= 1 &&
    Number.isFinite(numericAmount) &&
    numericAmount > 0;

  const baseSymbol = useMemo(() => currencyByCode(baseCurrency).symbol, [baseCurrency]);

  function toggle(id: string) {
    setDeselected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function resolveRate(): Promise<number | null> {
    if (!isForeign) return 1;
    // If we already asked for a manual rate, honor it.
    if (needManualRate) {
      const r = Number(manualRate);
      if (!Number.isFinite(r) || r <= 0) {
        setError(`Enter how much 1 ${currency} is worth in ${baseCurrency}.`);
        return null;
      }
      return r;
    }
    try {
      return await getExchangeRate(currency, baseCurrency);
    } catch {
      // Live lookup failed — fall back to manual entry on the next submit.
      setNeedManualRate(true);
      setError(`Couldn't fetch the ${currency}→${baseCurrency} rate. Enter it manually.`);
      return null;
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || pending) return;
    setPending(true);
    setError(null);

    const rate = await resolveRate();
    if (rate === null) {
      setPending(false);
      return;
    }

    const { data, error } = await supabase
      .from("expenses")
      .insert({
        session_id: sessionId,
        payer_id: effectivePayer,
        description: description.trim() || null,
        amount: numericAmount,
        currency,
        exchange_rate: rate,
        participant_ids: selectedIds,
      })
      .select()
      .single();

    if (error || !data) {
      setError("Couldn't log that expense. Try again.");
      setPending(false);
      return;
    }

    onAdded(data as Expense);
    // Reset the parts that change per-expense; keep payer + currency for speed.
    setDescription("");
    setAmount("");
    setManualRate("");
    setNeedManualRate(false);
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="card p-6">
      <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-wider text-muted">
        Log an expense
      </h2>

      <input
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="What was it? (tacos, uber, bottle service…)"
        className="mb-3 w-full rounded-xl border border-line bg-[var(--color-surface-2)] px-4 py-3 text-text outline-none transition focus:ring-glow-cyan"
      />

      <div className="mb-3 flex gap-2">
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          className="font-mono min-w-0 flex-1 rounded-xl border border-line bg-[var(--color-surface-2)] px-4 py-3 text-lg text-text outline-none transition focus:ring-glow-lime"
        />
        <select
          value={currency}
          onChange={(e) => {
            setCurrency(e.target.value);
            setNeedManualRate(false);
            setError(null);
          }}
          className="appearance-none rounded-xl border border-line bg-[var(--color-surface-2)] px-3 py-3 text-text outline-none transition focus:ring-glow-lime"
        >
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code} className="bg-[var(--color-surface-2)]">
              {c.code}
            </option>
          ))}
        </select>
      </div>

      {needManualRate && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-line bg-[var(--color-surface-2)] px-4 py-3">
          <span className="font-mono text-sm text-muted">1 {currency} =</span>
          <input
            inputMode="decimal"
            value={manualRate}
            onChange={(e) => setManualRate(e.target.value)}
            placeholder="rate"
            className="font-mono w-24 rounded-lg border border-line bg-bg px-2 py-1.5 text-text outline-none focus:ring-glow-lime"
          />
          <span className="font-mono text-sm text-muted">
            {baseSymbol} {baseCurrency}
          </span>
        </div>
      )}

      <label className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-muted">
        Paid by
      </label>
      <select
        value={effectivePayer}
        onChange={(e) => setPayerId(e.target.value)}
        className="mb-4 w-full appearance-none rounded-xl border border-line bg-[var(--color-surface-2)] px-4 py-3 text-text outline-none transition focus:ring-glow-magenta"
      >
        {participants.map((p) => (
          <option key={p.id} value={p.id} className="bg-[var(--color-surface-2)]">
            {p.name}
          </option>
        ))}
      </select>

      <label className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-muted">
        Split between
      </label>
      <div className="mb-5 flex flex-wrap gap-2">
        {participants.map((p) => {
          const on = !deselected.has(p.id);
          return (
            <button
              type="button"
              key={p.id}
              onClick={() => toggle(p.id)}
              className="rounded-full border px-3.5 py-1.5 text-sm font-medium transition"
              style={{
                borderColor: on ? "var(--color-cyan)" : "var(--color-line)",
                color: on ? "var(--color-cyan)" : "var(--color-muted)",
                boxShadow: on ? "0 0 16px -6px var(--color-cyan)" : "none",
              }}
            >
              {on ? "✓ " : ""}
              {p.name}
            </button>
          );
        })}
      </div>

      {error && (
        <p className="mb-3 text-sm" style={{ color: "var(--color-magenta)" }}>
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={!valid || pending}
        className="w-full rounded-xl border border-line py-3.5 font-display text-sm font-extrabold uppercase tracking-wider transition hover:ring-glow-lime disabled:cursor-not-allowed disabled:opacity-40"
      >
        {pending ? "Logging…" : "Add expense"}
      </button>
    </form>
  );
}
