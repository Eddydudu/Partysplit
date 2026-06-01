"use client";

import { useMemo, useState } from "react";
import { supabase, type Participant, type Expense } from "@/lib/supabase";
import { CURRENCIES, currencyByCode, getExchangeRate } from "@/lib/currency";

export function ExpenseForm({
  sessionId,
  baseCurrency,
  participants,
  expense,
  onSaved,
  onCancel,
}: {
  sessionId: string;
  baseCurrency: string;
  participants: Participant[];
  /** Pass an existing expense to edit it; omit to create a new one. */
  expense?: Expense;
  onSaved: (expense: Expense) => void;
  onCancel?: () => void;
}) {
  const isEditing = Boolean(expense);

  const [description, setDescription] = useState(expense?.description ?? "");
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [currency, setCurrency] = useState(expense?.currency ?? baseCurrency);
  const [payerId, setPayerId] = useState(expense?.payer_id ?? participants[0]?.id ?? "");
  // Track who's been turned OFF so people added later are included by default.
  // When editing, start from the expense's existing split.
  const [deselected, setDeselected] = useState<Set<string>>(() =>
    expense
      ? new Set(
          participants
            .filter((p) => !expense.participant_ids.includes(p.id))
            .map((p) => p.id),
        )
      : new Set(),
  );
  const [manualRate, setManualRate] = useState("");
  const [needManualRate, setNeedManualRate] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    // Editing without changing the currency? Keep the rate captured at log time
    // (and any manually-entered rate) instead of silently refetching.
    if (isEditing && expense && currency === expense.currency) {
      return expense.exchange_rate;
    }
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

    const payload = {
      session_id: sessionId,
      payer_id: effectivePayer,
      description: description.trim() || null,
      amount: numericAmount,
      currency,
      exchange_rate: rate,
      participant_ids: selectedIds,
    };

    const query = isEditing
      ? supabase.from("expenses").update(payload).eq("id", expense!.id)
      : supabase.from("expenses").insert(payload);

    const { data, error } = await query.select().single();

    if (error || !data) {
      setError(`Couldn't ${isEditing ? "save" : "log"} that expense. Try again.`);
      setPending(false);
      return;
    }

    onSaved(data as Expense);
    if (isEditing) {
      onCancel?.();
      return;
    }
    // Reset the per-expense fields; keep payer + currency for fast entry.
    setDescription("");
    setAmount("");
    setManualRate("");
    setNeedManualRate(false);
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="card p-6">
      <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-wider text-muted">
        {isEditing ? "Edit expense" : "Log an expense"}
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
        Split between{" "}
        <span className="normal-case text-[11px] tracking-normal">
          (tap to exclude · {selectedIds.length} sharing)
        </span>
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
                textDecoration: on ? "none" : "line-through",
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

      <div className="flex gap-2">
        {isEditing && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-line px-5 py-3.5 font-display text-sm font-bold uppercase tracking-wide text-muted transition hover:text-text"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={!valid || pending}
          className="flex-1 rounded-xl border border-line py-3.5 font-display text-sm font-extrabold uppercase tracking-wider transition hover:ring-glow-lime disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Saving…" : isEditing ? "Save changes" : "Add expense"}
        </button>
      </div>
    </form>
  );
}
