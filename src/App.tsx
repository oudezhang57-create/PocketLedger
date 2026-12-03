import { useEffect, useMemo, useState, type FormEvent } from 'react'
import AchievementsPage from './AchievementsPage'
import BackupPage, { RESTORE_NOTICE_KEY } from './BackupPage'
import { archiveCategory, deleteTransaction, loadLedger, saveBudget, saveCategory, saveTransaction, type LedgerData } from './data/db'
import type { Category, Transaction, TransactionType } from './data/model'
import { isCalendarDate, parsePositiveCnyCents, todayLocalDate } from './data/rules'

type Page = 'home' | 'bills' | 'add' | 'stats' | 'me'
type Screen = Page | 'detail' | 'edit' | 'budget' | 'categories' | 'backup' | 'achievements'

const pages: ReadonlyArray<{ id: Page; label: string; glyph: string }> = [
  { id: 'home', label: '首页', glyph: '⌂' },
  { id: 'bills', label: '账单', glyph: '≡' },
  { id: 'add', label: '记账', glyph: '+' },
  { id: 'stats', label: '统计', glyph: '▥' },
  { id: 'me', label: '我的', glyph: '○' },
]

const money = (cents: number) => `${cents < 0 ? '−' : ''}¥ ${new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(cents) / 100)}`
const signedMoney = (item: Transaction) => `${item.type === 'income' ? '+' : '−'}${money(item.amountCents)}`
const currentMonthKey = () => todayLocalDate().slice(0, 7)
const currentMonthLabel = () => new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long' }).format(new Date())
const categoryName = (categories: Category[], id: string) => categories.find((item) => item.id === id)?.name ?? '未知分类'
const sortBills = (items: Transaction[]) => [...items].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
const errorText = (reason: unknown) => reason instanceof Error ? reason.message : '操作失败，请重试'

function EmptyState({ title, detail, action }: { title: string; detail: string; action?: { label: string; onClick: () => void } }) {
  return <div className="empty-state"><span className="empty-state__symbol" aria-hidden="true">✦</span><strong>{title}</strong><p>{detail}</p>{action && <button type="button" className="text-button" onClick={action.onClick}>{action.label}</button>}</div>
}

