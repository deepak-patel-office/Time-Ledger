import { useMemo, useState } from 'react'
import { Calculator } from 'lucide-react'
import {
  computeDailyCheckoutFromCheckIn,
  computeRecommendedCheckout,
  computeWeekMarginAtExit,
  earliestCheckInMs,
} from '../../lib/coverage'
import { combineDateAndTime, formatDurationMs, toTimeInputValue } from '../../lib/date'
import type { DayStats, ISODate, Session, Settings, TimeOffEntry } from '../../types'
import { Modal } from '../shared/Modal'

export function canUseExitPlanner(
  date: ISODate,
  openSession: Session | null | undefined,
  canTrackTime: boolean,
  targetMs: number,
): boolean {
  return canTrackTime && targetMs > 0 && openSession?.date === date
}

function defaultExitValue(
  stats: DayStats,
  sessions: Session[],
  now: number,
  openSession: Session | null | undefined,
  dailyTargetHours: number,
  settings: Settings,
  timeOff: TimeOffEntry[],
): string {
  if (openSession?.date === stats.date) {
    const weekRec = computeRecommendedCheckout(stats.date, sessions, settings, now, timeOff)
    if (weekRec) return toTimeInputValue(weekRec.checkoutAt)
    const at = computeDailyCheckoutFromCheckIn(openSession, stats, dailyTargetHours, now)
    return toTimeInputValue(at)
  }
  const daySessions = sessions
    .filter((s) => s.date === stats.date)
    .sort((a, b) => a.checkIn - b.checkIn)
  const last = daySessions[daySessions.length - 1]
  if (last?.checkOut != null) return toTimeInputValue(last.checkOut)
  return toTimeInputValue(now)
}

function ExitPlannerForm({
  stats,
  sessions,
  now,
  openSession,
  dailyTargetHours,
  settings,
  timeOff,
}: {
  stats: DayStats
  sessions: Session[]
  now: number
  openSession: Session | null | undefined
  dailyTargetHours: number
  settings: Settings
  timeOff: TimeOffEntry[]
}) {
  const ready = canUseExitPlanner(stats.date, openSession, true, stats.targetMs)

  const [exitTime, setExitTime] = useState(() =>
    defaultExitValue(stats, sessions, now, openSession, dailyTargetHours, settings, timeOff),
  )

  const { projection, exitBeforeCheckIn, invalidExitTime } = useMemo(() => {
    if (!ready) {
      return { projection: null, exitBeforeCheckIn: false, invalidExitTime: false }
    }
    const exitAtMs = combineDateAndTime(stats.date, exitTime)
    if (exitAtMs == null) {
      return { projection: null, exitBeforeCheckIn: false, invalidExitTime: true }
    }
    const checkInMs = earliestCheckInMs(stats.date, sessions)
    if (checkInMs != null && exitAtMs < checkInMs) {
      return { projection: null, exitBeforeCheckIn: true, invalidExitTime: false }
    }
    return {
      projection: computeWeekMarginAtExit(stats.date, sessions, settings, now, timeOff, exitAtMs),
      exitBeforeCheckIn: false,
      invalidExitTime: false,
    }
  }, [exitTime, now, ready, sessions, settings, stats.date, timeOff])

  if (!ready) {
    return (
      <div className="rounded-[var(--radius)] border border-[var(--warn-border)] bg-[var(--warn-soft)] p-4 text-sm text-[var(--text)]">
        <p className="font-semibold text-[var(--warn)]">Check in required</p>
        <p className="mt-1 text-[var(--text-muted)]">
          Use <strong className="font-semibold text-[var(--text)]">Check in</strong> on today&apos;s card first.
          Exit planner needs your punch-in time to compare your planned leave against this week&apos;s target.
        </p>
      </div>
    )
  }

  const outcome =
    invalidExitTime
      ? { text: 'Enter a valid time', tone: 'muted' as const }
      : exitBeforeCheckIn
        ? { text: "You can't exit before your check-in time.", tone: 'error' as const }
        : projection == null
          ? { text: 'Could not compute week balance', tone: 'muted' as const }
          : projection.marginMs > 0
          ? {
              text: `${formatDurationMs(projection.marginMs)} overtime`,
              tone: 'good' as const,
            }
          : projection.marginMs < 0
            ? {
                text: `${formatDurationMs(-projection.marginMs)} to cover`,
                tone: 'warn' as const,
              }
            : { text: formatDurationMs(0), tone: 'muted' as const }

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--text-muted)]">
        Please select your planned exit time. We will estimate the coverage or overtime required based on your
        selected exit time.
      </p>

      <div>
        <label htmlFor="exit-planner-time" className="mb-1.5 block text-sm font-medium text-[var(--text)]">
          Leave at
        </label>
        <input
          id="exit-planner-time"
          type="time"
          value={exitTime}
          onChange={(e) => setExitTime(e.target.value)}
          className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-base font-semibold text-[var(--text)]"
        />
      </div>

      <div
        className={`rounded-[var(--radius)] border p-3 ${
          outcome.tone === 'good'
            ? 'tone-good'
            : outcome.tone === 'warn'
              ? 'tone-warn'
              : outcome.tone === 'error'
                ? 'tone-warn'
                : 'app-tile'
        }`}
      >
        <p className="app-label">You have</p>
        <p
          className={`mt-1 text-lg font-bold ${
            outcome.tone === 'good'
              ? 'text-[var(--good)]'
              : outcome.tone === 'warn' || outcome.tone === 'error'
                ? 'text-[var(--warn)]'
                : 'text-[var(--text)]'
          }`}
        >
          {outcome.text}
        </p>
      </div>
    </div>
  )
}

export function ExitPlannerModal({
  onClose,
  stats,
  sessions,
  now,
  openSession,
  dailyTargetHours,
  settings,
  timeOff,
}: {
  onClose: () => void
  stats: DayStats
  sessions: Session[]
  now: number
  openSession: Session | null | undefined
  dailyTargetHours: number
  settings: Settings
  timeOff: TimeOffEntry[]
}) {
  return (
    <Modal title="Exit planner" onClose={onClose}>
      <ExitPlannerForm
        stats={stats}
        sessions={sessions}
        now={now}
        openSession={openSession}
        dailyTargetHours={dailyTargetHours}
        settings={settings}
        timeOff={timeOff}
      />
    </Modal>
  )
}

export function ExitPlannerTrigger({
  onClick,
}: {
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open exit planner"
      title="Exit planner"
      className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] text-[var(--accent)] hover:bg-[var(--accent-soft)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
    >
      <Calculator className="h-4 w-4" />
    </button>
  )
}