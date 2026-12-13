import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  createReading,
  deleteReading,
  getReports,
  getReadings,
  login,
  logout,
  register,
  updateReading,
} from './api.js'
import {
  formatDate,
  getDashboardMetrics,
  getTrendData,
  sortReadings,
  todayUtc,
  validateReadingDraft,
} from './dashboard.js'

const TIME_SLOTS = [
  { value: 'MORNING', label: 'Morning (fasting)' },
  { value: 'AFTER_BREAKFAST', label: 'After breakfast' },
  { value: 'AFTER_LUNCH', label: 'After lunch' },
  { value: 'AFTER_DINNER', label: 'After dinner' },
]

function slotLabel(timeSlot) {
  return TIME_SLOTS.find((slot) => slot.value === timeSlot)?.label ?? timeSlot
}

function ErrorMessage({ children }) {
  if (!children) return null
  return <p className="form-error" role="alert">{children}</p>
}

function LoadingScreen() {
  return (
    <main className="screen-state">
      <div className="loading-mark" aria-hidden="true">S</div>
      <p>Loading your health space…</p>
    </main>
  )
}

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const isRegister = mode === 'register'

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)

    try {
      const response = isRegister
        ? await register({ name, email, password })
        : await login({ email, password })
      await onAuthenticated(response.user)
    } catch (requestError) {
      setError(requestError.message || 'We could not sign you in. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode)
    setError('')
  }

  return (
    <main className="auth-page">
      <section className="auth-story">
        <a className="brand brand-light" href="/" aria-label="Sweety home">
          <span className="brand-mark">s</span>
          <span>Sweety</span>
        </a>
        <div className="story-copy">
          <span className="eyebrow eyebrow-light">A little more clarity, every day</span>
          <h1>Your health journey, in a gentler light.</h1>
          <p>
            Keep your glucose readings together and make it easier to notice
            the patterns that matter to you.
          </p>
          <div className="story-note">
            <span className="story-note-icon" aria-hidden="true">✦</span>
            <span>Small steps add up. You’re doing great.</span>
          </div>
        </div>
        <span className="story-decoration story-decoration-one" aria-hidden="true" />
        <span className="story-decoration story-decoration-two" aria-hidden="true" />
      </section>

      <section className="auth-panel">
        <div className="auth-mobile-brand">
          <a className="brand" href="/" aria-label="Sweety home">
            <span className="brand-mark">s</span>
            <span>Sweety</span>
          </a>
        </div>
        <div className="auth-card">
          <span className="eyebrow">{isRegister ? 'GET STARTED' : 'WELCOME BACK'}</span>
          <h2>{isRegister ? 'Create your account' : 'Sign in to Sweety'}</h2>
          <p className="auth-subtitle">
            {isRegister
              ? 'A calm, simple place to keep track of your readings.'
              : 'Your readings are right where you left them.'}
          </p>

          <form className="auth-form" onSubmit={handleSubmit}>
            {isRegister && (
              <label className="field">
                <span>Your name</span>
                <input
                  autoComplete="name"
                  maxLength="100"
                  name="name"
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Alex Morgan"
                  required
                  value={name}
                />
              </label>
            )}
            <label className="field">
              <span>Email address</span>
              <input
                autoComplete="email"
                name="email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
                type="email"
                value={email}
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                minLength={isRegister ? 8 : undefined}
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'}
                required
                type="password"
                value={password}
              />
            </label>
            <ErrorMessage>{error}</ErrorMessage>
            <button className="button button-primary auth-submit" disabled={busy} type="submit">
              {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
              {!busy && <span aria-hidden="true">→</span>}
            </button>
          </form>

          <p className="auth-switch">
            {isRegister ? 'Already have an account?' : 'New to Sweety?'}
            <button
              className="text-button"
              onClick={() => changeMode(isRegister ? 'login' : 'register')}
              type="button"
            >
              {isRegister ? 'Sign in' : 'Create an account'}
            </button>
          </p>
          <p className="privacy-note">
            Your health information is private and only visible to you.
          </p>
        </div>
      </section>
    </main>
  )
}

function SummaryCard({ label, value, detail, icon, accent }) {
  return (
    <article className={`summary-card ${accent}`}>
      <div className="summary-card-top">
        <span>{label}</span>
        <span className="summary-icon" aria-hidden="true">{icon}</span>
      </div>
      <div className="summary-value">{value}</div>
      <p>{detail}</p>
    </article>
  )
}

function reportPeriod(report) {
  if (!report) return ''
  if (report.startDate === report.endDate) return formatDate(report.startDate)
  return `${formatDate(report.startDate)} – ${formatDate(report.endDate)}`
}

function ReportCard({ title, report, showReadings = false }) {
  const empty = report?.count === 0
  const metrics = [
    { label: 'Highest', value: report?.highest, unit: 'mg/dl' },
    { label: 'Lowest', value: report?.lowest, unit: 'mg/dl' },
    {
      label: 'Average',
      value: report?.average === null || report?.average === undefined
        ? null
        : report.average.toFixed(1),
      unit: 'mg/dl',
    },
    { label: 'Readings', value: report?.count ?? 0, unit: '' },
  ]

  return (
    <article className="report-card">
      <div className="report-card-heading">
        <h3>{title}</h3>
        <span>{reportPeriod(report)}</span>
      </div>
      <dl className="report-metrics">
        {metrics.map((metric) => (
          <div className="report-metric" key={metric.label}>
            <dt>{metric.label}</dt>
            <dd>
              {metric.value ?? '—'}
              {metric.value !== null && metric.value !== undefined && metric.unit && (
                <small> {metric.unit}</small>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {empty && <p className="report-empty">No readings in this period.</p>}
      {showReadings && report?.readings?.length > 0 && (
        <ul className="report-reading-list" aria-label="Readings for selected day">
          {report.readings.map((reading) => (
            <li key={reading.id}>
              <span>{slotLabel(reading.timeSlot)}</span>
              <strong>{reading.value} <small>mg/dl</small></strong>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

function TrendChart({ readings }) {
  const points = getTrendData(readings)
  if (points.length === 0) {
    return (
      <div className="chart-empty">
        <span className="chart-empty-icon" aria-hidden="true">⌁</span>
        <p>Your glucose trend will appear here</p>
        <span>Add a few readings to start seeing your pattern.</span>
      </div>
    )
  }

  const width = 680
  const height = 220
  const padding = { top: 24, right: 18, bottom: 38, left: 42 }
  const values = points.map((point) => point.average)
  const min = Math.max(0, Math.floor((Math.min(...values) - 20) / 20) * 20)
  const max = Math.ceil((Math.max(...values) + 20) / 20) * 20
  const valueRange = Math.max(max - min, 40)
  const xStep = points.length > 1
    ? (width - padding.left - padding.right) / (points.length - 1)
    : 0
  const coordinates = points.map((point, index) => ({
    ...point,
    x: points.length > 1
      ? padding.left + index * xStep
      : (width - padding.left - padding.right) / 2 + padding.left,
    y: padding.top + ((max - point.average) / valueRange) * (height - padding.top - padding.bottom),
  }))
  const polyline = coordinates.map(({ x, y }) => `${x},${y}`).join(' ')
  const gridValues = [max, (max + min) / 2, min]

  return (
    <div className="chart-wrap">
      <svg
        aria-label="Average glucose readings by date in mg/dl"
        className="trend-chart"
        role="img"
        viewBox={`0 0 ${width} ${height}`}
      >
        {gridValues.map((value) => {
          const y = padding.top + ((max - value) / valueRange) * (height - padding.top - padding.bottom)
          return (
            <g key={value}>
              <line className="chart-grid" x1={padding.left} x2={width - padding.right} y1={y} y2={y} />
              <text className="chart-axis-value" textAnchor="end" x={padding.left - 10} y={y + 4}>{Math.round(value)}</text>
            </g>
          )
        })}
        <polyline className="chart-line" points={polyline} />
        {coordinates.map((point) => (
          <g key={point.date}>
            <circle className="chart-point-halo" cx={point.x} cy={point.y} r="7" />
            <circle className="chart-point" cx={point.x} cy={point.y} r="3.5">
              <title>{`${formatDate(point.date)}: ${point.average.toFixed(1)} mg/dl`}</title>
            </circle>
            <text className="chart-date-label" textAnchor="middle" x={point.x} y={height - 12}>
              {new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
                .format(new Date(`${point.date}T12:00:00.000Z`))}
            </text>
          </g>
        ))}
      </svg>
      <div className="chart-legend">
        <span className="legend-dot" />
        Daily average <span className="legend-unit">mg/dl</span>
      </div>
    </div>
  )
}

function ReadingForm({ draft, setDraft, error, busy, onClose, onSubmit, editing }) {
  return (
    <section className="reading-form-card" aria-labelledby="reading-form-title">
      <div className="form-card-heading">
        <div>
          <span className="eyebrow">{editing ? 'UPDATE ENTRY' : 'NEW ENTRY'}</span>
          <h2 id="reading-form-title">{editing ? 'Edit reading' : 'Add a reading'}</h2>
        </div>
        <button className="icon-button" onClick={onClose} type="button" aria-label="Close form">
          ×
        </button>
      </div>
      <form className="reading-form" onSubmit={onSubmit}>
        <label className="field">
          <span>Glucose value <small>mg/dl</small></span>
          <input
            autoFocus
            inputMode="numeric"
            max="600"
            min="40"
            onChange={(event) => setDraft({ ...draft, value: event.target.value })}
            placeholder="e.g. 110"
            required
            type="number"
            value={draft.value}
          />
        </label>
        <label className="field">
          <span>Date <small>UTC</small></span>
          <input
            max={todayUtc()}
            onChange={(event) => setDraft({ ...draft, date: event.target.value })}
            required
            type="date"
            value={draft.date}
          />
        </label>
        <label className="field field-slot">
          <span>Time slot</span>
          <select
            onChange={(event) => setDraft({ ...draft, timeSlot: event.target.value })}
            value={draft.timeSlot}
          >
            {TIME_SLOTS.map((slot) => (
              <option key={slot.value} value={slot.value}>{slot.label}</option>
            ))}
          </select>
        </label>
        <div className="reading-form-actions">
          <ErrorMessage>{error}</ErrorMessage>
          <div className="form-buttons">
            <button className="button button-quiet" onClick={onClose} type="button">Cancel</button>
            <button className="button button-primary" disabled={busy} type="submit">
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Save reading'}
            </button>
          </div>
        </div>
      </form>
      <p className="form-footnote">You can record up to four readings per day, one for each time slot.</p>
    </section>
  )
}

function ReadingRow({ reading, onEdit, onDelete, deleting }) {
  const date = String(reading.readingDate).slice(0, 10)
  return (
    <tr>
      <td className="reading-date-cell">{formatDate(date)}</td>
      <td><span className="slot-pill">{slotLabel(reading.timeSlot)}</span></td>
      <td className="reading-value-cell">{reading.value}<span> mg/dl</span></td>
      <td className="row-actions">
        <button className="table-action" onClick={() => onEdit(reading)} type="button">Edit</button>
        <button
          className="table-action table-action-danger"
          disabled={deleting}
          onClick={() => onDelete(reading)}
          type="button"
        >
          {deleting ? 'Removing…' : 'Delete'}
        </button>
      </td>
    </tr>
  )
}

function Dashboard({
  user,
  readings,
  onReadingsChange,
  onLogout,
  onSessionExpired,
  pageError,
  onRefresh,
}) {
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState({ date: todayUtc(), timeSlot: 'MORNING', value: '' })
  const [formError, setFormError] = useState('')
  const [formBusy, setFormBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [noticeIsError, setNoticeIsError] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [deletingId, setDeletingId] = useState(null)
  const [logoutBusy, setLogoutBusy] = useState(false)
  const [selectedReportDate, setSelectedReportDate] = useState(todayUtc())
  const [reports, setReports] = useState(null)
  const [reportLoading, setReportLoading] = useState(true)
  const [reportError, setReportError] = useState('')
  const [reportRefreshKey, setReportRefreshKey] = useState(0)
  const orderedReadings = useMemo(() => sortReadings(readings), [readings])
  const metrics = useMemo(() => getDashboardMetrics(orderedReadings), [orderedReadings])
  const visibleReadings = showAll ? orderedReadings : orderedReadings.slice(0, 6)

  useEffect(() => {
    let cancelled = false
    setReportLoading(true)
    setReportError('')
    setReports(null)

    getReports(selectedReportDate)
      .then(({ reports: nextReports }) => {
        if (!cancelled) setReports(nextReports)
      })
      .catch((requestError) => {
        if (cancelled) return
        if (requestError.status === 401) {
          onSessionExpired()
          return
        }
        setReportError(requestError.message || 'Could not load glucose reports.')
      })
      .finally(() => {
        if (!cancelled) setReportLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [selectedReportDate, reportRefreshKey, onSessionExpired])

  function openNewForm() {
    setEditingId(null)
    setDraft({ date: todayUtc(), timeSlot: 'MORNING', value: '' })
    setFormError('')
    setFormOpen(true)
    setNotice('')
    setNoticeIsError(false)
  }

  function openEditForm(reading) {
    setEditingId(reading.id)
    setDraft({
      date: String(reading.readingDate).slice(0, 10),
      timeSlot: reading.timeSlot,
      value: String(reading.value),
    })
    setFormError('')
    setFormOpen(true)
    setNotice('')
    setNoticeIsError(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleSave(event) {
    event.preventDefault()
    setFormError('')
    const validationMessage = validateReadingDraft(draft, readings, editingId)
    if (validationMessage) {
      setFormError(validationMessage)
      return
    }

    setFormBusy(true)
    const payload = {
      date: draft.date,
      timeSlot: draft.timeSlot,
      value: Number(draft.value),
    }
    try {
      if (editingId) {
        const { reading } = await updateReading(editingId, payload)
        onReadingsChange((current) => sortReadings(
          current.map((item) => item.id === editingId ? reading : item),
        ))
        setNotice('Your reading has been updated.')
      } else {
        const { reading } = await createReading(payload)
        onReadingsChange((current) => sortReadings([...current, reading]))
        setNotice('Your reading has been saved.')
      }
      setReportRefreshKey((current) => current + 1)
      setNoticeIsError(false)
      setFormOpen(false)
      setEditingId(null)
    } catch (requestError) {
      if (requestError.status === 401) {
        onSessionExpired()
        return
      }
      setFormError(requestError.message || 'Could not save this reading. Please try again.')
    } finally {
      setFormBusy(false)
    }
  }

  async function handleDelete(reading) {
    if (!window.confirm(`Delete the ${slotLabel(reading.timeSlot).toLowerCase()} reading of ${reading.value} mg/dl?`)) {
      return
    }
    setDeletingId(reading.id)
    setNotice('')
    setNoticeIsError(false)
    try {
      await deleteReading(reading.id)
      onReadingsChange((current) => current.filter((item) => item.id !== reading.id))
      setReportRefreshKey((current) => current + 1)
      setNotice('The reading has been deleted.')
      if (editingId === reading.id) setFormOpen(false)
    } catch (requestError) {
      if (requestError.status === 401) {
        onSessionExpired()
        return
      }
      setNotice(requestError.message || 'Could not delete this reading. Please try again.')
      setNoticeIsError(true)
    } finally {
      setDeletingId(null)
    }
  }

  async function handleLogout() {
    setLogoutBusy(true)
    try {
      await onLogout()
    } catch (requestError) {
      setNotice(requestError.message || 'Could not sign out. Please try again.')
      setNoticeIsError(true)
    } finally {
      setLogoutBusy(false)
    }

  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="Sweety home">
          <span className="brand-mark">s</span>
          <span>Sweety</span>
        </a>
        <div className="sidebar-nav">
          <span className="nav-caption">YOUR SPACE</span>
          <a className="nav-link nav-link-active" href="#overview">
            <span className="nav-icon" aria-hidden="true">⌂</span> Overview
          </a>
          <a className="nav-link" href="#readings">
            <span className="nav-icon nav-icon-pulse" aria-hidden="true">⌁</span> Readings
          </a>
          <a className="nav-link" href="#reports">
            <span className="nav-icon" aria-hidden="true">▤</span> Reports
          </a>
        </div>
        <div className="sidebar-tip">
          <span className="tip-sparkle" aria-hidden="true">✦</span>
          <p>Every check-in is a step toward knowing yourself better.</p>
        </div>
        <div className="sidebar-footer">
          <div className="user-avatar">{user?.name?.slice(0, 1).toUpperCase() ?? 'S'}</div>
          <div className="user-details">
            <strong>{user?.name ?? 'Your account'}</strong>
            <span>{user?.email ?? 'Private health space'}</span>
          </div>
          <button
            aria-label="Sign out"
            className="logout-icon"
            disabled={logoutBusy}
            onClick={handleLogout}
            title="Sign out"
            type="button"
          >
            ↗
          </button>
        </div>
      </aside>

      <main className="dashboard-main" id="overview">
        <header className="topbar">
          <div className="mobile-brand">
            <a className="brand" href="/" aria-label="Sweety home">
              <span className="brand-mark">s</span><span>Sweety</span>
            </a>
          </div>
          <span className="topbar-date">{formatDate(todayUtc())}</span>
          <div className="topbar-actions">
            <button className="button button-primary add-reading-button" onClick={openNewForm} type="button">
              <span aria-hidden="true">＋</span> Add reading
            </button>
            <button className="mobile-logout" disabled={logoutBusy} onClick={handleLogout} type="button">
              Sign out
            </button>
          </div>
        </header>

        <div className="dashboard-content">
          <section className="welcome-row">
            <div>
              <span className="eyebrow">YOUR HEALTH, AT A GLANCE</span>
              <h1>{user?.name ? `Hello, ${user.name.split(' ')[0]}.` : 'Your daily overview.'}</h1>
              <p>A little snapshot of your glucose journey so far.</p>
            </div>
            <div className="welcome-flower" aria-hidden="true">✿</div>
          </section>

          <ErrorMessage>{pageError}</ErrorMessage>
          {notice && (
            <p className={`notice-message${noticeIsError ? ' notice-error' : ''}`} role={noticeIsError ? 'alert' : 'status'}>
              {notice}
            </p>
          )}

          {formOpen && (
            <ReadingForm
              busy={formBusy}
              draft={draft}
              editing={Boolean(editingId)}
              error={formError}
              onClose={() => setFormOpen(false)}
              onSubmit={handleSave}
              setDraft={setDraft}
            />
          )}

          <section className="summary-grid" aria-label="Reading summary">
            <SummaryCard
              accent="summary-lilac"
              detail={metrics.latest ? `${slotLabel(metrics.latest.timeSlot)} · ${formatDate(String(metrics.latest.readingDate).slice(0, 10))}` : 'Your most recent check-in'}
              icon="↗"
              label="Latest reading"
              value={metrics.latest ? <>{metrics.latest.value}<small> mg/dl</small></> : '—'}
            />
            <SummaryCard
              accent="summary-peach"
              detail={metrics.count ? `Across ${metrics.count} ${metrics.count === 1 ? 'reading' : 'readings'}` : 'Waiting for your first reading'}
              icon="◌"
              label="Average glucose"
              value={metrics.average === null ? '—' : <>{metrics.average.toFixed(1)}<small> mg/dl</small></>}
            />
            <SummaryCard
              accent="summary-mint"
              detail="You’re building a helpful picture"
              icon="♡"
              label="Readings logged"
              value={metrics.count}
            />
          </section>

          <section className="panel reports-panel" id="reports" aria-labelledby="reports-title">
            <div className="panel-heading reports-heading">
              <div>
                <span className="eyebrow">PERIOD SUMMARIES</span>
                <h2 id="reports-title">Glucose reports</h2>
                <p>Review your readings across the selected day and calendar months.</p>
              </div>
              <label className="field report-date-picker">
                <span>Daily report date <small>UTC</small></span>
                <input
                  max={todayUtc()}
                  onChange={(event) => setSelectedReportDate(event.target.value)}
                  type="date"
                  value={selectedReportDate}
                />
              </label>
            </div>
            <p className="report-utc-note">
              Month-to-date and previous-month periods use UTC calendar boundaries.
            </p>
            {reportError && <ErrorMessage>{reportError}</ErrorMessage>}
            {reportLoading ? (
              <p className="report-loading" role="status">Loading reports…</p>
            ) : reports && (
              <div className="reports-grid">
                <ReportCard report={reports.daily} showReadings title="Daily" />
                <ReportCard report={reports.monthToDate} title="Month to date" />
                <ReportCard report={reports.previousMonth} title="Previous month" />
              </div>
            )}
          </section>

          <section className="content-grid">
            <article className="panel trend-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">YOUR PATTERN</span>
                  <h2>Glucose trend</h2>
                  <p>Daily averages from your recent reading dates</p>
                </div>
                <span className="trend-badge">mg/dl</span>
              </div>
              <TrendChart readings={orderedReadings} />
            </article>

            <article className="panel insight-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">A GENTLE REMINDER</span>
                  <h2>Keep showing up</h2>
                </div>
                <span className="insight-icon" aria-hidden="true">✦</span>
              </div>
              <p className="insight-copy">
                Your readings are one part of your health story. Keep logging
                them to make patterns easier to discuss with your care team.
              </p>
              <button className="insight-link" onClick={openNewForm} type="button">
                Add today’s reading <span aria-hidden="true">→</span>
              </button>
              <div className="insight-decoration" aria-hidden="true">✿</div>
            </article>
          </section>

          <section className="panel readings-panel" id="readings">
            <div className="panel-heading readings-heading">
              <div>
                <span className="eyebrow">YOUR LOGBOOK</span>
                <h2>Recent readings</h2>
                <p>{metrics.count ? `${metrics.count} ${metrics.count === 1 ? 'entry' : 'entries'} · newest first` : 'Your readings will be kept here.'}</p>
              </div>
              <div className="readings-heading-actions">
                <button className="button button-quiet refresh-button" onClick={onRefresh} type="button" aria-label="Refresh readings">
                  ↻ <span>Refresh</span>
                </button>
                <button className="button button-outline" onClick={openNewForm} type="button">
                  ＋ <span>Add reading</span>
                </button>
              </div>
            </div>
            {orderedReadings.length === 0 ? (
              <div className="empty-readings">
                <div className="empty-illustration" aria-hidden="true"><span>♡</span></div>
                <h3>A fresh start</h3>
                <p>No readings yet. When you’re ready, add your first glucose check-in.</p>
                <button className="button button-primary" onClick={openNewForm} type="button">Add your first reading</button>
              </div>
            ) : (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Date</th><th>Time slot</th><th>Glucose</th><th><span className="sr-only">Actions</span></th></tr>
                    </thead>
                    <tbody>
                      {visibleReadings.map((reading) => (
                        <ReadingRow
                          deleting={deletingId === reading.id}
                          key={reading.id}
                          onDelete={handleDelete}
                          onEdit={openEditForm}
                          reading={reading}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
                {orderedReadings.length > 6 && (
                  <button className="show-more-button" onClick={() => setShowAll(!showAll)} type="button">
                    {showAll ? 'Show recent only' : `Show all ${orderedReadings.length} readings`}
                    <span aria-hidden="true">{showAll ? '↑' : '↓'}</span>
                  </button>
                )}
              </>
            )}
          </section>
          <footer className="dashboard-footer">
            <span>Take it one day at a time.</span>
            <span>For personal tracking, not a medical diagnosis.</span>
          </footer>
        </div>
      </main>
    </div>
  )
}

function App() {
  const [sessionState, setSessionState] = useState('checking')
  const [user, setUser] = useState(null)
  const [readings, setReadings] = useState([])
  const [pageError, setPageError] = useState('')

  const handleSessionExpired = useCallback(() => {
    setUser(null)
    setReadings([])
    setSessionState('anonymous')
    setPageError('')
  }, [])

  const checkSession = useCallback(async () => {
    setSessionState('checking')
    setPageError('')
    try {
      const response = await getReadings()
      setReadings(sortReadings(response.readings))
      setSessionState('authenticated')
    } catch (error) {
      if (error.status === 401) {
        setSessionState('anonymous')
        return
      }
      setPageError(error.message || 'We could not connect to your account.')
      setSessionState('unavailable')
    }
  }, [])

  useEffect(() => {
    void checkSession()
  }, [checkSession])

  async function handleAuthenticated(authenticatedUser) {
    setUser(authenticatedUser)
    setSessionState('authenticated')
    setPageError('')
    try {
      const response = await getReadings()
      setReadings(sortReadings(response.readings))
    } catch (error) {
      if (error.status === 401) {
        setSessionState('anonymous')
        setUser(null)
        throw new Error('Your session could not be verified. Please sign in again.')
      }
      setPageError(error.message || 'You signed in, but readings could not be loaded.')
    }
  }

  async function refreshReadings() {
    setPageError('')
    try {
      const response = await getReadings()
      setReadings(sortReadings(response.readings))
    } catch (error) {
      if (error.status === 401) {
        setUser(null)
        setSessionState('anonymous')
      } else {
        setPageError(error.message || 'Could not refresh readings.')
      }
    }
  }

  async function handleLogout() {
    try {
      await logout()
    } catch (error) {
      if (error.status !== 401) throw error
    }
    setUser(null)
    setReadings([])
    setSessionState('anonymous')
    setPageError('')
  }

  if (sessionState === 'checking') return <LoadingScreen />

  if (sessionState === 'unavailable') {
    return (
      <main className="screen-state">
        <div className="loading-mark error-mark" aria-hidden="true">!</div>
        <h1>We can’t reach Sweety right now</h1>
        <p>{pageError}</p>
        <button className="button button-primary" onClick={() => void checkSession()} type="button">Try again</button>
      </main>
    )
  }

  if (sessionState === 'anonymous') {
    return <AuthScreen onAuthenticated={handleAuthenticated} />
  }

  return (
    <Dashboard
      onLogout={handleLogout}
      onReadingsChange={setReadings}
      onRefresh={() => void refreshReadings()}
      onSessionExpired={handleSessionExpired}
      pageError={pageError}
      readings={readings}
      user={user}
    />
  )
}

export default App