function PageHeader({ eyebrow, title, subtitle, back }: { eyebrow?: string; title: string; subtitle?: string; back?: () => void }) {
  return <header className="page-header">{back && <button className="back-button" type="button" onClick={back}>‹ 返回</button>}{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</header>
}

function BillRows({ bills, categories, onSelect }: { bills: Transaction[]; categories: Category[]; onSelect: (id: string) => void }) {
  const groups = new Map<string, Transaction[]>()
  for (const bill of sortBills(bills)) groups.set(bill.date, [...(groups.get(bill.date) ?? []), bill])
  return <div className="bill-groups">{[...groups].map(([date, items]) => <section key={date} className="bill-group"><h3>{date}</h3>{items.map((bill) => <button className="bill-row" type="button" key={bill.id} onClick={() => onSelect(bill.id)}><span className={`bill-icon bill-icon--${bill.type}`} aria-hidden="true">{bill.type === 'expense' ? '↗' : '↙'}</span><span className="bill-copy"><strong>{categoryName(categories, bill.categoryId)}</strong><small>{bill.note || (bill.type === 'expense' ? '支出' : '收入')}</small></span><span className={`bill-amount ${bill.type === 'income' ? 'income-text' : 'expense-text'}`}>{signedMoney(bill)}</span></button>)}</section>)}</div>
}

function BudgetSummary({ budget, expense, onSettings }: { budget: number | null; expense: number; onSettings: () => void }) {
  const ratio = budget === null ? null : expense / budget
  const status = ratio === null ? '未设置' : ratio > 1 ? '已超出预算' : ratio === 1 ? '已用完预算' : ratio >= 0.8 ? '接近预算' : '预算充足'
  const tone = ratio === null ? '' : ratio >= 1 ? 'budget-danger' : ratio >= 0.8 ? 'budget-warning' : ''
  return <section className={`card budget-card ${tone}`}><div className="section-heading"><h2>月度预算</h2><button type="button" className="inline-action" onClick={onSettings}>{budget === null ? '设置' : '修改'}</button></div>{budget === null ? <p className="muted budget-empty">设置月度预算后，可查看本月使用进度。</p> : <><div className="budget-numbers"><strong>已支出 {money(expense)}</strong><span>预算 {money(budget)}</span></div><div className="budget-track" role="progressbar" aria-label="预算使用进度" aria-valuenow={Math.min(Math.round(ratio! * 100), 100)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={`已使用 ${(ratio! * 100).toFixed(1)}%`}><span style={{ width: `${Math.min(ratio! * 100, 100)}%` }} /></div><div className="budget-footer"><strong>{status}</strong><span>{ratio! > 1 ? `超出 ${money(expense - budget)}` : `剩余 ${money(budget - expense)}`} · {(ratio! * 100).toFixed(1)}%</span></div></>}</section>
}

function Home({ data, openBills, openAdd, openBudget, openDetail }: { data: LedgerData; openBills: () => void; openAdd: () => void; openBudget: () => void; openDetail: (id: string) => void }) {
  const monthBills = data.transactions.filter((item) => item.date.startsWith(currentMonthKey()))
  const income = monthBills.filter((item) => item.type === 'income').reduce((total, item) => total + item.amountCents, 0)
  const expense = monthBills.filter((item) => item.type === 'expense').reduce((total, item) => total + item.amountCents, 0)
  return <><PageHeader eyebrow={currentMonthLabel()} title="随手记账" subtitle="每一笔，都让生活更清楚。" /><section className="card balance-card" aria-label="本月收支概览"><div className="card-label">本月结余</div><div className="balance-value">{money(income - expense)}</div><div className="balance-row"><div><span className="dot dot--income" />本月收入 <strong>{money(income)}</strong></div><div><span className="dot dot--expense" />本月支出 <strong>{money(expense)}</strong></div></div></section><BudgetSummary budget={data.settings.monthlyBudgetCents} expense={expense} onSettings={openBudget} /><section className="card recent-card"><div className="section-heading"><h2>最近账单</h2><button className="inline-action" type="button" onClick={openBills}>查看全部</button></div>{monthBills.length ? <BillRows bills={sortBills(monthBills).slice(0, 5)} categories={data.categories} onSelect={openDetail} /> : <EmptyState title="这个月还没有账单" detail="记下第一笔，开始了解自己的收支。" action={{ label: '记一笔', onClick: openAdd }} />}</section></>
}

function Bills({ data, openAdd, openDetail }: { data: LedgerData; openAdd: () => void; openDetail: (id: string) => void }) {
  return <><PageHeader eyebrow="全部记录" title="账单" subtitle="按日期查看每一笔收入与支出。" /><section className="card bill-card">{data.transactions.length ? <BillRows bills={data.transactions} categories={data.categories} onSelect={openDetail} /> : <EmptyState title="暂无账单" detail="记录第一笔收入或支出，账单会保存在本机。" action={{ label: '记一笔', onClick: openAdd }} />}</section></>
}

function Stats({ data }: { data: LedgerData }) {
  const monthBills = data.transactions.filter((item) => item.date.startsWith(currentMonthKey()))
  const income = monthBills.filter((item) => item.type === 'income').reduce((total, item) => total + item.amountCents, 0)
  const expenses = monthBills.filter((item) => item.type === 'expense')
  const expense = expenses.reduce((total, item) => total + item.amountCents, 0)
  const categories = new Map<string, number>()
  for (const item of expenses) categories.set(item.categoryId, (categories.get(item.categoryId) ?? 0) + item.amountCents)
  const slices = [...categories].sort((a, b) => b[1] - a[1]).map(([id, amount], index) => ({
    id, amount, name: categoryName(data.categories, id), color: ['#f07848', '#7655e8', '#4e9de5', '#38aa86', '#efb64e', '#e16d91', '#8a9bb5'][index % 7],
  }))
  let angle = 0
  const gradient = slices.map((item) => {
    const start = angle
    angle += expense ? item.amount / expense * 360 : 0
    return `${item.color} ${start}deg ${angle}deg`
  }).join(', ')
  return <>
    <PageHeader eyebrow={currentMonthLabel()} title="统计" subtitle="本月收支，一目了然。" />
    <section className="stats-summary stats-summary--polished">
      <div className="card mini-stat"><span><i className="stat-dot stat-dot--income" />本月收入</span><strong className="income-text">{money(income)}</strong></div>
      <div className="card mini-stat"><span><i className="stat-dot stat-dot--expense" />本月支出</span><strong className="expense-text">{money(expense)}</strong></div>
    </section>
    <section className="card mini-stat balance-stat"><span>本月结余</span><strong>{money(income - expense)}</strong></section>
    <section className="card category-chart-card">
      <div className="section-heading"><div><h2>支出分类</h2><p>按本月支出金额占比</p></div><span className="chart-period">本月</span></div>
      {expense > 0 ? <>
        <div className="donut-wrap"><div className="donut-chart" role="img" aria-label={`本月支出分类占比，总支出 ${money(expense)}`} style={{ background: `conic-gradient(${gradient})` }}><div className="donut-center"><small>本月支出</small><strong>{money(expense)}</strong></div></div></div>
        <div className="category-legend">{slices.map((item) => <div className="legend-row" key={item.id}>
          <span className="legend-mark" style={{ background: item.color }} aria-hidden="true" />
          <span className="legend-copy"><strong>{item.name}</strong><small>{((item.amount / expense) * 100).toFixed(1)}% · {money(item.amount)}</small></span>
          <span className="legend-amount">{((item.amount / expense) * 100).toFixed(0)}%</span>
        </div>)}</div>
      </> : <div className="chart-empty"><span aria-hidden="true">◌</span><strong>本月还没有支出</strong><p>记录支出后，这里会展示分类占比。</p></div>}
    </section>
    <section className="card cashflow-card"><div className="section-heading"><div><h2>收支对比</h2><p>本月收入与支出</p></div></div>
      <div className="cashflow-row"><span>收入</span><div className="cashflow-track"><i className="cashflow-income" style={{ width: `${income + expense ? income / (income + expense) * 100 : 0}%` }} /></div><strong className="income-text">{money(income)}</strong></div>
      <div className="cashflow-row"><span>支出</span><div className="cashflow-track"><i className="cashflow-expense" style={{ width: `${income + expense ? expense / (income + expense) * 100 : 0}%` }} /></div><strong className="expense-text">{money(expense)}</strong></div>
    </section>
  </>
}

type EntryProps = { data: LedgerData; existing?: Transaction; onCancel: () => void; onSaved: (id: string) => Promise<void> }
function Entry({ data, existing, onCancel, onSaved }: EntryProps) {
  const [type, setType] = useState<TransactionType>(existing?.type ?? 'expense')
  const [amount, setAmount] = useState(existing ? String(existing.amountCents / 100) : '')
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? '')
  const [date, setDate] = useState(existing?.date ?? todayLocalDate())
  const [note, setNote] = useState(existing?.note ?? '')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const choices = data.categories.filter((item) => item.type === type && (!item.archived || item.id === existing?.categoryId))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setMessage('')
    try {
      const amountCents = parsePositiveCnyCents(amount)
      if (!isCalendarDate(date)) throw new Error('请选择有效日期')
      if (!categoryId) throw new Error('请选择分类')
      const selected = data.categories.find((item) => item.id === categoryId)
      if (!selected || selected.type !== type || (selected.archived && existing?.categoryId !== categoryId)) throw new Error('请选择可用分类')
      const cleanNote = note.trim()
      if (cleanNote.length > 200) throw new Error('备注不能超过 200 字')
      const now = new Date().toISOString()
      const record: Transaction = { id: existing?.id ?? crypto.randomUUID(), type, amountCents, date, categoryId, note: cleanNote, createdAt: existing?.createdAt ?? now, updatedAt: now }
      setSaving(true)
      await saveTransaction(record)
      await onSaved(record.id)
    } catch (error) {
      setMessage(errorText(error))
    } finally {
      setSaving(false)
    }
  }

  return <><PageHeader eyebrow={existing ? '修改记录' : '快速记录'} title={existing ? '编辑账单' : '记一笔'} back={onCancel} /><form className="card entry-form" onSubmit={submit}><div className="type-switch" aria-label="账单类型"><button type="button" className={type === 'expense' ? 'selected expense' : ''} onClick={() => { setType('expense'); setCategoryId(''); setMessage('') }}>支出</button><button type="button" className={type === 'income' ? 'selected income' : ''} onClick={() => { setType('income'); setCategoryId(''); setMessage('') }}>收入</button></div><label className="field amount-field"><span>金额</span><span className="amount-input"><b>¥</b><input aria-label="金额" inputMode="decimal" type="text" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus /></span></label><fieldset className="category-field"><legend>分类</legend><div className="category-options">{choices.map((item) => <button type="button" className={categoryId === item.id ? 'category-option selected' : 'category-option'} key={item.id} onClick={() => setCategoryId(item.id)}>{item.name}{item.archived ? ' · 已归档' : ''}</button>)}</div></fieldset><label className="field"><span>日期</span><input aria-label="日期" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label><label className="field"><span>备注（可选）</span><textarea aria-label="备注" rows={3} maxLength={200} placeholder="写点什么…" value={note} onChange={(event) => setNote(event.target.value)} /></label>{message && <p className="form-error" role="alert">{message}</p>}<button className="primary-button" type="submit" disabled={saving}>{saving ? '保存中…' : '保存账单'}</button></form></>
}

