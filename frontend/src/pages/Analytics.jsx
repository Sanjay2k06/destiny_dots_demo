import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts'
import {
  FiActivity as Activity,
  FiBarChart2 as BarChart3,
  FiBookOpen as BookOpen,
  FiCode as Code2,
  FiMessageSquare as MessageSquare,
  FiTrendingUp as TrendingUp,
} from 'react-icons/fi'
import Loader from '../components/Loader'
import {
  EmptyState,
  ErrorBanner,
  PageHeader,
  StatCard,
} from '../components/ui/DesignSystem'
import { getAnalyticsOverview } from '../services/analyticsService'

const COLORS = ['#6c38d9', '#885ee2', '#a98be9', '#5b2bc2', '#cbb8f3']

function ChartCard({ title, subtitle, hasData, emptyText, children }) {
  return (
    <div className="surface-card p-5 flex flex-col">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {hasData ? (
        <div className="h-64 w-full">{children}</div>
      ) : (
        <div className="h-64 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4">
          <BarChart3 className="w-7 h-7 text-slate-300 mb-2" />
          <p className="text-xs font-medium text-slate-500 max-w-xs">{emptyText}</p>
        </div>
      )}
    </div>
  )
}

export default function Analytics() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadAnalytics = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await getAnalyticsOverview()
      setData(res.data)
    } catch {
      setError('Could not load performance analytics. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAnalytics()
  }, [])

  const combinedInterviewTraits =
    data?.communication_trend?.map((c, idx) => ({
      date: c.date,
      communication: c.score,
      technical: data.technical_trend?.[idx]?.score ?? 0,
    })) || []

  const totalActivity =
    (data?.total_interviews_completed || 0) +
    (data?.total_tests_taken || 0) +
    (data?.total_coding_completed || 0)

  const latestInterview = data?.interview_score_trend?.at(-1)?.score
  const latestTest = data?.test_score_trend?.at(-1)?.score

  return (
    <div className="space-y-6">
          <PageHeader
            eyebrow="Progress Intelligence"
            title="Performance Analytics"
            subtitle="Track longitudinal interview readiness, communication vs technical balance, aptitude accuracy, and coding consistency."
            actions={
              <Link
                to="/results"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                View Scorecards
              </Link>
            }
          />

          {error && (
            <div className="mb-6">
              <ErrorBanner message={error} onRetry={loadAnalytics} />
            </div>
          )}

          {loading ? (
            <Loader text="Analyzing performance trends..." />
          ) : !data || totalActivity === 0 ? (
            <div className="surface-card">
              <EmptyState
                icon={Activity}
                title="Not enough trend data yet"
                description="Complete at least one AI Interview, Aptitude Test, or Coding Arena session to unlock score progression charts."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Link
                      to="/interviews"
                      className="px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold transition"
                    >
                      Start AI Interview
                    </Link>
                    <Link
                      to="/coding"
                      className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                    >
                      Open Coding Arena
                    </Link>
                  </div>
                }
              />
            </div>
          ) : (
            <div className="space-y-6">
              {/* KPI Overview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  icon={MessageSquare}
                  label="Completed Interviews"
                  value={data.total_interviews_completed}
                  sublabel={latestInterview !== undefined ? `Latest score: ${Math.round(latestInterview)}%` : 'No interview yet'}
                  tone="indigo"
                />
                <StatCard
                  icon={BookOpen}
                  label="Tests Submitted"
                  value={data.total_tests_taken}
                  sublabel={latestTest !== undefined ? `Latest score: ${Math.round(latestTest)}%` : 'No test yet'}
                  tone="blue"
                />
                <StatCard
                  icon={Code2}
                  label="Coding Sessions"
                  value={data.total_coding_completed}
                  sublabel="Evaluated coding rounds"
                  tone="emerald"
                />
                <StatCard
                  icon={TrendingUp}
                  label="Total Sessions"
                  value={totalActivity}
                  sublabel="Contributing to analytics"
                  tone="amber"
                />
              </div>

              {/* Trend Charts Row 1 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <ChartCard
                  title="Interview Overall Score Trend"
                  subtitle="Session-over-session progression across AI interviews"
                  hasData={(data.interview_score_trend?.length || 0) > 0}
                  emptyText="Complete an AI Interview to plot your interview trajectory."
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.interview_score_trend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8e5f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6e697d' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6e697d' }} />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="score"
                        name="Overall (%)"
                        stroke="#6c38d9"
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: '#6c38d9' }}
                        activeDot={{ r: 6 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard
                  title="Communication vs Technical Depth"
                  subtitle="Comparison across completed interviews"
                  hasData={combinedInterviewTraits.length > 0}
                  emptyText="Communication and technical sub-scores appear after interview evaluations."
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={combinedInterviewTraits}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8e5f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6e697d' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6e697d' }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line
                        type="monotone"
                        dataKey="communication"
                        name="Communication"
                        stroke="#a98be9"
                        strokeWidth={2.2}
                        dot={{ r: 3.5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="technical"
                        name="Technical"
                        stroke="#6c38d9"
                        strokeWidth={2.2}
                        dot={{ r: 3.5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>
              </div>

              {/* Trend Charts Row 2 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <ChartCard
                  title="Aptitude Test Score Trend"
                  subtitle="Timed MCQs across quantitative, logical, and verbal tracks"
                  hasData={(data.test_score_trend?.length || 0) > 0}
                  emptyText="Submit a timed aptitude test to visualize test accuracy over time."
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.test_score_trend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8e5f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6e697d' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6e697d' }} />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="score"
                        name="Test Score (%)"
                        stroke="#6c38d9"
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: '#6c38d9' }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard
                  title="Coding Arena Score Trend"
                  subtitle="Weighted Judge0 pass scores per coding round"
                  hasData={(data.coding_score_trend?.length || 0) > 0}
                  emptyText="Finish a Coding Arena session to track algorithmic solve performance."
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.coding_score_trend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8e5f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6e697d' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6e697d' }} />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="score"
                        name="Coding Score (%)"
                        stroke="#885ee2"
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: '#885ee2' }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>
              </div>

              {/* Breakdown Row 3 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <ChartCard
                  title="Category Average Performance"
                  subtitle="Mean score grouped by assessment category"
                  hasData={(data.category_pie?.length || 0) > 0}
                  emptyText="Category averages populate after your first submitted test."
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.category_pie}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8e5f0" />
                      <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#6e697d' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6e697d' }} />
                      <Tooltip />
                      <Bar dataKey="average_score" name="Average (%)" fill="#6c38d9" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard
                  title="Interview Track Mix"
                  subtitle="Distribution between Technical and HR / Behavioural sessions"
                  hasData={(data.interview_type_pie?.length || 0) > 0}
                  emptyText="Complete Technical or HR interviews to see track distribution."
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.interview_type_pie}
                        dataKey="count"
                        nameKey="type"
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={90}
                        paddingAngle={3}
                        label
                      >
                        {data.interview_type_pie.map((_, idx) => (
                          <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </ChartCard>
              </div>
            </div>
          )}
    </div>
  )
}
