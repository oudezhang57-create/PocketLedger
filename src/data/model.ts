export type TransactionType = 'income' | 'expense'

export interface Transaction {
  id: string
  type: TransactionType
  amountCents: number
  date: string
  categoryId: string
  note: string
  createdAt: string
  updatedAt: string
}

export interface Category {
  id: string
  type: TransactionType
  name: string
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface Settings {
  currency: 'CNY'
  monthlyBudgetCents: number | null
}
