import { describe, it, expect } from 'vitest'
import {
  computeBalances,
  computeTransfers,
  assignTitles,
  type ParticipantInput,
  type ExpenseInput,
} from './settlement'

// Helpers ------------------------------------------------------------------

const people = (...names: string[]): ParticipantInput[] =>
  names.map((name) => ({ id: name.toLowerCase(), name }))

const expense = (
  payerId: string,
  amount: number,
  participantIds: string[],
  exchangeRate = 1,
): ExpenseInput => ({
  id: `${payerId}-${amount}`,
  payerId,
  amount,
  exchangeRate,
  participantIds,
})

describe('computeBalances', () => {
  it('returns one zeroed balance per participant when there are no expenses', () => {
    const balances = computeBalances(people('Ana', 'Bo'), [])
    expect(balances).toHaveLength(2)
    expect(balances.every((b) => b.paid === 0 && b.share === 0 && b.net === 0)).toBe(true)
  })

  it('splits a single expense evenly: payer is owed, others owe', () => {
    const balances = computeBalances(
      people('Ana', 'Bo'),
      [expense('ana', 100, ['ana', 'bo'])],
    )
    const ana = balances.find((b) => b.participantId === 'ana')!
    const bo = balances.find((b) => b.participantId === 'bo')!
    expect(ana.paid).toBe(100)
    expect(ana.share).toBe(50)
    expect(ana.net).toBe(50)
    expect(bo.net).toBe(-50)
  })

  it('converts foreign-currency expenses to the base currency via exchange_rate', () => {
    // 100 EUR at 1.1 -> 110 base, split between two people
    const balances = computeBalances(
      people('Ana', 'Bo'),
      [expense('ana', 100, ['ana', 'bo'], 1.1)],
    )
    const ana = balances.find((b) => b.participantId === 'ana')!
    expect(ana.paid).toBeCloseTo(110)
    expect(ana.net).toBeCloseTo(55)
  })

  it('nets out across multiple expenses', () => {
    const balances = computeBalances(
      people('Ana', 'Bo', 'Cy'),
      [
        expense('ana', 90, ['ana', 'bo', 'cy']), // each owes 30
        expense('bo', 30, ['ana', 'bo', 'cy']), // each owes 10
      ],
    )
    const byId = Object.fromEntries(balances.map((b) => [b.participantId, b.net]))
    expect(byId.ana).toBeCloseTo(50) // paid 90, share 40
    expect(byId.bo).toBeCloseTo(-10) // paid 30, share 40
    expect(byId.cy).toBeCloseTo(-40) // paid 0, share 40
    // nets always sum to zero
    expect(balances.reduce((s, b) => s + b.net, 0)).toBeCloseTo(0)
  })
})

describe('computeTransfers', () => {
  it('produces no transfers when everyone is square', () => {
    const balances = computeBalances(people('Ana', 'Bo'), [])
    expect(computeTransfers(balances)).toEqual([])
  })

  it('settles a simple two-person debt', () => {
    const balances = computeBalances(
      people('Ana', 'Bo'),
      [expense('ana', 100, ['ana', 'bo'])],
    )
    const transfers = computeTransfers(balances)
    expect(transfers).toHaveLength(1)
    expect(transfers[0]).toMatchObject({ fromId: 'bo', toId: 'ana', amount: 50 })
  })

  it('minimises transfers and conserves money', () => {
    const balances = computeBalances(
      people('Ana', 'Bo', 'Cy'),
      [
        expense('ana', 90, ['ana', 'bo', 'cy']),
        expense('bo', 30, ['ana', 'bo', 'cy']),
      ],
    )
    const transfers = computeTransfers(balances)
    // Bo owes 10, Cy owes 40, Ana is owed 50 -> at most 2 transfers
    expect(transfers.length).toBeLessThanOrEqual(2)
    const totalToAna = transfers
      .filter((t) => t.toId === 'ana')
      .reduce((s, t) => s + t.amount, 0)
    expect(totalToAna).toBeCloseTo(50)
  })
})

describe('assignTitles', () => {
  const participants = people('Ana', 'Bo', 'Cy', 'Dee')
  const expenses = [
    expense('ana', 120, ['ana', 'bo', 'cy']), // Dee is not involved -> Ghost
    expense('ana', 60, ['ana', 'bo', 'cy']),
  ]
  const balances = computeBalances(participants, expenses)
  const titles = assignTitles(balances, expenses, participants)
  const byKey = Object.fromEntries(titles.map((t) => [t.key, t]))

  it('crowns the Hero as the highest net balance', () => {
    expect(byKey.hero.participantId).toBe('ana')
  })

  it('roasts the Loser as the lowest net balance', () => {
    expect(['bo', 'cy']).toContain(byKey.loser.participantId)
  })

  it('flags a Ghost who is in zero expenses', () => {
    expect(byKey.ghost.participantId).toBe('dee')
  })

  it('names a Big Spender by gross amount paid', () => {
    expect(byKey.big_spender.participantId).toBe('ana')
  })

  it('omits hero/loser titles when everyone is square', () => {
    const square = computeBalances(people('Ana', 'Bo'), [])
    const t = assignTitles(square, [], people('Ana', 'Bo'))
    const keys = t.map((x) => x.key)
    expect(keys).not.toContain('hero')
    expect(keys).not.toContain('loser')
  })

  it('every title carries display copy and an emoji', () => {
    for (const t of titles) {
      expect(t.emoji.length).toBeGreaterThan(0)
      expect(t.label.length).toBeGreaterThan(0)
      expect(t.blurb.length).toBeGreaterThan(0)
      expect(t.name.length).toBeGreaterThan(0)
    }
  })
})
