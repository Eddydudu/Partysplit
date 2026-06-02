// Pure settlement + gamification logic for Party Split.
//
// Everything here is dependency-free and deterministic so it can be unit
// tested in isolation (see settlement.test.ts). All money is handled in the
// session's base currency — callers convert foreign amounts up front via the
// per-expense exchange_rate.

export type ParticipantInput = {
  id: string
  name: string
}

export type ExpenseInput = {
  id: string
  /** Participant who fronted the money. */
  payerId: string
  /** Amount in the expense's own currency. */
  amount: number
  /** Multiplier converting `amount` into the session base currency. */
  exchangeRate: number
  /** Participants the cost is split evenly across. */
  participantIds: string[]
}

export type Balance = {
  participantId: string
  name: string
  /** Total fronted, in base currency. */
  paid: number
  /** Total owed share, in base currency. */
  share: number
  /** paid - share. Positive = owed money, negative = owes money. */
  net: number
}

export type Transfer = {
  fromId: string
  fromName: string
  toId: string
  toName: string
  /** Amount to send, in base currency, rounded to cents. */
  amount: number
}

export type Title = {
  /** Stable identifier, e.g. "hero", "loser", "ghost". */
  key: string
  emoji: string
  /** Short crown text, e.g. "Hero". */
  label: string
  participantId: string
  name: string
  /** Playful one-liner shown under the title. */
  blurb: string
}

/** Round to whole cents, avoiding binary float drift (e.g. 0.1 + 0.2). */
const cents = (n: number) => Math.round(n * 100) / 100

const baseAmount = (e: ExpenseInput) => e.amount * e.exchangeRate

/**
 * Compute each participant's paid / share / net in the base currency.
 * Nets always sum to ~0 (subject to cent rounding).
 */
export function computeBalances(
  participants: ParticipantInput[],
  expenses: ExpenseInput[],
): Balance[] {
  const paid = new Map<string, number>()
  const share = new Map<string, number>()
  for (const p of participants) {
    paid.set(p.id, 0)
    share.set(p.id, 0)
  }

  for (const e of expenses) {
    const total = baseAmount(e)
    paid.set(e.payerId, (paid.get(e.payerId) ?? 0) + total)

    const splitCount = e.participantIds.length
    if (splitCount === 0) continue
    const perHead = total / splitCount
    for (const pid of e.participantIds) {
      share.set(pid, (share.get(pid) ?? 0) + perHead)
    }
  }

  return participants.map((p) => {
    const pPaid = cents(paid.get(p.id) ?? 0)
    const pShare = cents(share.get(p.id) ?? 0)
    return {
      participantId: p.id,
      name: p.name,
      paid: pPaid,
      share: pShare,
      net: cents(pPaid - pShare),
    }
  })
}

/**
 * Reduce balances to a minimal-ish set of "from pays to" transfers using a
 * greedy largest-creditor / largest-debtor match. Not provably optimal (that's
 * NP-hard), but produces few, intuitive transfers for party-sized groups.
 */
export function computeTransfers(balances: Balance[]): Transfer[] {
  const creditors = balances
    .filter((b) => b.net > 0)
    .map((b) => ({ id: b.participantId, name: b.name, amount: b.net }))
    .sort((a, b) => b.amount - a.amount)
  const debtors = balances
    .filter((b) => b.net < 0)
    .map((b) => ({ id: b.participantId, name: b.name, amount: -b.net }))
    .sort((a, b) => b.amount - a.amount)

  const transfers: Transfer[] = []
  let ci = 0
  let di = 0
  while (ci < creditors.length && di < debtors.length) {
    const creditor = creditors[ci]
    const debtor = debtors[di]
    const pay = cents(Math.min(creditor.amount, debtor.amount))

    if (pay > 0) {
      transfers.push({
        fromId: debtor.id,
        fromName: debtor.name,
        toId: creditor.id,
        toName: creditor.name,
        amount: pay,
      })
    }

    creditor.amount = cents(creditor.amount - pay)
    debtor.amount = cents(debtor.amount - pay)
    if (creditor.amount <= 0) ci++
    if (debtor.amount <= 0) di++
  }

  return transfers
}

// --- Gamification ---------------------------------------------------------

/** How many distinct expenses a participant fronted. */
const expensesPaidBy = (expenses: ExpenseInput[], id: string) =>
  expenses.filter((e) => e.payerId === id).length

/** Whether a participant appears in any expense at all (as payer or sharer). */
const isInvolved = (expenses: ExpenseInput[], id: string) =>
  expenses.some((e) => e.payerId === id || e.participantIds.includes(id))

/**
 * Assign gamified titles based on the numbers. Titles only appear when a
 * deserving recipient exists, so a perfectly-square session yields none of
 * the win/lose drama.
 */
export function assignTitles(
  balances: Balance[],
  expenses: ExpenseInput[],
  participants: ParticipantInput[],
): Title[] {
  const titles: Title[] = []
  if (balances.length === 0) return titles

  const push = (
    key: string,
    emoji: string,
    label: string,
    b: Balance | undefined,
    blurb: string,
  ) => {
    if (!b) return
    titles.push({ key, emoji, label, participantId: b.participantId, name: b.name, blurb })
  }

  const sortedByNet = [...balances].sort((a, b) => b.net - a.net)
  const top = sortedByNet[0]
  const bottom = sortedByNet[sortedByNet.length - 1]

  // Hero — carried the party, owed the most back.
  if (top && top.net > 0) {
    push('hero', '👑', 'Hero', top, `Carried the whole party and is owed $${top.net.toFixed(2)}.`)
  }

  // Loser — owes the most. Don't double-crown a single-person net.
  if (bottom && bottom.net < 0 && bottom.participantId !== top?.participantId) {
    push('loser', '💀', 'Loser', bottom, `Deepest in the hole at $${(-bottom.net).toFixed(2)}.`)
  }

  // Big Spender — biggest gross outlay.
  const bigSpender = [...balances].sort((a, b) => b.paid - a.paid)[0]
  if (bigSpender && bigSpender.paid > 0) {
    push('big_spender', '💸', 'Big Spender', bigSpender, `Threw down $${bigSpender.paid.toFixed(2)} total.`)
  }

  // Most Generous — fronted the most separate rounds.
  const generous = [...participants]
    .map((p) => ({ p, count: expensesPaidBy(expenses, p.id) }))
    .sort((a, b) => b.count - a.count)[0]
  if (generous && generous.count >= 2 && generous.p.id !== bigSpender?.participantId) {
    const b = balances.find((x) => x.participantId === generous.p.id)
    push('most_generous', '😇', 'Most Generous', b, `Covered ${generous.count} rounds without blinking.`)
  }

  // Freeloader — owes money but never paid for a single thing.
  const freeloader = [...balances]
    .filter((b) => b.paid === 0 && b.net < 0)
    .sort((a, b) => a.net - b.net)[0]
  if (freeloader && freeloader.participantId !== bottom?.participantId) {
    push('freeloader', '🥷', 'Freeloader', freeloader, `Paid for nothing, owes $${(-freeloader.net).toFixed(2)}.`)
  }

  // Ghost — in the session but in zero expenses.
  const ghost = participants.find((p) => !isInvolved(expenses, p.id))
  if (ghost) {
    const b = balances.find((x) => x.participantId === ghost.id)
    push('ghost', '👻', 'Ghost', b, 'Showed up but somehow touched nothing.')
  }

  return titles
}
