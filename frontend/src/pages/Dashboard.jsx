import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  FiClipboard, FiVideo, FiCode, FiUsers, FiArrowRight, FiBookOpen,
  FiAward, FiCheckCircle, FiFileText, FiTrendingUp,
} from 'react-icons/fi'
import AnimatedCounter from '../components/AnimatedCounter'
import { useAuth } from '../context/AuthContext'
import * as resultsService from '../services/resultsService'
import * as historyService from '../services/historyService'
import * as resumeService from '../services/resumeService'
import { PageHeader, StatCard, StatusBadge } from '../components/ui/DesignSystem'

const ROUNDS = [
  {
    key: 'aptitude',
    title: 'Aptitude Assessment',
    desc: 'Timed Quantitative, Logical, Verbal & DI levels with autosave & explanations.',
    to: '/take-test',
    icon: FiClipboard,
    tone: 'bg-primary-50 text-primary-600 border-primary-200',
    bar: 'bg-primary-600',
  },
  {
    key: 'coding',
    title: 'Coding Arena',
    desc: '78 DSA problems across Easy, Medium & Hard with Monaco IDE & hidden test suites.',
    to: '/coding',
    icon: FiCode,
    tone: 'bg-primary-50 text-primary-600 border-primary-200',
    bar: 'bg-primary-600',
  },
  {
    key: 'technical',
    title: 'Technical AI Interview',
    desc: 'Adaptive, RAG-grounded discussion of your projects, skills, and architecture.',
    to: '/interviews?round=technical',
    icon: FiVideo,
    tone: 'bg-primary-50 text-primary-600 border-primary-200',
    bar: 'bg-primary-600',
  },
  {
    key: 'hr',
    title: 'HR & Behavioural AI',
    desc: 'STAR-evaluated behavioural round tailored to company values and role fit.',
    to: '/interviews?round=hr',
    icon: FiUsers,
    tone: 'bg-primary-50 text-primary-600 border-primary-200',
    bar: 'bg-primary-600',
  },
]

