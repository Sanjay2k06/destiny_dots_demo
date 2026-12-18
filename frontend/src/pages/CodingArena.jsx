import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import Editor from '@monaco-editor/react'
import {
  FiArrowLeft,
  FiArrowRight,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiCode,
  FiEye,
  FiHelpCircle,
  FiLayers,
  FiList,
  FiLock,
  FiPlay,
  FiRotateCcw,
  FiSave,
  FiSearch,
  FiZap,
} from 'react-icons/fi'
import * as codingService from '../services/codingService'
import Loader from '../components/Loader'
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  PageHeader,
  StatusBadge,
} from '../components/ui/DesignSystem'

const LANGUAGES = [
  { key: 'python', label: 'Python 3', monaco: 'python' },
  { key: 'javascript', label: 'JavaScript (Node)', monaco: 'javascript' },
  { key: 'java', label: 'Java (OpenJDK)', monaco: 'java' },
  { key: 'cpp', label: 'C++ (GCC)', monaco: 'cpp' },
]

const LEVEL_STYLES = {
  easy: {
    badge: 'success',
    bar: 'bg-emerald-500',
    border: 'hover:border-emerald-300',
  },
  medium: {
    badge: 'warning',
    bar: 'bg-amber-500',
    border: 'hover:border-amber-300',
  },
  hard: {
    badge: 'danger',
    bar: 'bg-rose-500',
    border: 'hover:border-rose-300',
  },
}

const HINT_META = [
  { num: 1, title: 'Hint 1 · Concept', desc: 'Small conceptual direction' },
  { num: 2, title: 'Hint 2 · Pattern', desc: 'Relevant data structure or algorithm' },
  { num: 3, title: 'Hint 3 · Approach', desc: 'Step-by-step logic without full code' },
]