function Detail({ bill, categories, back, edit, remove, busy, error }: { bill: Transaction; categories: Category[]; back: () => void; edit: () => void; remove: () => void; busy: boolean; error: string }) {
  return <><PageHeader eyebrow="账单详情" title={bill.type === 'expense' ? '支出记录' : '收入记录'} back={back} /><section className="card detail-card"><span className="muted">{bill.type === 'expense' ? '支出' : '收入'}</span><strong className={`detail-amount ${bill.type === 'expense' ? 'expense-text' : 'income-text'}`}>{signedMoney(bill)}</strong><div className="setting-row"><span>分类</span><strong>{categoryName(categories, bill.categoryId)}</strong></div><div className="setting-row"><span>日期</span><strong>{bill.date}</strong></div><div className="detail-note"><span>备注</span><p>{bill.note || '无备注'}</p></div><button className="primary-button" type="button" onClick={edit}>编辑账单</button><button className="danger-button" type="button" onClick={remove} disabled={busy}>删除账单</button>{error && <p className="form-error" role="alert">{error}</p>}</section></>
}

function BudgetEditor({ data, back, onSaved }: { data: LedgerData; back: () => void; onSaved: () => Promise<void> }) {
  const [amount, setAmount] = useState(data.settings.monthlyBudgetCents === null ? '' : String(data.settings.monthlyBudgetCents / 100))
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const expense = data.transactions.filter((item) => item.type === 'expense' && item.date.startsWith(currentMonthKey())).reduce((total, item) => total + item.amountCents, 0)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    try {
      const cents = parsePositiveCnyCents(amount)
      setSaving(true)
      await saveBudget(cents)
      await onSaved()
      back()
    } catch (error) { setMessage(errorText(error)) } finally { setSaving(false) }
  }
  return <><PageHeader eyebrow="预算管理" title="月度预算" subtitle="一个预算金额，自动适用于每个月。" back={back} /><BudgetSummary budget={data.settings.monthlyBudgetCents} expense={expense} onSettings={() => document.getElementById('budget-amount')?.focus()} /><form className="card" onSubmit={submit}><label className="field"><span>每月消费预算</span><input id="budget-amount" aria-label="每月消费预算" type="text" inputMode="decimal" placeholder="例如 3000.00" value={amount} onChange={(event) => setAmount(event.target.value)} /></label><p className="muted">修改后，过去月份也会按新预算重新计算；收入不会抵扣支出。</p>{message && <p className="form-error" role="alert">{message}</p>}<button className="primary-button" type="submit" disabled={saving}>{saving ? '保存中…' : '保存预算'}</button></form></>
}

