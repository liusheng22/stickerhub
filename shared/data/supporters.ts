export type SupportCurrency = 'CNY' | 'USD'

export interface PublicSupporter {
  name: string
  amount: number
  currency: SupportCurrency
}

// Only include supporters who agreed to have their nickname and amount displayed.
export const publicSupporters: readonly PublicSupporter[] = [
  { name: 'Song & Song', amount: 10, currency: 'CNY' },
  { name: 'Sonder', amount: 5, currency: 'CNY' },
  { name: '竹子', amount: 10, currency: 'CNY' },
]
