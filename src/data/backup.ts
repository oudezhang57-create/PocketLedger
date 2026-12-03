import type { LedgerData } from './db'
import type { Category, Settings, Transaction } from './model'
import { isCalendarDate } from './rules.ts'

const APP_NAME = '随手记账'
const SCHEMA_VERSION = 1

export interface BackupFile extends LedgerData {
  app: typeof APP_NAME
  schemaVersion: typeof SCHEMA_VERSION
  exportedAt: string
  recordCounts: { transactions: number; categories: number }
}

export type RestoreMode = 'merge' | 'overwrite'

export interface RestorePlan {
  mode: RestoreMode
  addTransactions: Transaction[]
  addCategories: Category[]
  skippedTransactions: number
  skippedCategories: number
  conflictingTransactions: number
  conflictingCategories: number
  replaceTransactions: number
  replaceCategories: number
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label}格式无效`)
  return value as Record<string, unknown>
}

function fields(value: Record<string, unknown>, expected: string[], label: string) {
  if (Object.keys(value).length !== expected.length || expected.some((key) => !Object.hasOwn(value, key))) {
    throw new Error(`${label}字段缺失或包含未知字段`)
  }
}

function id(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 128 || value.trim() !== value) {
    throw new Error(`${label} ID 无效`)
  }
}

function timestamp(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
    Number.isNaN(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new Error(`${label}时间无效`)
  }
}

function positiveCents(value: unknown, label: string) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) throw new Error(`${label}金额无效`)
}

function type(value: unknown, label: string) {
  if (value !== 'income' && value !== 'expense') throw new Error(`${label}类型无效`)
}

function validateCategories(value: unknown): Category[] {
  if (!Array.isArray(value)) throw new Error('分类列表格式无效')
  const ids = new Set<string>()
  const names = new Set<string>()
  return value.map((item, index) => {
    const label = `第 ${index + 1} 个分类`
    const row = object(item, label)
    fields(row, ['id', 'type', 'name', 'archived', 'createdAt', 'updatedAt'], label)
    id(row.id, label)
    type(row.type, label)
    if (typeof row.name !== 'string' || row.name.trim() !== row.name || row.name.length < 1 || row.name.length > 20) throw new Error(`${label}名称无效`)
    if (typeof row.archived !== 'boolean') throw new Error(`${label}归档状态无效`)
    timestamp(row.createdAt, `${label}创建`)
    timestamp(row.updatedAt, `${label}修改`)
    if (ids.has(row.id)) throw new Error(`分类 ID 重复：${row.id}`)
    ids.add(row.id)
    if (!row.archived) {
      const nameKey = `${row.type}:${row.name}`
      if (names.has(nameKey)) throw new Error(`同类型可用分类名称重复：${row.name}`)
      names.add(nameKey)
    }
    return {
      id: row.id, type: row.type, name: row.name, archived: row.archived,
      createdAt: row.createdAt, updatedAt: row.updatedAt,
    } as Category
  })
}

function validateTransactions(value: unknown, categories: Category[]): Transaction[] {
  if (!Array.isArray(value)) throw new Error('账单列表格式无效')
  const ids = new Set<string>()
  const categoryById = new Map(categories.map((category) => [category.id, category]))
  return value.map((item, index) => {
    const label = `第 ${index + 1} 笔账单`
    const row = object(item, label)
    fields(row, ['id', 'type', 'amountCents', 'date', 'categoryId', 'note', 'createdAt', 'updatedAt'], label)
    id(row.id, label)
    type(row.type, label)
    positiveCents(row.amountCents, label)
    if (typeof row.date !== 'string' || !isCalendarDate(row.date)) throw new Error(`${label}日期无效`)
    id(row.categoryId, `${label}分类`)
    if (typeof row.note !== 'string' || row.note.length > 200) throw new Error(`${label}备注无效`)
    timestamp(row.createdAt, `${label}创建`)
    timestamp(row.updatedAt, `${label}修改`)
    if (ids.has(row.id)) throw new Error(`账单 ID 重复：${row.id}`)
    ids.add(row.id)
    const category = categoryById.get(row.categoryId)
    if (!category || category.type !== row.type) throw new Error(`${label}引用的分类不存在或类型不符`)
    return {
      id: row.id, type: row.type, amountCents: row.amountCents as number,
      date: row.date, categoryId: row.categoryId, note: row.note,
      createdAt: row.createdAt, updatedAt: row.updatedAt,
    } as Transaction
  })
}

function validateSettings(value: unknown): Settings {
  const row = object(value, '设置')
  fields(row, ['currency', 'monthlyBudgetCents'], '设置')
  if (row.currency !== 'CNY') throw new Error('仅支持人民币 CNY 备份')
  if (row.monthlyBudgetCents !== null) positiveCents(row.monthlyBudgetCents, '月度预算')
  return { currency: 'CNY', monthlyBudgetCents: row.monthlyBudgetCents as number | null }
}

export function validateLedger(value: unknown): LedgerData {
  const row = object(value, '账本')
  const categories = validateCategories(row.categories)
  if (!categories.some((item) => !item.archived && item.type === 'income') ||
    !categories.some((item) => !item.archived && item.type === 'expense')) {
    throw new Error('收入和支出都必须至少保留一个可用分类')
  }
  return {
    categories,
    transactions: validateTransactions(row.transactions, categories),
    settings: validateSettings(row.settings),
  }
}

export function validateBackup(value: unknown): BackupFile {
  const row = object(value, '备份文件')
  fields(row, ['app', 'schemaVersion', 'exportedAt', 'recordCounts', 'transactions', 'categories', 'settings'], '备份文件')
  if (row.app !== APP_NAME) throw new Error('这不是随手记账的备份文件')
  if (row.schemaVersion !== SCHEMA_VERSION) throw new Error('备份版本不受支持，请使用同版本应用')
  timestamp(row.exportedAt, '备份')
  const counts = object(row.recordCounts, '记录数量')
  fields(counts, ['transactions', 'categories'], '记录数量')
  if (!Number.isSafeInteger(counts.transactions) || !Number.isSafeInteger(counts.categories) ||
    (counts.transactions as number) < 0 || (counts.categories as number) < 0) throw new Error('备份记录数量无效')
  const ledger = validateLedger(row)
  if (counts.transactions !== ledger.transactions.length || counts.categories !== ledger.categories.length) {
    throw new Error('备份记录数量与实际内容不一致')
  }
  return {
    app: APP_NAME, schemaVersion: SCHEMA_VERSION, exportedAt: row.exportedAt,
    recordCounts: { transactions: ledger.transactions.length, categories: ledger.categories.length },
    ...ledger,
  }
}

export function parseBackup(text: string): BackupFile {
  let value: unknown
  try { value = JSON.parse(text) } catch { throw new Error('JSON 文件无法解析，请选择有效备份') }
  return validateBackup(value)
}

export function createBackup(ledger: LedgerData, now = new Date()): BackupFile {
  const data = validateLedger(ledger)
  return {
    app: APP_NAME, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(),
    recordCounts: { transactions: data.transactions.length, categories: data.categories.length },
    ...data,
  }
}

export function backupFileName(now = new Date()): string {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const time = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`
  return `${APP_NAME}-备份-${date}-${time}.json`
}