function CategoryManager({ data, back, changed }: { data: LedgerData; back: () => void; changed: () => Promise<void> }) {
  const [type, setType] = useState<TransactionType>('expense')
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<Category | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [archiveTarget, setArchiveTarget] = useState<Category | null>(null)
  const active = data.categories.filter((item) => item.type === type && !item.archived)
  const archived = data.categories.filter((item) => item.type === type && item.archived)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setMessage('')
    try {
      const now = new Date().toISOString()
      const category: Category = { id: editing?.id ?? crypto.randomUUID(), type, name: name.trim(), archived: false, createdAt: editing?.createdAt ?? now, updatedAt: now }
      setBusy(true)
      await saveCategory(category)
      await changed()
      setName('')
      setEditing(null)
    } catch (error) { setMessage(errorText(error)) } finally { setBusy(false) }
  }

  async function archive() {
    if (!archiveTarget || busy) return
    try {
      setBusy(true)
      await archiveCategory(archiveTarget.id)
      await changed()
      setArchiveTarget(null)
      setMessage('')
    } catch (error) { setMessage(errorText(error)); setArchiveTarget(null) } finally { setBusy(false) }
  }

  return <><PageHeader eyebrow="收支分类" title="分类管理" subtitle="归档分类后，历史账单仍会保留。" back={back} /><div className="type-switch type-switch--outside"><button type="button" className={type === 'expense' ? 'selected expense' : ''} onClick={() => { setType('expense'); setName(''); setEditing(null); setMessage('') }}>支出</button><button type="button" className={type === 'income' ? 'selected income' : ''} onClick={() => { setType('income'); setName(''); setEditing(null); setMessage('') }}>收入</button></div><section className="card setting-card"><h2>{type === 'expense' ? '支出分类' : '收入分类'}</h2>{active.map((item) => <div className="category-row" key={item.id}><strong>{item.name}</strong><span><button className="inline-action" type="button" onClick={() => { setEditing(item); setName(item.name); setMessage('') }}>改名</button><button className="inline-action danger-text" type="button" onClick={() => setArchiveTarget(item)}>删除</button></span></div>)}</section><form className="card" onSubmit={submit}><label className="field"><span>{editing ? '修改分类名称' : '新增分类'}</span><input aria-label="分类名称" type="text" maxLength={20} placeholder="输入分类名称" value={name} onChange={(event) => setName(event.target.value)} /></label>{message && <p className="form-error" role="alert">{message}</p>}<button className="primary-button" type="submit" disabled={busy}>{busy ? '保存中…' : editing ? '保存名称' : '新增分类'}</button>{editing && <button className="secondary-button" type="button" onClick={() => { setEditing(null); setName('') }}>取消修改</button>}</form>{archived.length > 0 && <section className="card setting-card"><h2>已删除分类</h2>{archived.map((item) => <div className="setting-row muted" key={item.id}>{item.name}</div>)}</section>}{archiveTarget && <div className="dialog-backdrop" role="presentation"><div className="dialog" role="dialog" aria-modal="true" aria-label="确认删除分类"><h2>删除分类“{archiveTarget.name}”？</h2><p>该分类将不再用于新账单；历史账单和统计保留。</p><div className="dialog-actions"><button type="button" className="secondary-button" onClick={() => setArchiveTarget(null)}>取消</button><button type="button" className="danger-confirm" onClick={archive} disabled={busy}>删除分类</button></div></div></div>}</>
}