export default function CodingArena() {
  const { sessionId } = useParams()
  const navigate = useNavigate()

  // Level-selection & practice browser state
  const [levels, setLevels] = useState([])
  const [selectedLevel, setSelectedLevel] = useState(null) // 'easy' | 'medium' | 'hard' | 'all' | null
  const [showProblemListDrawer, setShowProblemListDrawer] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [topicFilter, setTopicFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  // Timed session & active problems
  const [session, setSession] = useState(null)
  const [problems, setProblems] = useState([])
  const [activeIdx, setActiveIdx] = useState(0)
  const [language, setLanguage] = useState('python')
  const [codeMap, setCodeMap] = useState({})
  const [solvedMap, setSolvedMap] = useState({})
  const [hintsMap, setHintsMap] = useState({}) // { [problemId]: { '1': '...', ... } }
  const [revealingHint, setRevealingHint] = useState(null)
  const [problemSubmissions, setProblemSubmissions] = useState([])
  const [leftTab, setLeftTab] = useState('statement') // 'statement' | 'hints' | 'submissions'

  const [loading, setLoading] = useState(true)
  const [problemsLoading, setProblemsLoading] = useState(false)
  const [running, setRunning] = useState(false)
  const [savingDraft, setSavingDraft] = useState(false)
  const [draftSavedNote, setDraftSavedNote] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [remainingSeconds, setRemainingSeconds] = useState(null)
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false)
  const [startingTimed, setStartingTimed] = useState(false)
  const [timedDifficulty, setTimedDifficulty] = useState('easy')
  const [timedCount, setTimedCount] = useState(3)
  const [timedDuration, setTimedDuration] = useState(45)

  const autoSubmittedRef = useRef(false)
  const draftTimerRef = useRef(null)

  const hydrateFromProblems = useCallback((probs) => {
    const nextCode = {}
    const nextSolved = {}
    const nextHints = {}
    probs.forEach((p) => {
      const up = p.user_progress || {}
      if (up.is_solved) nextSolved[p.id] = true
      if (up.saved_code) {
        Object.entries(up.saved_code).forEach(([lang, src]) => {
          if (src) nextCode[`${p.id}:${lang}`] = src
        })
      }
      if (p.revealed_hints) {
        nextHints[p.id] = p.revealed_hints
      }
    })
    setCodeMap((prev) => ({ ...nextCode, ...prev }))
    setSolvedMap((prev) => ({ ...prev, ...nextSolved }))
    setHintsMap((prev) => ({ ...nextHints, ...prev }))
  }, [])

  const loadLevels = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await codingService.getCodingLevels()
      setLevels(res.data?.levels || [])
    } catch {
      setError('Could not load Coding Assessment levels.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (sessionId) {
      setLoading(true)
      codingService
        .getCodingSession(sessionId)
        .then((res) => {
          setSession(res.data)
          const probs = res.data.problems || []
          setProblems(probs)
          hydrateFromProblems(probs)
          const solved = {}
          ;(res.data.submissions || []).forEach((s) => {
            if (s.is_final_submit && s.verdict === 'Accepted') solved[s.problem] = true
          })
          setSolvedMap((prev) => ({ ...prev, ...solved }))
          setRemainingSeconds(res.data.status === 'in_progress' ? (res.data.remaining_seconds ?? 2700) : null)
        })
        .catch(() => setError('Could not load coding session.'))
        .finally(() => setLoading(false))
    } else {
      setSession(null)
      loadLevels()
    }
  }, [sessionId, loadLevels, hydrateFromProblems])

  const openLevelWorkspace = async (diff) => {
    setSelectedLevel(diff)
    setProblemsLoading(true)
    setError('')
    setResult(null)
    setSearchQuery('')
    setTopicFilter('all')
    setStatusFilter('all')
    setActiveIdx(0)
    try {
      const res = await codingService.getProblems({ difficulty: diff })
      const probs = res.data || []
      setProblems(probs)
      hydrateFromProblems(probs)
      if (probs[0]?.user_progress?.language) {
        setLanguage(probs[0].user_progress.language)
      }
    } catch {
      setError('Could not load problems for this level.')
    } finally {
      setProblemsLoading(false)
    }
  }

  const problem = problems[activeIdx] || null
  const codeKey = problem ? `${problem.id}:${language}` : ''
  const currentCode = problem ? (codeMap[codeKey] ?? problem.starter_code?.[language] ?? '') : ''

  // Load submissions for active problem
  useEffect(() => {
    if (!problem) return
    codingService
      .getMySubmissions(problem.id)
      .then((res) => setProblemSubmissions(res.data || []))
      .catch(() => {})
  }, [problem?.id])

  const persistDraftNow = useCallback(
    async (probId, lang, src) => {
      if (!probId) return
      setSavingDraft(true)
      try {
        await codingService.saveProblemDraft(probId, lang, src)
        setDraftSavedNote('Progress saved')
      } catch {
        // silent background save failure
      } finally {
        setSavingDraft(false)
      }
    },
    []
  )

  const handleCodeChange = (val) => {
    if (!problem) return
    const nextSrc = val ?? ''
    setCodeMap((prev) => ({ ...prev, [codeKey]: nextSrc }))
    setDraftSavedNote('')
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    draftTimerRef.current = setTimeout(() => {
      persistDraftNow(problem.id, language, nextSrc)
    }, 1500)
  }

  const selectProblemById = (pid) => {
    if (problem && codeMap[codeKey] !== undefined) {
      persistDraftNow(problem.id, language, codeMap[codeKey])
    }
    const idx = problems.findIndex((p) => p.id === pid)
    if (idx !== -1) {
      setActiveIdx(idx)
      setResult(null)
      setError('')
      setLeftTab('statement')
      const nextProb = problems[idx]
      if (nextProb?.user_progress?.language) {
        setLanguage(nextProb.user_progress.language)
      }
    }
  }

  const handleCompleteSession = useCallback(
    async (auto = false) => {
      if (!session || autoSubmittedRef.current) return
      if (auto) autoSubmittedRef.current = true
      setConfirmFinishOpen(false)
      const res = await codingService.completeCodingSession(session.id, { auto_submitted: auto })
      setSession(res.data)
    },
    [session]
  )

  useEffect(() => {
    if (remainingSeconds === null || !session || session.status !== 'in_progress') return
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          handleCompleteSession(true)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [handleCompleteSession, remainingSeconds, session])

  const startTimedSession = async (diff = timedDifficulty, cnt = timedCount, dur = timedDuration) => {
    setStartingTimed(true)
    setError('')
    try {
      const res = await codingService.startCodingSession({
        difficulty: diff,
        question_count: Number(cnt),
        duration_minutes: Number(dur),
      })
      navigate(`/coding/${res.data.id}`)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not start timed coding session.')
    } finally {
      setStartingTimed(false)
    }
  }

  const handleRevealHint = async (hintNumber) => {
    if (!problem) return
    setRevealingHint(hintNumber)
    setError('')
    try {
      const res = await codingService.revealProblemHint(problem.id, hintNumber)
      setHintsMap((prev) => ({
        ...prev,
        [problem.id]: {
          ...(prev[problem.id] || {}),
          [String(hintNumber)]: res.data.hint_text,
        },
      }))
    } catch (err) {
      setError(err.response?.data?.detail || `Could not reveal Hint ${hintNumber}.`)
    } finally {
      setRevealingHint(null)
    }
  }

  const executeCode = async (isSubmit) => {
    if (!problem) return
    setRunning(true)
    setError('')
    setResult(null)
    try {
      const payload = {
        problem_id: problem.id,
        session_id: session?.id || null,
        language,
        source_code: currentCode,
        include_ai_feedback: isSubmit,
      }
      const res = isSubmit
        ? await codingService.submitSolution(payload)
        : await codingService.runSampleTests(payload)
      setResult(res.data)
      setDraftSavedNote('Saved')
      if (isSubmit) {
        setSolvedMap((prev) => ({ ...prev, [problem.id]: true }))
        setProblems((prev) =>
          prev.map((p) =>
            p.id === problem.id
              ? { ...p, is_solved: true, user_progress: { ...(p.user_progress || {}), is_solved: true, attempted: true } }
              : p
          )
        )
        if (activeIdx < problems.length - 1) {
          setTimeout(() => {
            setActiveIdx((idx) => (idx < problems.length - 1 ? idx + 1 : idx))
          }, 1800)
        }
      }
      codingService
        .getMySubmissions(problem.id)
        .then((sRes) => setProblemSubmissions(sRes.data || []))
        .catch(() => {})
      if (session) {
        codingService
          .getCodingSession(session.id)
          .then((sRes) => setSession(sRes.data))
          .catch(() => {})
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Execution sandbox error. Please verify Judge0 service availability.')
    } finally {
      setRunning(false)
    }
  }

  const resetStarterTemplate = () => {
    if (!problem) return
    const starter = problem.starter_code?.[language] || ''
    setCodeMap((prev) => ({ ...prev, [codeKey]: starter }))
    persistDraftNow(problem.id, language, starter)
  }

  const formatTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  if (loading) return <Loader label="Loading Coding Assessment Workspace..." />

  // ======================== LEVEL SELECTION LANDING SCREEN ========================
  if (!session && !selectedLevel) {
    const totalAvailable = levels.reduce((acc, l) => acc + l.total_problems, 0)
    const totalSolved = levels.reduce((acc, l) => acc + l.solved_count, 0)

    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Structured DSA Curriculum"
          title="Coding Assessment Arena"
          subtitle="Choose a difficulty level to practice curated DSA problems with neutral starter templates, progressive hints, and genuine Judge0 hidden-case evaluation."
          actions={
            <StatusBadge variant="info">
              {totalSolved} / {totalAvailable} Solved Across All Levels
            </StatusBadge>
          }
        />

        <ErrorBanner message={error} onRetry={loadLevels} />

        {/* 3 Difficulty Level Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {levels.map((lvl) => {
            const st = LEVEL_STYLES[lvl.difficulty] || LEVEL_STYLES.medium
            const pct = lvl.total_problems ? Math.round((lvl.solved_count / lvl.total_problems) * 100) : 0
            return (
              <div
                key={lvl.difficulty}
                className={`surface-card overflow-hidden flex flex-col justify-between transition ${st.border}`}
              >
                <div>
                  <div className={`h-1.5 w-full ${st.bar}`} />
                  <div className="p-6 pb-4 border-b border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge variant={st.badge}>Level {lvl.level_number}</StatusBadge>
                      <span className="text-xs font-bold text-slate-600">
                        {lvl.total_problems} Problems
                      </span>
                    </div>
                    <h2 className="text-xl font-extrabold text-slate-900">{lvl.label}</h2>
                    <p className="text-xs sm:text-sm text-primary-700 font-semibold">{lvl.subtitle}</p>
                  </div>

                  <div className="p-6 space-y-4">
                    <p className="text-sm text-slate-600 leading-relaxed">{lvl.description}</p>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs sm:text-sm font-semibold">
                        <span className="text-slate-600">Completion Progress</span>
                        <span className="text-slate-900">
                          {lvl.solved_count}/{lvl.total_problems} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className={`h-full ${st.bar} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-xs text-slate-500">
                        {lvl.attempted_count} attempted so far
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Topic Coverage
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(lvl.topics || []).slice(0, 7).map((t) => (
                          <span
                            key={t}
                            className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-medium"
                          >
                            {t}
                          </span>
                        ))}
                        {(lvl.topics || []).length > 7 && (
                          <span className="px-2.5 py-1 rounded-md bg-slate-50 text-slate-500 text-xs font-medium">
                            +{lvl.topics.length - 7} more
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-6 pb-6 pt-2 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => openLevelWorkspace(lvl.difficulty)}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    Enter {lvl.label.split('–')[0].trim()} Bank <FiArrowRight />
                  </button>
                  <button
                    type="button"
                    disabled={startingTimed}
                    onClick={() => startTimedSession(lvl.difficulty, 3, 45)}
                    className="py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold inline-flex items-center gap-1.5 transition"
                    title="Start 45m timed mock round from this level"
                  >
                    <FiClock /> Timed
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {/* Custom Timed Coding Assessment Launcher */}
        <div className="surface-card p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-6 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-primary-600">
              Simulated Company Round
            </p>
            <h3 className="text-lg font-bold text-slate-900">Start a Timed Coding Assessment</h3>
            <p className="text-xs text-slate-500">
              Picks unseen problems from your chosen level, enforces a live countdown timer, and records hidden test verdicts to your Results & History.
            </p>
          </div>
          <div className="lg:col-span-6 flex flex-wrap items-end gap-3 justify-start lg:justify-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Difficulty</label>
              <select
                value={timedDifficulty}
                onChange={(e) => setTimedDifficulty(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white"
              >
                <option value="easy">Level 1 – Easy</option>
                <option value="medium">Level 2 – Medium</option>
                <option value="hard">Level 3 – Hard</option>
                <option value="all">Mixed All Levels</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Problems</label>
              <select
                value={timedCount}
                onChange={(e) => setTimedCount(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white"
              >
                {[2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n} Problems</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Duration</label>
              <select
                value={timedDuration}
                onChange={(e) => setTimedDuration(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white"
              >
                {[30, 45, 60, 90].map((m) => (
                  <option key={m} value={m}>{m} mins</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={startingTimed}
              onClick={() => startTimedSession(timedDifficulty, timedCount, timedDuration)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60"
            >
              <FiPlay /> {startingTimed ? 'Starting...' : 'Start Timed Round'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Filter logic for active problem list inside selected level
  const allTopics = Array.from(new Set(problems.map((p) => p.topic).filter(Boolean))).sort()
  const filteredProblems = problems.filter((p) => {
    const matchesSearch =
      !searchQuery.trim() ||
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.topic || '').toLowerCase().includes(searchQuery.toLowerCase())
    const matchesTopic = topicFilter === 'all' || p.topic === topicFilter
    const isSolved = Boolean(solvedMap[p.id] || p.user_progress?.is_solved)
    const isAttempted = Boolean(p.user_progress?.attempted)
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'solved' && isSolved) ||
      (statusFilter === 'unsolved' && !isSolved) ||
      (statusFilter === 'attempted' && isAttempted)
    return matchesSearch && matchesTopic && matchesStatus
  })

  const monacoLang = LANGUAGES.find((l) => l.key === language)?.monaco || 'python'
  const solvedCount = problems.filter((p) => solvedMap[p.id] || p.user_progress?.is_solved).length
  const revealedForProblem = problem ? hintsMap[problem.id] || problem.revealed_hints || {} : {}
  const usedHintCount = Object.keys(revealedForProblem).length

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={session ? `Timed Coding Round #${session.id}` : `Level Explorer · ${selectedLevel?.toUpperCase()}`}
        title={
          session
            ? 'Timed Coding Assessment'
            : selectedLevel === 'easy'
            ? 'Level 1 – Easy Problems'
            : selectedLevel === 'medium'
            ? 'Level 2 – Medium Problems'
            : 'Level 3 – Hard Problems'
        }
        subtitle="Sandboxed Judge0 execution · Sample tests are visible; hidden evaluation cases execute securely on submit."
        actions={
          !session ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge variant="success">
                {solvedCount}/{problems.length} Solved
              </StatusBadge>
              <button
                type="button"
                onClick={() => setShowProblemListDrawer((v) => !v)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
              >
                <FiList /> {showProblemListDrawer ? 'Hide Problem List' : `Problem List (${problems.length})`}
              </button>
              <button
                type="button"
                onClick={() => setSelectedLevel(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
              >
                <FiArrowLeft /> All Levels
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge variant="info">{solvedCount}/{problems.length} Accepted</StatusBadge>
              <StatusBadge variant="purple">Score: {session.total_score}%</StatusBadge>
              {remainingSeconds !== null && session.status === 'in_progress' && (
                <span className="font-mono text-xs px-3 py-1.5 rounded-xl bg-primary-50 text-primary-700 border border-primary-200 font-bold inline-flex items-center gap-1.5">
                  <FiClock /> {formatTime(remainingSeconds)}
                </span>
              )}
              {session.status === 'in_progress' ? (
                <button
                  type="button"
                  onClick={() => setConfirmFinishOpen(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  Finish Round
                </button>
              ) : (
                <StatusBadge variant="success">{session.status.replace('_', ' ')}</StatusBadge>
              )}
            </div>
          )
        }
      />

      <ErrorBanner message={error} />

      {/* Searchable & Filterable Problem Explorer inside Level */}
      {!session && showProblemListDrawer && (
        <div className="surface-card p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="relative sm:col-span-2">
              <FiSearch className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search problems by title or DSA topic..."
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
              />
            </div>
            <select
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white text-slate-700"
            >
              <option value="all">All Topics ({allTopics.length})</option>
              {allTopics.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white text-slate-700"
            >
              <option value="all">All Statuses</option>
              <option value="solved">Solved</option>
              <option value="attempted">Attempted</option>
              <option value="unsolved">Unsolved</option>
            </select>
          </div>

          {problemsLoading ? (
            <Loader label="Loading problem list..." />
          ) : filteredProblems.length === 0 ? (
            <EmptyState
              icon={FiCode}
              title="No matching problems"
              description="Clear your search query or topic filter to see available problems in this level."
            />
          ) : (
            <div className="max-h-60 overflow-y-auto grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 pr-1">
              {filteredProblems.map((p) => {
                const isSelected = problem?.id === p.id
                const isSolved = Boolean(solvedMap[p.id] || p.user_progress?.is_solved)
                const attempted = Boolean(p.user_progress?.attempted)
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectProblemById(p.id)}
                    className={`text-left p-3 rounded-xl border transition flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'border-primary-500 bg-primary-50/70 ring-1 ring-primary-200'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{p.title}</p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{p.topic}</p>
                    </div>
                    {isSolved ? (
                      <StatusBadge variant="success">Solved</StatusBadge>
                    ) : attempted ? (
                      <StatusBadge variant="warning">Attempted</StatusBadge>
                    ) : (
                      <StatusBadge variant="neutral">Todo</StatusBadge>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Timed Round Tabs */}
      {session && (
        <div className="flex flex-wrap gap-2">
          {problems.map((p, idx) => (
            <button
              type="button"
              key={p.id}
              onClick={() => selectProblemById(p.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
                idx === activeIdx
                  ? 'bg-primary-600 text-white border-primary-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {solvedMap[p.id] ? <FiCheckCircle className={idx === activeIdx ? 'text-white' : 'text-emerald-600'} /> : <FiCode />}
              <span>{idx + 1}. {p.title}</span>
            </button>
          ))}
        </div>
      )}

      {/* Split Pane Workspace */}
      {problem ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Statement / Progressive Hints / Submissions */}
          <div className="lg:col-span-5 surface-card p-6 space-y-4 h-fit">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-xl font-bold text-slate-900">{problem.title}</h2>
              <StatusBadge
                variant={problem.difficulty === 'easy' ? 'success' : problem.difficulty === 'medium' ? 'warning' : 'danger'}
                className="capitalize shrink-0"
              >
                {problem.difficulty}
              </StatusBadge>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <StatusBadge variant="info">{problem.topic}</StatusBadge>
              <StatusBadge variant="neutral">Time: {problem.time_limit_seconds}s</StatusBadge>
              {problem.hidden_test_count > 0 && (
                <StatusBadge variant="purple">
                  <FiLock className="w-3 h-3 mr-1" />
                  {problem.hidden_test_count} Hidden Tests
                </StatusBadge>
              )}
              {(solvedMap[problem.id] || problem.user_progress?.is_solved) && (
                <StatusBadge variant="success" dot>Solved</StatusBadge>
              )}
            </div>

            {/* Sub-tabs */}
            <div className="inline-flex gap-1 p-1 bg-slate-100 rounded-xl w-full">
              {[
                { id: 'statement', label: 'Problem', icon: FiLayers },
                { id: 'hints', label: `Hints (${usedHintCount}/${problem.hint_count || 3})`, icon: FiHelpCircle },
                { id: 'submissions', label: `Submissions (${problemSubmissions.length})`, icon: FiClock },
              ].map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setLeftTab(tb.id)}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 transition ${
                    leftTab === tb.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <tb.icon className="w-3.5 h-3.5" />
                  {tb.label}
                </button>
              ))}
            </div>

            {leftTab === 'statement' && (
              <div className="space-y-4">
                <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">{problem.statement}</p>

                {(problem.input_format || problem.output_format) && (
                  <div className="grid grid-cols-1 gap-2.5 text-xs">
                    {problem.input_format && (
                      <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                        <p className="font-bold text-slate-700 mb-1">Input Format</p>
                        <pre className="whitespace-pre-wrap text-slate-600">{problem.input_format}</pre>
                      </div>
                    )}
                    {problem.output_format && (
                      <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                        <p className="font-bold text-slate-700 mb-1">Output Format</p>
                        <pre className="whitespace-pre-wrap text-slate-600">{problem.output_format}</pre>
                      </div>
                    )}
                  </div>
                )}

                {problem.constraints && (
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 text-xs">
                    <p className="font-bold text-slate-700 mb-1">Constraints</p>
                    <pre className="whitespace-pre-wrap text-slate-600">{problem.constraints}</pre>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-900 text-slate-100 rounded-xl p-3">
                    <p className="font-semibold text-slate-400 mb-1">Sample Input</p>
                    <pre className="whitespace-pre-wrap">{problem.sample_input}</pre>
                  </div>
                  <div className="bg-slate-900 text-slate-100 rounded-xl p-3">
                    <p className="font-semibold text-slate-400 mb-1">Sample Output</p>
                    <pre className="whitespace-pre-wrap">{problem.sample_output}</pre>
                  </div>
                </div>
              </div>
            )}

            {leftTab === 'hints' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">
                  Hints stay hidden until requested. Each hint narrows down the approach without giving away final code.
                </p>
                {HINT_META.map((h) => {
                  const text = revealedForProblem[String(h.num)]
                  const isUsed = Boolean(text)
                  return (
                    <div key={h.num} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900">{h.title}</p>
                          <p className="text-[11px] text-slate-500">{h.desc}</p>
                        </div>
                        {isUsed ? (
                          <StatusBadge variant="info">Used</StatusBadge>
                        ) : (
                          <button
                            type="button"
                            disabled={revealingHint === h.num}
                            onClick={() => handleRevealHint(h.num)}
                            className="px-3 py-1.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                          >
                            <FiEye className="w-3.5 h-3.5" />
                            {revealingHint === h.num ? 'Loading...' : `Reveal Hint ${h.num}`}
                          </button>
                        )}
                      </div>
                      {isUsed && (
                        <div className="rounded-lg bg-white border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed">
                          {text}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {leftTab === 'submissions' && (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {problemSubmissions.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    No runs or submissions recorded for this problem yet.
                  </p>
                ) : (
                  problemSubmissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge variant={sub.verdict === 'Accepted' ? 'success' : 'danger'} dot>
                          {sub.verdict}
                        </StatusBadge>
                        <span className="text-slate-500 font-medium capitalize">
                          {sub.language} · {sub.is_final_submit ? 'Submit' : 'Sample Run'}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Passed {sub.passed_cases}/{sub.total_cases} ({sub.score}%)</span>
                        <span>{new Date(sub.created_at).toLocaleString()}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Right: Monaco Editor + Output */}
          <div className="lg:col-span-7 space-y-4">
            <div className="surface-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50">
                <div className="flex items-center gap-2">
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-semibold bg-white text-slate-700"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.key} value={l.key}>{l.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={resetStarterTemplate}
                    title="Reset to neutral starter template"
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-600 inline-flex items-center gap-1"
                  >
                    <FiRotateCcw className="w-3.5 h-3.5" /> Reset
                  </button>
                  {(savingDraft || draftSavedNote) && (
                    <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                      <FiSave className="w-3 h-3" /> {savingDraft ? 'Saving...' : draftSavedNote}
                    </span>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => executeCode(false)}
                    disabled={running}
                    className="px-4 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <FiPlay /> Run Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => executeCode(true)}
                    disabled={running}
                    className="px-4 py-1.5 rounded-xl bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700 inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <FiCheck /> {running ? 'Executing...' : 'Submit Solution'}
                  </button>
                </div>
              </div>

              <Editor
                height="480px"
                language={monacoLang}
                value={currentCode}
                onChange={handleCodeChange}
                theme="vs-dark"
                options={{ minimap: { enabled: false }, fontSize: 14, scrollBeyondLastLine: false, padding: { top: 12 } }}
              />
            </div>

            {result && (
              <div className="surface-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge variant={result.verdict === 'Accepted' ? 'success' : 'danger'} dot>
                    {result.verdict}
                  </StatusBadge>
                  <div className="text-xs text-slate-600 flex flex-wrap gap-4">
                    <span>Passed: <strong>{result.passed_cases}/{result.total_cases}</strong></span>
                    <span>Score: <strong>{result.score}%</strong></span>
                    <span>Runtime: <strong>{result.runtime_ms} ms</strong></span>
                    <span>Memory: <strong>{result.memory_kb} KB</strong></span>
                  </div>
                </div>

                <div className="space-y-2">
                  {(result.results_detail || []).map((tc) => (
                    <div key={tc.case_number} className="text-xs bg-slate-50 border border-slate-100 rounded-xl p-3 flex flex-wrap justify-between gap-2">
                      <span className="font-medium text-slate-700">
                        Case #{tc.case_number} ({tc.is_sample ? 'Sample Case' : 'Hidden Evaluation Case'})
                      </span>
                      <span className={tc.verdict === 'Accepted' ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                        {tc.verdict} · {tc.runtime_ms} ms
                      </span>
                      {tc.stderr && (
                        <pre className="w-full text-rose-700 bg-rose-50 p-2 rounded-lg whitespace-pre-wrap mt-1">{tc.stderr}</pre>
                      )}
                      {tc.stdout !== undefined && tc.is_sample && tc.verdict !== 'Accepted' && (
                        <pre className="w-full text-slate-600 whitespace-pre-wrap mt-1">
                          Output: {tc.stdout} | Expected: {tc.expected_output}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>

                {result.ai_feedback && (
                  <div className="bg-blue-50 border border-blue-100 text-blue-950 text-xs p-3.5 rounded-xl flex items-start gap-2">
                    <FiZap className="w-4 h-4 text-primary-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block mb-0.5">Code Quality & Complexity Feedback</strong>
                      {result.ai_feedback}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="surface-card">
          <EmptyState
            icon={FiCode}
            title="Select a coding problem"
            description="Choose any problem from the level list above to start solving."
          />
        </div>
      )}

      <ConfirmModal
        open={confirmFinishOpen}
        title="Finish Coding Round?"
        description={`You have solved ${solvedCount} of ${problems.length} problems. Submitting now finalizes your round score.`}
        confirmLabel="Finish Round"
        onConfirm={() => handleCompleteSession(false)}
        onCancel={() => setConfirmFinishOpen(false)}
      />
    </div>
  )
}
