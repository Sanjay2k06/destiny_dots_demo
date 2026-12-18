import { motion } from 'framer-motion'
import { FiAlertCircle, FiRefreshCw } from 'react-icons/fi'

const BADGE_VARIANTS = {
  success: 'bg-primary-50 text-primary-700 border-primary-200',
  warning: 'bg-slate-100 text-slate-700 border-slate-200',
  danger: 'bg-slate-100 text-slate-900 border-slate-300',
  info: 'bg-primary-50 text-primary-700 border-primary-200',
  purple: 'bg-primary-100 text-primary-800 border-primary-200',
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
}

export function StatusBadge({ variant = 'neutral', dot = false, children, className = '' }) {
  const cls = BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap ${cls} ${className}`}
    >
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
      {children}
    </span>
  )
}

export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-4 border-b border-slate-200/70">
      <div className="space-y-1 max-w-3xl">
        {eyebrow && (
          <p className="text-xs font-bold uppercase tracking-wider text-primary-600">{eyebrow}</p>
        )}
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm sm:text-base text-slate-600 leading-relaxed">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3 shrink-0">{actions}</div>}
    </div>
  )
}

export function StatCard({ icon: Icon, label, value, sublabel, tone = 'violet', delay = 0 }) {
  const iconTone = {
    violet: 'bg-primary-50 text-primary-600 border-primary-200',
    blue: 'bg-primary-50 text-primary-600 border-primary-200',
    emerald: 'bg-primary-50 text-primary-600 border-primary-200',
    indigo: 'bg-primary-50 text-primary-600 border-primary-200',
    amber: 'bg-slate-100 text-slate-700 border-slate-200',
    rose: 'bg-slate-100 text-slate-700 border-slate-200',
  }[tone] || 'bg-primary-50 text-primary-600 border-primary-200'

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.2 }}
      className="surface-card p-5 sm:p-6 flex items-start justify-between gap-4"
    >
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1.5">{value}</p>
        {sublabel && <p className="text-xs sm:text-sm text-slate-500 mt-1">{sublabel}</p>}
      </div>
      {Icon && (
        <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${iconTone}`}>
          <Icon className="text-xl" />
        </div>
      )}
    </motion.div>
  )
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null
  return (
    <div className="bg-slate-100 border border-slate-300 text-slate-900 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2.5">
        <FiAlertCircle className="text-lg shrink-0 text-primary-600" />
        <span className="font-medium">{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5 transition"
        >
          <FiRefreshCw /> Retry
        </button>
      )}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="surface-card p-10 sm:p-12 text-center flex flex-col items-center">
      {Icon && (
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3.5">
          <Icon className="text-2xl" />
        </div>
      )}
      <h3 className="text-base sm:text-lg font-bold text-slate-900">{title}</h3>
      {description && <p className="text-sm text-slate-500 mt-1.5 max-w-lg leading-relaxed">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  onConfirm,
  onCancel,
  busy = false,
}) {
  if (!open) return null
  const btnCls =
    tone === 'danger'
      ? 'bg-slate-900 hover:bg-slate-800 text-white'
      : 'bg-primary-600 hover:bg-primary-700 text-white'
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.16 }}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4"
      >
        <h3 className="text-lg font-bold text-slate-900">{title}</h3>
        <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60 transition ${btnCls}`}
          >
            {busy ? 'Please wait...' : confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
  )
}