export default function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [summary, setSummary] = useState(null)
  const [recent, setRecent] = useState([])
  const [latestResume, setLatestResume] = useState(null)

  useEffect(() => {
    resultsService.getResultSummary().then((res) => setSummary(res.data)).catch(() => {})
    historyService.getHistory().then((res) => setRecent((res.data || []).slice(0, 6))).catch(() => {})
    resumeService.getMyResumes().then((res) => setLatestResume((res.data || [])[0] || null)).catch(() => {})
  }, [])

  const readinessParts = [
    summary?.average_interview_score || 0,
    summary?.average_test_score || 0,
    summary?.round_progress?.coding?.avg_score || 0,
    latestResume?.resume_score || 0,
  ].filter((v) => v > 0)
  const readinessScore = readinessParts.length
    ? Math.round(readinessParts.reduce((a, b) => a + b, 0) / readinessParts.length)
    : 0

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Candidate Workspace"
        title={`Welcome back, ${user?.first_name || user?.username}`}
        subtitle="Monitor your interview readiness across Aptitude, Coding, Technical, and HR rounds."
        actions={
          <>
            <Link
              to="/resume"
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FiFileText /> Resume & RAG
            </Link>
            <Link
              to="/interviews"
              className="px-4 py-2 rounded-xl bg-primary-600 text-white hover:bg-primary-700 text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
            >
              Start AI Interview <FiArrowRight />
            </Link>
          </>
        }
      />

      {/* Readiness & KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          icon={FiTrendingUp}
          label="Interview Readiness"
          value={<AnimatedCounter value={readinessScore} suffix="%" />}
          sublabel={readinessParts.length ? `Across ${readinessParts.length} active signals` : 'Complete a round to calibrate'}
          tone="blue"
        />
        <StatCard
          icon={FiCheckCircle}
          label="Completed Interviews"
          value={<AnimatedCounter value={summary?.total_interviews_completed || 0} />}
          sublabel={`${summary?.total_partial_attempts || 0} partial reports`}
          tone="emerald"
          delay={0.04}
        />
        <StatCard
          icon={FiClipboard}
          label="Aptitude Avg"
          value={<AnimatedCounter value={Math.round(summary?.average_test_score || 0)} suffix="%" />}
          sublabel={`${summary?.total_tests_taken || 0} tests taken`}
          tone="indigo"
          delay={0.08}
        />
        <StatCard
          icon={FiCode}
          label="Coding High Score"
          value={<AnimatedCounter value={Math.round(summary?.highest_coding_score || 0)} suffix="%" />}
          sublabel={`${summary?.total_coding_sessions || 0} coding sessions`}
          tone="amber"
          delay={0.12}
        />
        <StatCard
          icon={FiAward}
          label="Peak Interview"
          value={<AnimatedCounter value={Math.round(summary?.highest_interview_score || 0)} suffix="%" />}
          sublabel={`${summary?.total_attempts || 0} total attempts`}
          tone="rose"
          delay={0.16}
        />
      </div>

      {/* Assessment Rounds */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Assessment & Interview Rounds</h2>
          <span className="text-xs text-slate-500">Attempt any round independently</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {ROUNDS.map((r, i) => {
            const prog = summary?.round_progress?.[r.key] || { attempts: 0, avg_score: 0 }
            return (
              <motion.div
                key={r.key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                whileHover={{ y: -3 }}
                onClick={() => navigate(r.to)}
                className="cursor-pointer surface-card p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-primary-300 transition group"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className={`w-11 h-11 rounded-xl border flex items-center justify-center ${r.tone}`}>
                      <r.icon className="text-xl" />
                    </div>
                    <span className="text-xs font-semibold text-slate-400">{prog.attempts} attempts</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-slate-900 group-hover:text-primary-700 transition">{r.title}</h3>
                    <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">{r.desc}</p>
                  </div>
                </div>
                <div className="space-y-2.5 pt-3 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Avg performance</span>
                    <span className="font-bold text-slate-900">{prog.avg_score}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${r.bar} rounded-full`} style={{ width: `${Math.min(100, prog.avg_score || 0)}%` }} />
                  </div>
                  <p className="text-primary-600 font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 group-hover:gap-2 transition-all pt-0.5">
                    Launch Round <FiArrowRight />
                  </p>
                </div>
              </motion.div>
            )
          })}
        </div>
      </div>

      {/* Activity + Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 surface-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Recent Preparation Activity</h2>
              <p className="text-xs text-slate-500">Resume interrupted rounds or open full evaluation reports.</p>
            </div>
            <Link to="/history" className="text-xs font-semibold text-primary-600 hover:underline">Full History</Link>
          </div>

          {recent.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No attempts yet. Start any round above to track progress.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 pr-3">Round</th>
                    <th className="py-2.5 pr-3">Target</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 pr-3">Score</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recent.map((item) => (
                    <tr key={`${item.type}-${item.id}`} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3 font-semibold capitalize text-slate-800">{item.category}</td>
                      <td className="py-3 pr-3 text-xs text-slate-500">
                        {[item.company_name, item.role_title].filter(Boolean).join(' · ') || 'General'}
                      </td>
                      <td className="py-3 pr-3">
                        <StatusBadge
                          variant={item.status === 'completed' ? 'success' : item.status === 'in_progress' ? 'info' : 'warning'}
                        >
                          {item.status.replace('_', ' ')}
                        </StatusBadge>
                      </td>
                      <td className="py-3 pr-3 font-bold text-primary-600">{item.status !== 'in_progress' ? `${item.score}%` : '—'}</td>
                      <td className="py-3 text-right">
                        {item.type === 'interview' && (
                          <Link
                            to={item.status === 'in_progress' ? `/interviews/session/${item.id}` : `/interviews/summary/${item.id}`}
                            className="text-primary-600 hover:underline text-xs font-semibold"
                          >
                            {item.status === 'in_progress' ? 'Resume' : 'Report'}
                          </Link>
                        )}
                        {item.type === 'test' && (
                          <Link
                            to={item.status === 'in_progress' ? `/take-test/session/${item.id}` : `/test-result/${item.id}`}
                            className="text-primary-600 hover:underline text-xs font-semibold"
                          >
                            {item.status === 'in_progress' ? 'Resume' : 'Review'}
                          </Link>
                        )}
                        {item.type === 'coding' && (
                          <Link to={`/coding/${item.id}`} className="text-primary-600 hover:underline text-xs font-semibold">
                            {item.status === 'in_progress' ? 'Resume' : 'Open'}
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-5">
          {/* Resume & RAG Quick Status */}
          <div className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FiFileText className="text-primary-600" /> Resume & RAG Status
              </h2>
              <Link to="/resume" className="text-xs font-semibold text-primary-600 hover:underline">Open</Link>
            </div>
            {latestResume ? (
              <div className="text-xs space-y-2">
                <p className="font-semibold text-slate-800 truncate">{latestResume.original_filename || `Resume #${latestResume.id}`}</p>
                <div className="flex flex-wrap gap-2">
                  <StatusBadge variant="info">ATS {latestResume.resume_score}/100</StatusBadge>
                  <StatusBadge variant={latestResume.rag_indexing?.verified_in_chroma ? 'success' : 'warning'} dot>
                    {latestResume.rag_indexing?.verified_in_chroma
                      ? `RAG Indexed (${latestResume.rag_indexing.vector_count} chunks)`
                      : 'RAG Not Indexed'}
                  </StatusBadge>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Upload your PDF/DOCX resume to unlock ATS scoring and RAG-personalized interviews.</p>
            )}
          </div>

          {/* Weak Areas & Study Resources */}
          <div className="surface-card p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FiBookOpen className="text-primary-600" /> Recommended Practice
            </h2>
            {summary?.weak_topics?.length ? (
              <div className="flex flex-wrap gap-1.5">
                {summary.weak_topics.map((topic) => (
                  <StatusBadge key={topic} variant="warning">{topic}</StatusBadge>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Complete assessments to identify weak topics automatically.</p>
            )}
            <div className="space-y-2 pt-1">
              {(summary?.recommended_resources || []).slice(0, 3).map((res) => (
                <div key={res.id} className="text-xs bg-slate-50 border border-slate-100 rounded-xl p-3">
                  <p className="font-semibold text-slate-800">{res.title}</p>
                  {res.url && (
                    <a href={res.url} target="_blank" rel="noreferrer" className="text-primary-600 hover:underline font-medium">
                      Study Guide →
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
