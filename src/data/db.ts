import type { Category, Settings, Transaction, TransactionType } from './model'
import { planRestore, validateBackup, type BackupFile, type RestoreMode, type RestorePlan } from './backup.ts'
import { isCalendarDate } from './rules.ts'

const DATABASE_NAME = 'pocket-ledger'
const DATABASE_VERSION = 1
const INITIAL_TIME = '2026-12-01T00:00:00.000Z'

const presetGroups: ReadonlyArray<{ type: TransactionType; names: readonly string[] }> = [
  { type: 'expense', names: ['餐饮', '交通', '购物', '住房', '娱乐', '医疗', '其他'] },
  { type: 'income', names: ['工资', '奖金', '副业', '其他'] },
]

export const presetCategories: readonly Category[] = presetGroups.flatMap(({ type, names }) =>
  names.map((name, index) => ({
    id: `preset-${type}-${index + 1}`,
    type,
    name,
    archived: false,
    createdAt: INITIAL_TIME,
    updatedAt: INITIAL_TIME,
  })),
)

export interface LedgerData {
  categories: Category[]
  transactions: Transaction[]
  settings: Settings
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)

    request.onupgradeneeded = (event) => {
      const database = request.result
      if (event.oldVersion < 1) {
        const transactions = database.createObjectStore('transactions', { keyPath: 'id' })
        transactions.createIndex('by_date', 'date')
        transactions.createIndex('by_category', 'categoryId')

        const categories = database.createObjectStore('categories', { keyPath: 'id' })
        for (const category of presetCategories) categories.add(category)

        const settings = database.createObjectStore('settings', { keyPath: 'id' })
        settings.add({ id: 'main', currency: 'CNY', monthlyBudgetCents: null })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('无法打开本地数据库'))
    request.onblocked = () => reject(new Error('数据库正在被其他页面占用，请关闭其他标签页后重试'))
  })
}

type StoreName = 'transactions' | 'categories' | 'settings'

async function useTransaction<T>(
  stores: StoreName[],
  mode: IDBTransactionMode,
  enqueue: (transaction: IDBTransaction, fail: (message: string) => void, setResult: (value: T) => void) => void,
): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      let result: T
      let failure: Error | null = null
      let transaction: IDBTransaction
      try {
        transaction = database.transaction(stores, mode)
        transaction.oncomplete = () => resolve(result)
        transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('本地保存失败，请重试'))
        transaction.onerror = () => { /* onabort returns the concrete error */ }
        const fail = (message: string) => {
          failure = new Error(message)
          transaction.abort()
        }
        enqueue(transaction, fail, (value) => { result = value })
      } catch (error) {
        reject(error)
      }
    })
  } finally {
    database.close()
  }
}

export function loadLedger(): Promise<LedgerData> {
  return useTransaction<LedgerData>(['transactions', 'categories', 'settings'], 'readonly', (tx, fail, setResult) => {
    const transactions = tx.objectStore('transactions').getAll()
    const categories = tx.objectStore('categories').getAll()
    const settings = tx.objectStore('settings').get('main')
    let received = 0
    const collect = () => {
      received += 1
      if (received !== 3) return
      const saved = settings.result as (Settings & { id: string }) | undefined
      if (!saved) return fail('本地设置缺失，请勿清除数据，稍后重试')
      setResult({
        transactions: transactions.result as Transaction[],
        categories: categories.result as Category[],
        settings: { currency: saved.currency, monthlyBudgetCents: saved.monthlyBudgetCents },
      })
    }
    transactions.onsuccess = collect
    categories.onsuccess = collect
    settings.onsuccess = () => {
      collect()
    }
  })
}

export function saveTransaction(record: Transaction): Promise<void> {
  if (!Number.isSafeInteger(record.amountCents) || record.amountCents <= 0) throw new Error('金额必须大于零')
  if (!isCalendarDate(record.date)) throw new Error('日期格式无效')
  if (record.note.length > 200) throw new Error('备注不能超过 200 字')
  if (record.type !== 'expense' && record.type !== 'income') throw new Error('账单类型无效')

  return useTransaction<void>(['transactions', 'categories'], 'readwrite', (tx, fail) => {
    const category = tx.objectStore('categories').get(record.categoryId)
    category.onsuccess = () => {
      const selected = category.result as Category | undefined
      if (!selected || selected.type !== record.type) return fail('请选择对应类型的分类')
      const existing = tx.objectStore('transactions').get(record.id)
      existing.onsuccess = () => {
        const previous = existing.result as Transaction | undefined
        if (selected.archived && previous?.categoryId !== selected.id) return fail('已归档分类不能用于新账单')
        if (previous && record.createdAt !== previous.createdAt) return fail('账单创建时间不一致，请重试')
        tx.objectStore('transactions').put(record)
      }
    }
  })
}

