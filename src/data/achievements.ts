import type { Settings, Transaction } from './model'
import { todayLocalDate } from './rules.ts'

export interface AchievementProgress {
  id: 'starter' | 'expert' | 'streak' | 'within-budget'
  name: string
  icon: string
  unlocked: boolean
  progress: number
  target: number
  progressText: string
  detail: string
}

function longestRecordedStreak(transactions: Transaction[], today: string): number {
  const dates = [...new Set(transactions.map((item) => item.date).filter((date) => date <= today))].sort()
  let longest = 0
  let current = 0
  let previousDay: number | null = null

  for (const date of dates) {
    const [year, month, day] = date.split('-').map(Number)
    const dayNumber = Date.UTC(year, month - 1, day) / 86_400_000
    current = previousDay !== null && dayNumber === previousDay + 1 ? current + 1 : 1
    longest = Math.max(longest, current)
    previousDay = dayNumber
  }

  return longest
}

export function calculateAchievements(
  transactions: Transaction[],
  settings: Settings,
  today = todayLocalDate(),
): AchievementProgress[] {
  const count = transactions.length
  const streak = longestRecordedStreak(transactions, today)
  const monthExpenses = transactions
    .filter((item) => item.type === 'expense' && item.date.startsWith(today.slice(0, 7)))
    .reduce((total, item) => total + item.amountCents, 0)
  const budget = settings.monthlyBudgetCents
  const withinBudget = budget !== null && monthExpenses <= budget

  return [
    {
      id: 'starter', name: '初级记账员', icon: '✎', unlocked: count >= 10,
      progress: Math.min(count, 10), target: 10,
      progressText: `${Math.min(count, 10)} / 10 笔有效账单`,
      detail: count >= 10 ? `累计记录 ${count} 笔账单` : `再记录 ${10 - count} 笔账单即可获得`,
    },
    {
      id: 'expert', name: '记账达人', icon: '★', unlocked: count >= 30,
      progress: Math.min(count, 30), target: 30,
      progressText: `${Math.min(count, 30)} / 30 笔有效账单`,
      detail: count >= 30 ? `累计记录 ${count} 笔账单` : `再记录 ${30 - count} 笔账单即可获得`,
    },
    {
      id: 'streak', name: '坚持记录', icon: '▦', unlocked: streak >= 7,
      progress: Math.min(streak, 7), target: 7,
      progressText: `${Math.min(streak, 7)} / 7 天`,
      detail: streak >= 7 ? `历史最长连续记录 ${streak} 天` : `历史最长连续记录 ${streak} 天，连续 7 天即可获得`,
    },
    {
      id: 'within-budget', name: '理性消费', icon: '◉', unlocked: withinBudget,
      progress: withinBudget ? 1 : 0, target: 1,
      progressText: budget === null ? '需先设置月度预算' : withinBudget ? '本月支出在预算内' : '本月支出超过预算',
      detail: budget === null
        ? '设置月度预算后，按本月支出自动判断'
        : withinBudget
          ? `本月支出 ¥${(monthExpenses / 100).toFixed(2)}，未超过预算 ¥${(budget / 100).toFixed(2)}`
          : `本月支出 ¥${(monthExpenses / 100).toFixed(2)}，超过预算 ¥${((monthExpenses - budget) / 100).toFixed(2)}`,
    },
  ]
}
