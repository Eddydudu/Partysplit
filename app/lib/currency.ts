// Multi-currency helpers for Party Split.
//
// Rates come from open.er-api.com — free, no API key, ~160 currencies. We
// resolve the rate at expense-logging time and store it on the expense, so
// settlement stays stable even if rates move later (see lib/settlement.ts).

export type Currency = {
  code: string
  symbol: string
  name: string
}

/** A curated shortlist surfaced in the UI. The API supports far more codes. */
export const CURRENCIES: Currency[] = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  { code: 'CNY', symbol: '¥', name: 'Chinese Yuan' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won' },
  { code: 'MXN', symbol: 'Mex$', name: 'Mexican Peso' },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'THB', symbol: '฿', name: 'Thai Baht' },
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah' },
]

const DEFAULT_CURRENCY = 'USD'

export function currencyByCode(code: string): Currency {
  return (
    CURRENCIES.find((c) => c.code === code) ?? {
      code,
      symbol: code,
      name: code,
    }
  )
}

/** Format an amount with the currency's symbol, e.g. "$42.50". */
export function formatMoney(amount: number, code = DEFAULT_CURRENCY): string {
  const { symbol } = currencyByCode(code)
  return `${symbol}${amount.toFixed(2)}`
}

type RatesResponse = {
  result: string
  base_code: string
  rates: Record<string, number>
}

/**
 * Resolve the multiplier that converts an amount in `from` currency into the
 * session's `base` currency — i.e. the value to store in `expense.exchange_rate`.
 *
 * Throws if the rate can't be fetched so the caller can fall back to manual
 * entry.
 */
export async function getExchangeRate(from: string, base: string): Promise<number> {
  if (from === base) return 1

  const res = await fetch(`https://open.er-api.com/v6/latest/${base}`)
  if (!res.ok) {
    throw new Error(`Rate lookup failed (${res.status})`)
  }

  const data: RatesResponse = await res.json()
  if (data.result !== 'success') {
    throw new Error('Rate provider returned an error')
  }

  // rates[from] = units of `from` per 1 `base`, so 1 `from` = 1 / rates[from] base.
  const perBase = data.rates[from]
  if (!perBase || perBase <= 0) {
    throw new Error(`No rate available for ${from}`)
  }

  return 1 / perBase
}