export function planRestore(current: LedgerData, backup: BackupFile, mode: RestoreMode): RestorePlan {
  const valid = validateBackup(backup)
  if (mode === 'overwrite') return {
    mode, addTransactions: valid.transactions, addCategories: valid.categories,
    skippedTransactions: 0, skippedCategories: 0, conflictingTransactions: 0, conflictingCategories: 0,
    replaceTransactions: current.transactions.length, replaceCategories: current.categories.length,
  }

  const currentCategories = new Map(current.categories.map((item) => [item.id, item]))
  const currentTransactions = new Map(current.transactions.map((item) => [item.id, item]))
  const addCategories = valid.categories.filter((item) => !currentCategories.has(item.id))
  const addTransactions = valid.transactions.filter((item) => !currentTransactions.has(item.id))
  validateLedger({
    categories: [...current.categories, ...addCategories],
    transactions: [...current.transactions, ...addTransactions],
    settings: current.settings,
  })
  return {
    mode, addTransactions, addCategories,
    skippedTransactions: valid.transactions.length - addTransactions.length,
    skippedCategories: valid.categories.length - addCategories.length,
    conflictingTransactions: valid.transactions.filter((item) => {
      const existing = currentTransactions.get(item.id)
      return existing !== undefined && JSON.stringify(existing) !== JSON.stringify(item)
    }).length,
    conflictingCategories: valid.categories.filter((item) => {
      const existing = currentCategories.get(item.id)
      return existing !== undefined && JSON.stringify(existing) !== JSON.stringify(item)
    }).length,
    replaceTransactions: 0, replaceCategories: 0,
  }
}