function Me({ data, openBudget, openCategories, openBackup, openAchievements }: { data: LedgerData; openBudget: () => void; openCategories: () => void; openBackup: () => void; openAchievements: () => void }) {
  return <><PageHeader eyebrow="个人空间" title="我的" subtitle="设置与数据，都由自己掌握。" /><section className="card setting-card"><h2>预算与分类</h2><button className="setting-link" type="button" onClick={openBudget}><span>月度预算</span><span>{data.settings.monthlyBudgetCents === null ? '尚未设置' : money(data.settings.monthlyBudgetCents)} ›</span></button><button className="setting-link" type="button" onClick={openCategories}><span>分类管理</span><span>{data.categories.filter((item) => !item.archived).length} 个可用 ›</span></button></section><section className="card setting-card"><h2>个人成长</h2><button className="setting-link" type="button" onClick={openAchievements}><span>记账成就</span><span>查看记录进度 ›</span></button></section><section className="card setting-card"><h2>数据</h2><div className="setting-row"><span>本地账本</span><span className="ready-label">已就绪</span></div><button className="setting-link" type="button" onClick={openBackup}><span>备份与恢复</span><span>导出 / 从文件恢复 ›</span></button></section><section className="card setting-card"><h2>偏好</h2><div className="setting-row"><span>货币</span><span className="muted">人民币 CNY</span></div></section><div className="local-note"><strong>正式使用前</strong><p>请先在 iPhone Safari 中将应用添加到主屏幕，再从桌面图标打开并开始记账。账本保存在当前设备，请定期导出备份。</p></div></>
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [restoreNotice, setRestoreNotice] = useState(() => {
    try {
      const notice = sessionStorage.getItem(RESTORE_NOTICE_KEY) ?? ''
      sessionStorage.removeItem(RESTORE_NOTICE_KEY)
      return notice
    } catch { return '' }
  })
  const [data, setData] = useState<LedgerData | null>(null)
  const [startupError, setStartupError] = useState('')
  const [operationError, setOperationError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [returnPage, setReturnPage] = useState<Page>('bills')
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null)
  const [busy, setBusy] = useState(false)
  const selected = useMemo(() => data?.transactions.find((item) => item.id === selectedId), [data, selectedId])

  useEffect(() => {
    let active = true
    loadLedger().then((result) => { if (active) { setData(result); setStartupError('') } }).catch((reason: unknown) => { if (active) setStartupError(errorText(reason)) })
    return () => { active = false }
  }, [attempt])

  async function reloadData() { setData(await loadLedger()) }
  function navigate(page: Page) { setScreen(page); setOperationError('') }
  function openDetail(id: string) { setReturnPage(screen === 'home' ? 'home' : 'bills'); setSelectedId(id); setScreen('detail'); setOperationError('') }
  async function saved(id: string) { await reloadData(); setSelectedId(id); setScreen('detail'); setOperationError('') }
  async function removeBill() {
    if (!deleteTarget || busy) return
    try { setBusy(true); await deleteTransaction(deleteTarget.id); await reloadData(); setDeleteTarget(null); setSelectedId(null); setScreen(returnPage); setOperationError('') }
    catch (error) { setOperationError(errorText(error)); setDeleteTarget(null) }
    finally { setBusy(false) }
  }

  if (startupError) return <main className="startup-screen"><div className="card"><h1>暂时无法读取账本</h1><p>{startupError}</p><p>请勿清除网站数据。关闭其他已打开的页面后，可以重试。</p><button className="primary-button" type="button" onClick={() => { setStartupError(''); setAttempt((value) => value + 1) }}>重试</button></div></main>
  if (!data) return <main className="startup-screen"><div className="loading-mark" aria-hidden="true">¥</div><p>正在读取本地账本…</p></main>

  const activeNav: Page = screen === 'detail' || screen === 'edit' ? 'bills' : screen === 'budget' || screen === 'categories' || screen === 'backup' || screen === 'achievements' ? 'me' : screen
  return <div className="app-shell">
    <main className="content">
      {restoreNotice && <div className="backup-status restore-notice" role="status"><span>{restoreNotice}</span><button className="inline-action" type="button" onClick={() => setRestoreNotice('')}>关闭</button></div>}
      {screen === 'home' && <Home data={data} openBills={() => navigate('bills')} openAdd={() => navigate('add')} openBudget={() => setScreen('budget')} openDetail={openDetail} />}
      {screen === 'bills' && <Bills data={data} openAdd={() => navigate('add')} openDetail={openDetail} />}
      {screen === 'add' && <Entry key="new" data={data} onCancel={() => navigate('home')} onSaved={saved} />}
      {screen === 'edit' && selected && <Entry key={selected.id} data={data} existing={selected} onCancel={() => setScreen('detail')} onSaved={saved} />}
      {screen === 'detail' && selected && <Detail bill={selected} categories={data.categories} back={() => navigate(returnPage)} edit={() => setScreen('edit')} remove={() => setDeleteTarget(selected)} busy={busy} error={operationError} />}
      {screen === 'stats' && <Stats data={data} />}
      {screen === 'me' && <Me data={data} openBudget={() => setScreen('budget')} openCategories={() => setScreen('categories')} openBackup={() => setScreen('backup')} openAchievements={() => setScreen('achievements')} />}
      {screen === 'budget' && <BudgetEditor data={data} back={() => setScreen('me')} onSaved={reloadData} />}
      {screen === 'categories' && <CategoryManager data={data} back={() => setScreen('me')} changed={reloadData} />}
      {screen === 'backup' && <BackupPage back={() => setScreen('me')} />}
      {screen === 'achievements' && <AchievementsPage data={data} back={() => setScreen('me')} />}
    </main>
    <nav className="bottom-nav" aria-label="主导航">{pages.map((item) => <button key={item.id} className={`nav-item ${activeNav === item.id ? 'nav-item--active' : ''} ${item.id === 'add' ? 'nav-item--add' : ''}`} type="button" onClick={() => navigate(item.id)} aria-current={activeNav === item.id ? 'page' : undefined}><span className="nav-glyph" aria-hidden="true"><NavIcon id={item.id} /></span><span>{item.label}</span></button>)}</nav>
    {deleteTarget && <div className="dialog-backdrop" role="presentation"><div className="dialog" role="dialog" aria-modal="true" aria-label="确认删除账单"><h2>删除这笔账单？</h2><p>{deleteTarget.date} · {categoryName(data.categories, deleteTarget.categoryId)} · {signedMoney(deleteTarget)}</p><p>删除后无法撤销。</p><div className="dialog-actions"><button className="secondary-button" type="button" onClick={() => setDeleteTarget(null)}>取消</button><button className="danger-confirm" type="button" onClick={removeBill} disabled={busy}>删除账单</button></div></div></div>}
  </div>
}

function NavIcon({ id }: { id: Page }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  if (id === 'home') return <svg viewBox="0 0 24 24" {...common}><path d="m3.5 10 8.5-7 8.5 7v10a1 1 0 0 1-1 1h-5.2v-6.2H9.7V21H4.5a1 1 0 0 1-1-1z" /></svg>
  if (id === 'bills') return <svg viewBox="0 0 24 24" {...common}><rect x="5" y="3.5" width="14" height="17" rx="2.5" /><path d="M8.5 8h7M8.5 12h7M8.5 16h4" /></svg>
  if (id === 'add') return <svg viewBox="0 0 24 24" {...common}><path d="M12 5v14M5 12h14" /></svg>
  if (id === 'stats') return <svg viewBox="0 0 24 24" {...common}><path d="M4 20V11h4v9M10 20V5h4v15M16 20V8h4v12M3 20.5h18" /></svg>
  return <svg viewBox="0 0 24 24" {...common}><circle cx="12" cy="8" r="3.5" /><path d="M4.5 20c.6-3.4 3.4-5.3 7.5-5.3s6.9 1.9 7.5 5.3" /></svg>
}
