/** 金额在数据库中统一存为人民币分整数。 */
export function parsePositiveCnyCents(input: string): number {
  const value = input.trim()
  if (!/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(value)) {
    throw new Error('金额需为正数，最多保留两位小数')
  }

  const [yuan, fraction = ''] = value.split('.')
  const cents = BigInt(yuan) * 100n + BigInt(fraction.padEnd(2, '0'))
  if (cents <= 0n || cents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('金额超出可保存范围')
  }
  return Number(cents)
}

/** 使用本地日历日，避免 UTC 转换改变账单归属日期。 */
export function todayLocalDate(): string {
  const today = new Date()
  const year = String(today.getFullYear()).padStart(4, '0')
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function monthOf(date: string): string {
  if (!isCalendarDate(date)) throw new Error('日期格式无效')
  return date.slice(0, 7)
}
