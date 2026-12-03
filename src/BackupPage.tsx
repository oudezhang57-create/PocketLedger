import { useRef, useState, type ChangeEvent } from 'react'
import { backupFileName, createBackup, parseBackup, planRestore, type BackupFile, type RestoreMode, type RestorePlan } from './data/backup'
import { loadLedger, restoreLedger, type LedgerData } from './data/db'

const LAST_EXPORT_KEY = 'pocket-ledger:last-export-generated'
const RESTORE_NOTICE_KEY = 'pocket-ledger:restore-notice'
const MAX_FILE_BYTES = 50 * 1024 * 1024

const money = (cents: number | null) => cents === null ? '未设置' :
  `¥ ${new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100)}`
const errorText = (reason: unknown) => reason instanceof Error ? reason.message : '操作失败，请重试'
const displayTime = (value: string) => new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(value))

type SelectedBackup = { name: string; backup: BackupFile; current: LedgerData }

function lastGenerated(): string {
  try { return localStorage.getItem(LAST_EXPORT_KEY) ?? '' } catch { return '' }
}

export default function BackupPage({ back }: { back: () => void }) {
  const picker = useRef<HTMLInputElement>(null)
  const [selected, setSelected] = useState<SelectedBackup | null>(null)
  const [mode, setMode] = useState<RestoreMode | null>(null)
  const [plan, setPlan] = useState<RestorePlan | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [exportedAt, setExportedAt] = useState(lastGenerated)

  async function exportJson() {
    if (busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const now = new Date()
      const backup = createBackup(await loadLedger(), now)
      const name = backupFileName(now)
      const file = new File([JSON.stringify(backup, null, 2)], name, { type: 'application/json' })
      try { localStorage.setItem(LAST_EXPORT_KEY, backup.exportedAt) } catch { /* optional local display metadata */ }
      setExportedAt(backup.exportedAt)

      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        try {
          await navigator.share({ title: '随手记账备份', files: [file] })
          setStatus(`已生成 ${name}。请在「文件」App 确认备份已保存。`)
          return
        } catch (reason) {
          if (reason instanceof DOMException && reason.name === 'AbortError') {
            setStatus('已取消分享。备份文件尚未确认保存，请重新导出。')
            return
          }
        }
      }

      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = name
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setStatus(`已生成 ${name} 并触发下载。请在「文件」App 或下载目录确认文件已保存。`)
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy) return
    setSelected(null)
    setMode(null)
    setPlan(null)
    setError('')
    setStatus('')
    setBusy(true)
    try {
      if (!file.name.toLowerCase().endsWith('.json')) throw new Error('请选择 .json 备份文件')
      if (file.size > MAX_FILE_BYTES) throw new Error('文件超过 50 MB，无法在手机上安全解析')
      const backup = parseBackup(await file.text())
      const current = await loadLedger()
      setSelected({ name: file.name, backup, current })
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  async function selectMode(nextMode: RestoreMode) {
    if (!selected || busy) return
    setError('')
    setStatus('')
    try {
      const current = await loadLedger()
      const nextPlan = planRestore(current, selected.backup, nextMode)
      setSelected({ ...selected, current })
      setMode(nextMode)
      setPlan(nextPlan)
    } catch (reason) {
      setMode(null)
      setPlan(null)
      setError(errorText(reason))
    }
  }

  async function restore() {
    if (!selected || !mode || !plan || busy) return
    setBusy(true)
    setError('')
    try {
      await restoreLedger(selected.backup, mode, selected.current)
      try { sessionStorage.setItem(RESTORE_NOTICE_KEY, mode === 'merge' ? '合并导入成功，账本已重新读取。' : '覆盖恢复成功，账本已重新读取。') } catch { /* reload still works */ }
      window.location.reload()
    } catch (reason) {
      setConfirming(false)
      setMode(null)
      setPlan(null)
      setError(`${errorText(reason)}。原账本未改变。`)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <header className="page-header">
      <button className="back-button" type="button" onClick={back}>‹ 返回</button>
      <div className="eyebrow">本地数据</div>
      <h1>备份与恢复</h1>
      <p>手动保存完整账本，换设备时从文件恢复。</p>
    </header>

    <section className="card backup-card">
      <h2>导出 JSON 备份</h2>
      <p className="muted">包含全部账单、备注、可用和已归档分类，以及月度预算和人民币设置。</p>
      <button className="primary-button" type="button" onClick={exportJson} disabled={busy}>{busy ? '处理中…' : '导出完整备份'}</button>
      <p className="backup-hint">上次生成：{exportedAt ? displayTime(exportedAt) : '暂无记录'}。生成文件不代表已保存，请自行检查「文件」App。</p>
    </section>

    <section className="card backup-card">
      <h2>从文件恢复</h2>
      <p className="muted">选择此前导出的 .json 文件。解析和检查在本机完成，不会上传文件。</p>
      <input ref={picker} className="visually-hidden" type="file" accept=".json,application/json" aria-label="选择 JSON 备份文件" onChange={chooseFile} />
      <button className="secondary-button" type="button" onClick={() => picker.current?.click()} disabled={busy}>选择 JSON 文件</button>
      {selected && <div className="backup-preview">
        <h3>备份内容预览</h3>
        <dl>
          <div><dt>文件</dt><dd>{selected.name}</dd></div>
          <div><dt>备份时间</dt><dd>{displayTime(selected.backup.exportedAt)}</dd></div>
          <div><dt>账单</dt><dd>{selected.backup.recordCounts.transactions} 笔</dd></div>
          <div><dt>分类</dt><dd>{selected.backup.recordCounts.categories} 个（含已归档）</dd></div>
          <div><dt>月度预算</dt><dd>{money(selected.backup.settings.monthlyBudgetCents)}</dd></div>
          <div><dt>货币</dt><dd>人民币 CNY</dd></div>
        </dl>
        <div className="restore-modes" aria-label="恢复方式">
          <button type="button" className={mode === 'merge' ? 'selected' : ''} onClick={() => void selectMode('merge')} disabled={busy}>合并导入</button>
          <button type="button" className={mode === 'overwrite' ? 'selected danger' : 'danger'} onClick={() => void selectMode('overwrite')} disabled={busy}>覆盖恢复</button>
        </div>
        {plan && <div className={mode === 'overwrite' ? 'restore-plan restore-plan--danger' : 'restore-plan'}>
          {mode === 'merge' ? <>
            <strong>将新增 {plan.addTransactions.length} 笔账单、{plan.addCategories.length} 个分类</strong>
            <p>跳过同 ID 的 {plan.skippedTransactions} 笔账单和 {plan.skippedCategories} 个分类；其中内容不同的冲突分别为 {plan.conflictingTransactions} 笔和 {plan.conflictingCategories} 个。本机已有记录和预算保持不变。</p>
          </> : <>
            <strong>当前账本将被替换</strong>
            <p>当前 {plan.replaceTransactions} 笔账单、{plan.replaceCategories} 个分类及预算将被备份中的 {selected.backup.recordCounts.transactions} 笔账单、{selected.backup.recordCounts.categories} 个分类和预算替换。建议先导出当前账本。</p>
          </>}
          <button className={mode === 'overwrite' ? 'danger-button' : 'primary-button'} type="button" onClick={() => setConfirming(true)} disabled={busy}>{mode === 'merge' ? '继续合并导入' : '继续覆盖恢复'}</button>
        </div>}
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {status && <p className="backup-status" role="status">{status}</p>}
    </section>

    <p className="local-note">备份 JSON 未加密，备注可能含私人信息。账本仍保存在当前设备；定期手动备份，避免清除网站数据或更换设备后丢失。</p>

    {confirming && selected && mode && plan && <div className="dialog-backdrop" role="presentation"><div className="dialog" role="dialog" aria-modal="true" aria-label="确认恢复账本">
      <h2>{mode === 'merge' ? '确认合并导入？' : '确认覆盖当前账本？'}</h2>
      <p>{mode === 'merge' ? `将新增 ${plan.addTransactions.length} 笔账单、${plan.addCategories.length} 个分类；同 ID 的本机数据保持不变。` : `当前 ${plan.replaceTransactions} 笔账单、${plan.replaceCategories} 个分类和预算将被替换。此操作无法撤销。`}</p>
      <p>文件：{selected.name}</p>
      <div className="dialog-actions"><button type="button" className="secondary-button" onClick={() => setConfirming(false)} disabled={busy}>取消</button><button type="button" className={mode === 'overwrite' ? 'danger-confirm' : 'primary-button'} onClick={() => void restore()} disabled={busy}>{busy ? '恢复中…' : mode === 'merge' ? '确认合并' : '确认覆盖'}</button></div>
    </div></div>}
  </>
}

export { RESTORE_NOTICE_KEY }
