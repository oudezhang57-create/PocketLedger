import assert from 'node:assert/strict'
import test from 'node:test'
import { IDBObjectStore, indexedDB } from 'fake-indexeddb'
import { backupFileName, createBackup, parseBackup, planRestore } from '../src/data/backup.ts'
import { loadLedger, restoreLedger, saveBudget, saveTransaction } from '../src/data/db.ts'

const time = '2026-12-02T08:30:00.000Z'
const category = (id, type, name, archived = false) => ({ id, type, name, archived, createdAt: time, updatedAt: time })
const transaction = (id, type, categoryId, note = '') => ({
  id, type, amountCents: 1234, date: '2026-12-02', categoryId, note,
  createdAt: time, updatedAt: time,
})
const ledger = () => ({
  transactions: [transaction('expense-1', 'expense', 'expense-cat', '测试备注')],
  categories: [category('expense-cat', 'expense', '餐饮'), category('income-cat', 'income', '工资'), category('old-cat', 'expense', '旧分类', true)],
  settings: { currency: 'CNY', monthlyBudgetCents: 300000 },
})
const backup = () => createBackup(ledger(), new Date(time))

test('全量导出可读回，并按设备本地时间命名', () => {
  const file = backup()
  assert.equal(file.recordCounts.transactions, 1)
  assert.equal(file.recordCounts.categories, 3)
  assert.equal(file.transactions[0].note, '测试备注')
  assert.equal(file.categories[2].archived, true)
  assert.equal(file.settings.monthlyBudgetCents, 300000)
  assert.deepEqual(parseBackup(JSON.stringify(file)), file)
  assert.match(backupFileName(new Date(time)), /^随手记账-备份-\d{4}-\d{2}-\d{2}-\d{6}\.json$/)
})

test('损坏、错误版本和缺失字段均拒绝', () => {
  assert.throws(() => parseBackup('{'), /JSON 文件无法解析/)
  const wrongApp = backup()
  wrongApp.app = '其他应用'
  assert.throws(() => parseBackup(JSON.stringify(wrongApp)), /不是随手记账/)
  const wrongVersion = backup()
  wrongVersion.schemaVersion = 2
  assert.throws(() => parseBackup(JSON.stringify(wrongVersion)), /版本不受支持/)
  const missing = backup()
  delete missing.settings
  assert.throws(() => parseBackup(JSON.stringify(missing)), /字段缺失/)
})

test('数量、ID、金额、日期、关联和设置异常均拒绝', () => {
  const cases = [
    [(file) => { file.recordCounts.transactions = 2 }, /数量与实际内容不一致/],
    [(file) => { file.categories.push({ ...file.categories[0] }); file.recordCounts.categories++ }, /分类 ID 重复/],
    [(file) => { file.transactions.push({ ...file.transactions[0] }); file.recordCounts.transactions++ }, /账单 ID 重复/],
    [(file) => { file.transactions[0].amountCents = 0 }, /金额无效/],
    [(file) => { file.transactions[0].date = '2026-02-30' }, /日期无效/],
    [(file) => { file.transactions[0].categoryId = 'missing' }, /分类不存在/],
    [(file) => { file.transactions[0].categoryId = 'income-cat' }, /类型不符/],
    [(file) => { file.settings.monthlyBudgetCents = -1 }, /金额无效/],
  ]
  for (const [change, message] of cases) {
    const file = backup()
    change(file)
    assert.throws(() => parseBackup(JSON.stringify(file)), message)
  }
})

test('合并只新增不同 ID，跳过本机记录并保留本机预算', () => {
  const current = ledger()
  const file = backup()
  file.categories[0].name = '饭食'
  file.transactions.push(transaction('income-2', 'income', 'income-cat'))
  file.recordCounts.transactions++
  file.settings.monthlyBudgetCents = 500000
  const plan = planRestore(current, file, 'merge')
  assert.equal(plan.addTransactions.length, 1)
  assert.equal(plan.addCategories.length, 0)
  assert.equal(plan.skippedTransactions, 1)
  assert.equal(plan.skippedCategories, 3)
  assert.equal(plan.conflictingCategories, 1)
  assert.equal(current.settings.monthlyBudgetCents, 300000)
})

test('合并后名称或分类关联冲突时拒绝，覆盖列出替换数量', () => {
  const current = ledger()
  const duplicateName = backup()
  duplicateName.categories[0].name = '饭食'
  duplicateName.categories.push(category('another-id', 'expense', '餐饮'))
  duplicateName.recordCounts.categories++
  assert.throws(() => planRestore(current, duplicateName, 'merge'), /名称重复/)

  const wrongRelation = backup()
  wrongRelation.categories[0].type = 'income'
  wrongRelation.transactions[0].type = 'income'
  wrongRelation.categories.push(category('new-expense', 'expense', '交通'))
  wrongRelation.recordCounts.categories++
  wrongRelation.transactions.push(transaction('new-1', 'income', 'expense-cat'))
  wrongRelation.recordCounts.transactions++
  assert.throws(() => planRestore(current, wrongRelation, 'merge'), /类型不符/)

  const plan = planRestore(current, backup(), 'overwrite')
  assert.equal(plan.replaceTransactions, 1)
  assert.equal(plan.replaceCategories, 3)
})

test('IndexedDB 合并、覆盖与中途失败回滚', async () => {
  globalThis.indexedDB = indexedDB
  const initial = await loadLedger()
  assert.equal(initial.categories.length, 11)

  const originalRecord = transaction('saved-1', 'expense', 'preset-expense-1', '本机记录')
  await saveTransaction(originalRecord)
  await saveBudget(5000)
  const beforeMerge = await loadLedger()
  const importedRecord = transaction('imported-2', 'income', 'preset-income-1', '导入记录')
  const file = createBackup({
    ...beforeMerge,
    transactions: [...beforeMerge.transactions, importedRecord],
    settings: { currency: 'CNY', monthlyBudgetCents: 10000 },
  }, new Date(time))

  const mergePlan = await restoreLedger(file, 'merge', beforeMerge)
  assert.equal(mergePlan.addTransactions.length, 1)
  const merged = await loadLedger()
  assert.equal(merged.transactions.length, 2)
  assert.equal(merged.settings.monthlyBudgetCents, 5000)

  await restoreLedger(createBackup(beforeMerge, new Date(time)), 'overwrite', merged)
  const overwritten = await loadLedger()
  assert.deepEqual(overwritten, beforeMerge)

  const originalAdd = IDBObjectStore.prototype.add
  IDBObjectStore.prototype.add = function (...args) {
    if (this.name === 'settings') throw new Error('模拟设置写入失败')
    return originalAdd.apply(this, args)
  }
  try {
    await assert.rejects(
      restoreLedger(file, 'overwrite', overwritten),
      /模拟设置写入失败/,
    )
  } finally {
    IDBObjectStore.prototype.add = originalAdd
  }
  assert.deepEqual(await loadLedger(), overwritten)
})