export function deleteTransaction(id: string): Promise<void> {
  return useTransaction<void>(['transactions'], 'readwrite', (tx, fail) => {
    const store = tx.objectStore('transactions')
    const request = store.get(id)
    request.onsuccess = () => {
      if (!request.result) return fail('账单不存在，请刷新后重试')
      store.delete(id)
    }
  })
}

export function saveCategory(category: Category): Promise<void> {
  const name = category.name.trim()
  if (name.length < 1 || name.length > 20) throw new Error('分类名称须为 1–20 个字符')
  if (category.type !== 'income' && category.type !== 'expense') throw new Error('分类类型无效')

  return useTransaction<void>(['categories'], 'readwrite', (tx, fail) => {
    const store = tx.objectStore('categories')
    const request = store.getAll()
    request.onsuccess = () => {
      const current = request.result as Category[]
      const existing = current.find((item) => item.id === category.id)
      if (existing && (existing.type !== category.type || existing.archived)) return fail('已归档分类不能修改')
      if (current.some((item) => item.id !== category.id && !item.archived && item.type === category.type && item.name === name)) return fail('同类型分类名称不能重复')
      store.put({ ...category, name })
    }
  })
}

export function archiveCategory(id: string): Promise<void> {
  return useTransaction<void>(['categories'], 'readwrite', (tx, fail) => {
    const store = tx.objectStore('categories')
    const request = store.getAll()
    request.onsuccess = () => {
      const categories = request.result as Category[]
      const target = categories.find((item) => item.id === id)
      if (!target || target.archived) return fail('分类不存在，请刷新后重试')
      if (categories.filter((item) => item.type === target.type && !item.archived).length <= 1) return fail('每种类型至少保留一个可用分类')
      store.put({ ...target, archived: true, updatedAt: new Date().toISOString() })
    }
  })
}

export function saveBudget(amountCents: number): Promise<void> {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error('预算金额必须大于零')
  return useTransaction<void>(['settings'], 'readwrite', (tx, fail) => {
    const store = tx.objectStore('settings')
    const request = store.get('main')
    request.onsuccess = () => {
      if (!request.result) return fail('本地设置缺失，请勿清除数据')
      store.put({ id: 'main', currency: 'CNY', monthlyBudgetCents: amountCents })
    }
  })
}

export function restoreLedger(backup: BackupFile, mode: RestoreMode, expectedCurrent: LedgerData): Promise<RestorePlan> {
  const validated = validateBackup(backup)
  return useTransaction<RestorePlan>(['transactions', 'categories', 'settings'], 'readwrite', (tx, fail, setResult) => {
    const transactionStore = tx.objectStore('transactions')
    const categoryStore = tx.objectStore('categories')
    const settingsStore = tx.objectStore('settings')
    const transactions = transactionStore.getAll()
    const categories = categoryStore.getAll()
    const settings = settingsStore.get('main')
    let received = 0

    const apply = () => {
      received += 1
      if (received !== 3) return
      try {
        const saved = settings.result as (Settings & { id: string }) | undefined
        if (!saved) return fail('本地设置缺失，请勿清除数据')
        const current: LedgerData = {
          transactions: transactions.result as Transaction[],
          categories: categories.result as Category[],
          settings: { currency: saved.currency, monthlyBudgetCents: saved.monthlyBudgetCents },
        }
        if (JSON.stringify(current) !== JSON.stringify(expectedCurrent)) {
          return fail('本地账本已变化，请重新选择文件预览后再恢复')
        }
        const plan = planRestore(current, validated, mode)
        if (mode === 'overwrite') {
          transactionStore.clear()
          categoryStore.clear()
          settingsStore.clear()
          for (const category of plan.addCategories) categoryStore.add(category)
          for (const transaction of plan.addTransactions) transactionStore.add(transaction)
          settingsStore.add({ id: 'main', ...validated.settings })
        } else {
          for (const category of plan.addCategories) categoryStore.add(category)
          for (const transaction of plan.addTransactions) transactionStore.add(transaction)
        }
        setResult(plan)
      } catch (error) {
        fail(error instanceof Error ? error.message : '恢复失败，原账本未改变')
      }
    }

    transactions.onsuccess = apply
    categories.onsuccess = apply
    settings.onsuccess = apply
  })
}
