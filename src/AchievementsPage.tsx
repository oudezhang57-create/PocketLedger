import { calculateAchievements } from './data/achievements'
import type { LedgerData } from './data/db'

const badgeThemes: Record<string, string> = {
  starter: 'mint',
  expert: 'amber',
  streak: 'blue',
  'within-budget': 'violet',
}

export default function AchievementsPage({ data, back }: { data: LedgerData; back: () => void }) {
  const achievements = calculateAchievements(data.transactions, data.settings)
  const unlocked = achievements.filter((item) => item.unlocked).length
  const completion = achievements.length ? Math.round((unlocked / achievements.length) * 100) : 0
  const circumference = 2 * Math.PI * 43

  return <section className="achievement-page">
    <div className="achievement-hero">
      <button className="achievement-back" type="button" onClick={back}><span aria-hidden="true">‹</span> 返回</button>
      <div className="achievement-hero__heading">
        <div>
          <span className="achievement-kicker">PERSONAL MILESTONES</span>
          <h1>记账成就</h1>
          <p>每一次认真记录，都是向理性生活迈进一步。</p>
        </div>
        <div className="achievement-ring" role="img" aria-label={`已完成 ${achievements.length} 项中的 ${unlocked} 项，完成率 ${completion}%`}>
          <svg viewBox="0 0 104 104" aria-hidden="true">
            <circle className="achievement-ring__track" cx="52" cy="52" r="43" />
            <circle className="achievement-ring__value" cx="52" cy="52" r="43" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - completion / 100)} />
          </svg>
          <span className="achievement-ring__center"><strong>{completion}<small>%</small></strong><em>完成度</em></span>
        </div>
      </div>
      <div className="achievement-hero__footer">
        <span className="achievement-hero__spark" aria-hidden="true">✦</span>
        <div><strong>{unlocked}<i> / {achievements.length}</i></strong><small>已点亮成就</small></div>
        <span className="achievement-hero__caption">继续积累，解锁下一枚徽章</span>
      </div>
      <div className="achievement-hero__shine" aria-hidden="true" />
    </div>

    <div className="achievement-section-heading">
      <div><span>YOUR JOURNEY</span><h2>成长里程碑</h2></div>
      <small>{achievements.length} 项成就</small>
    </div>

    <div className="achievement-list">
      {achievements.map((achievement, index) => {
        const percent = Math.min(100, Math.round((achievement.progress / achievement.target) * 100))
        const state = achievement.unlocked ? 'unlocked' : 'locked'
        const theme = badgeThemes[achievement.id] ?? 'blue'
        return <article className={`achievement-card achievement-card--${state} achievement-card--${theme}`} key={achievement.id}>
          <div className="achievement-card__topline">
            <div className="achievement-badge" aria-hidden="true"><span>{achievement.icon}</span><i /></div>
            <span className={`achievement-status achievement-status--${state}`}>
              <i aria-hidden="true">{achievement.unlocked ? '✓' : '◌'}</i>{achievement.unlocked ? '已解锁' : '待解锁'}
            </span>
          </div>
          <div className="achievement-card__body">
            <div className="achievement-card__title"><h3>{achievement.name}</h3><span className="achievement-index">MILESTONE 0{index + 1}</span></div>
            <p className="achievement-card__condition">{achievement.detail}</p>
          </div>
          <div className="achievement-card__progress">
            <div className="achievement-progress-label"><span>{achievement.progressText}</span><strong>{percent}%</strong></div>
            <div className="achievement-track" role="progressbar" aria-label={`${achievement.name}完成进度`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${percent}%` }} /></div>
          </div>
        </article>
      })}
    </div>
    <p className="achievement-footnote"><span aria-hidden="true">◆</span> 成就进度根据你的账单与预算自动更新</p>
  </section>
}
