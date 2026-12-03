import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateAchievements } from '../src/data/achievements.ts'

const settings = (monthlyBudgetCents = 10000) => ({ currency: 'CNY', monthlyBudgetCents })
const bill = (id, date, type = 'expense', amountCents = 1000) => ({
  id, date, type, amountCents, categoryId: `${type}-category`, note: '',
  createdAt: `${date}T12:00:00.000Z`, updatedAt: `${date}T12:00:00.000Z`,
})

test('初级记账员和记账达人按当前有效账单数量解锁', () => {
  const nine = Array.from({ length: 9 }, (_, index) => bill(`b${index}`, `2026-11-${String(index + 1).padStart(2, '0')}`))
  let result = calculateAchievements(nine, settings(), '2026-12-02')
  assert.equal(result[0].unlocked, false)
  assert.equal(result[0].progress, 9)
  assert.equal(result[1].unlocked, false)

  const ten = [...nine, bill('b9', '2026-11-10')]
  result = calculateAchievements(ten, settings(), '2026-12-02')
  assert.equal(result[0].unlocked, true)
  assert.equal(result[1].unlocked, false)

  const thirty = [...ten, ...Array.from({ length: 20 }, (_, index) => bill(`b${index + 10}`, '2026-11-11'))]
  result = calculateAchievements(thirty, settings(), '2026-12-02')
  assert.equal(result[1].unlocked, true)
  assert.equal(result[1].progress, 30)
})

test('坚持记录按账单日计算连续自然日，去重并忽略未来日期', () => {
  const sixDays = Array.from({ length: 6 }, (_, index) => bill(`d${index}`, `2026-12-0${index + 1}`))
  assert.equal(calculateAchievements(sixDays, settings(), '2026-12-06')[2].unlocked, false)

  const sevenDays = [...sixDays, bill('d6', '2026-12-07'), bill('duplicate', '2026-12-07'), bill('future', '2026-12-08')]
  const result = calculateAchievements(sevenDays, settings(), '2026-12-07')[2]
  assert.equal(result.unlocked, true)
  assert.equal(result.progress, 7)

  const gap = [bill('a', '2026-12-01'), bill('b', '2026-12-02'), bill('c', '2026-12-04'), bill('d', '2026-12-05')]
  assert.equal(calculateAchievements(gap, settings(), '2026-12-05')[2].progress, 2)
})

test('理性消费仅以当月支出和已设置预算判断，收入不抵扣，预算边界含等于', () => {
  const resultFor = (items, budget) => calculateAchievements(items, settings(budget), '2026-12-15')[3]
  const exact = [bill('expense', '2026-12-10', 'expense', 10000), bill('income', '2026-12-11', 'income', 90000)]
  assert.equal(resultFor(exact, 10000).unlocked, true)
  assert.equal(resultFor([bill('over', '2026-12-10', 'expense', 10001)], 10000).unlocked, false)
  assert.equal(resultFor([bill('old-month', '2026-11-30', 'expense', 10000)], 10000).unlocked, true)
  assert.equal(resultFor([], null).unlocked, false)
  assert.equal(resultFor([], 10000).unlocked, true)
})

test('添加、编辑和删除账单后重新计算进度，不缓存旧成就状态', () => {
  const base = Array.from({ length: 9 }, (_, index) => bill(`b${index}`, '2026-12-01'))
  const added = [...base, bill('b9', '2026-12-02')]
  assert.equal(calculateAchievements(base, settings(), '2026-12-02')[0].progress, 9)
  assert.equal(calculateAchievements(added, settings(), '2026-12-02')[0].unlocked, true)

  const edited = added.map((item) => item.id === 'b9' ? { ...item, date: '2026-12-10' } : item)
  assert.equal(calculateAchievements(edited, settings(), '2026-12-10')[2].progress, 1)
  const deleted = added.filter((item) => item.id !== 'b9')
  assert.equal(calculateAchievements(deleted, settings(), '2026-12-02')[0].unlocked, false)
})
