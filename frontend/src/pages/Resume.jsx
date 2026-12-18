import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  FiAlertTriangle,
  FiArrowRight,
  FiAward,
  FiBookOpen,
  FiBriefcase,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiCompass,
  FiCpu,
  FiDatabase,
  FiDownload,
  FiEdit2,
  FiEdit3,
  FiEye,
  FiFileText,
  FiLayers,
  FiLock,
  FiRefreshCw,
  FiSearch,
  FiShield,
  FiSliders,
  FiTarget,
  FiTrash2,
  FiTrendingUp,
  FiUploadCloud,
  FiUser,
  FiVideo,
  FiX,
} from 'react-icons/fi'
import * as resumeService from '../services/resumeService'
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  PageHeader,
  StatusBadge,
} from '../components/ui/DesignSystem'

const emptyForm = {
  original_filename: '',
  full_name: '',
  email: '',
  phone: '',
  location: '',
  professional_summary: '',
  college_university: '',
  degree: '',
  graduation_year: '',
  education: '',
  technical_skills: '',
  programming_languages: '',
  frameworks: '',
  technologies: '',
  projects: '',
  work_experience: '',
  internships: '',
  certifications: '',
  achievements: '',
  positions_of_responsibility: '',
}

const BREAKDOWN_LABELS = {
  contact_and_links: ['Contact & Links', 20],
  skills_and_keywords: ['Skills & Keywords', 25],
  experience_and_projects: ['Projects & Internships', 30],
  quantified_impact: ['Quantified Impact', 15],
  education_and_clarity: ['Education & Clarity', 10],
}

const STAGE_VARIANT = {
  completed: 'success',
  processing: 'info',
  pending: 'warning',
  failed: 'danger',
  skipped: 'neutral',
}

function formatBytes(bytes) {
  const num = Number(bytes || 0)
  if (!num) return 'Manual Entry'
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  return `${(num / (1024 * 1024)).toFixed(2)} MB`
}

function ResumeSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {[1, 2].map((i) => (
          <div key={i} className="surface-card p-5 space-y-3">
            <div className="h-4 w-2/3 bg-slate-200 rounded" />
            <div className="h-3 w-1/2 bg-slate-100 rounded" />
            <div className="flex gap-2 pt-2">
              <div className="h-6 w-20 bg-slate-100 rounded-full" />
              <div className="h-6 w-24 bg-slate-100 rounded-full" />
            </div>
          </div>
        ))}
      </div>
      <div className="surface-card p-6 space-y-4">
        <div className="h-6 w-1/3 bg-slate-200 rounded" />
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {Array.from({ length: 7 }).map((_, idx) => (
            <div key={idx} className="h-16 bg-slate-100 rounded-xl" />
          ))}
        </div>
        <div className="h-44 bg-slate-100 rounded-2xl" />
      </div>
    </div>
  )
}

export default function Resume() {
  const navigate = useNavigate()
  const [resumes, setResumes] = useState([])
  const [active, setActive] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [workspaceTab, setWorkspaceTab] = useState('ats') // 'ats' | 'details' | 'rag'
  const [editDetailsMode, setEditDetailsMode] = useState(false)

  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [reindexing, setReindexing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [aiConsent, setAiConsent] = useState(true)

  // Manual entry drawer (hidden by default)
  const [manualOpen, setManualOpen] = useState(false)
  const [manualForm, setManualForm] = useState(emptyForm)
  const [manualValidation, setManualValidation] = useState('')

  // Rename inline modal/control
  const [renamingId, setRenamingId] = useState(null)
  const [renameText, setRenameText] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)

  // Resume Library filters
  const [libraryFilter, setLibraryFilter] = useState('all') // 'all' | 'rag_ready' | 'confirmed' | 'pending'
  const [librarySearch, setLibrarySearch] = useState('')

  // Secure Document Preview Modal (PDF blob iframe / DOCX text + formatted sheet)
  const [previewDoc, setPreviewDoc] = useState(null)
  const [previewBlobUrl, setPreviewBlobUrl] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)

  // RAG Context Preview
  const [ragQuery, setRagQuery] = useState('technical skills projects internships experience certifications')
  const [ragPreview, setRagPreview] = useState(null)
  const [ragPreviewLoading, setRagPreviewLoading] = useState(false)

  // Job Description Skill-Gap Analyzer
  const [jdRole, setJdRole] = useState('')
  const [jdText, setJdText] = useState('')
  const [jdSource, setJdSource] = useState('pasted')
  const [jdParsingFile, setJdParsingFile] = useState(false)
  const [jdComparing, setJdComparing] = useState(false)
  const [jdResultOverride, setJdResultOverride] = useState(null)

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const uploadInputRef = useRef(null)
  const replaceInputRef = useRef(null)
  const jdFileInputRef = useRef(null)
  const jdSectionRef = useRef(null)
  const jdResultRef = useRef(null)

  const syncFormFromResume = (resObj) => {
    setActive(resObj)
    setRagPreview(null)
    if (!resObj) {
      setForm(emptyForm)
      setJdRole('')
      setJdText('')
      setJdSource('pasted')
      setJdResultOverride(null)
      return
    }
    const pd = resObj.parsed_data || {}
    const savedJd = pd.jd_analysis || {}
    const hasSavedJd = savedJd && Object.keys(savedJd).length > 0
    if (hasSavedJd) {
      setJdRole(savedJd.target_role || savedJd.target_role_title || '')
      setJdText(savedJd.job_description || '')
      setJdSource(savedJd.jd_source || 'pasted')
      setJdResultOverride(savedJd)
    } else if (active && active.id !== resObj.id) {
      setJdRole('')
      setJdText('')
      setJdSource('pasted')
      setJdResultOverride(null)
    } else {
      setJdResultOverride(null)
    }
    setForm({
      original_filename: resObj.original_filename || '',
      full_name: pd.full_name || resObj.extracted_name || '',
      email: pd.email || resObj.extracted_email || '',
      phone: pd.phone || resObj.extracted_phone || '',
      location: pd.location || '',
      professional_summary: pd.professional_summary || '',
      college_university: pd.college_university || '',
      degree: pd.degree || '',
      graduation_year: pd.graduation_year || '',
      education: pd.education || resObj.extracted_education || '',
      technical_skills: pd.technical_skills || resObj.extracted_skills || '',
      programming_languages: pd.programming_languages || '',
      frameworks: pd.frameworks || '',
      technologies: pd.technologies || '',
      projects: pd.projects || resObj.extracted_projects || '',
      work_experience: pd.work_experience || '',
      internships: pd.internships || '',
      certifications: pd.certifications || '',
      achievements: pd.achievements || '',
      positions_of_responsibility: pd.positions_of_responsibility || '',
    })
  }

  const runAnalysisForResume = async (resObj) => {
    if (!resObj) return
    setAnalyzing(true)
    try {
      const res = await resumeService.analyzeResume(resObj.id)
      setResumes((prev) => prev.map((r) => (r.id === res.data.id ? res.data : r)))
      syncFormFromResume(res.data)
      setMessage('ATS score, missing gaps, and matching roles refreshed.')
    } catch (err) {
      setError(err.response?.data?.detail || 'ATS analysis failed. You can retry anytime.')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleJdFileUpload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setMessage('')
    setJdParsingFile(true)
    try {
      const res = await resumeService.parseJdFile(file)
      setJdText(res.data.text || '')
      setJdSource(res.data.filename || file.name)
      setMessage(`Loaded job description text from "${res.data.filename || file.name}". Review it below and click Compare with Resume.`)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not read that job description file. Please use PDF, DOCX, or TXT.')
    } finally {
      setJdParsingFile(false)
    }
  }

  const handleCompareWithJd = async (e) => {
    if (e) e.preventDefault()
    if (!active) return
    if (!jdText || jdText.trim().length < 20) {
      setError('Please paste a job description or upload a PDF/DOCX/TXT job description file first (at least 20 characters).')
      return
    }
    setError('')
    setMessage('')
    setJdComparing(true)
    try {
      const res = await resumeService.compareResumeWithJd(active.id, {
        job_description: jdText,
        target_role: jdRole,
        jd_source: jdSource,
      })
      const comparisonData = res.data?.jd_analysis || res.data?.resume?.parsed_data?.jd_analysis || null
      const baseResume = res.data?.resume || active
      const updated = {
        ...baseResume,
        parsed_data: {
          ...(baseResume?.parsed_data || {}),
          ...(comparisonData ? { jd_analysis: comparisonData } : {}),
        },
      }
      setResumes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      setActive(updated)
      if (comparisonData) {
        setJdResultOverride(comparisonData)
        setJdRole(comparisonData.target_role || comparisonData.target_role_title || jdRole)
        setJdText(comparisonData.job_description || jdText)
        setJdSource(comparisonData.jd_source || jdSource)
      }
      setMessage('Job description compared against your resume! Skill gaps, required skills, and upgrade roadmap are shown below.')
      setTimeout(() => {
        jdResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }, 100)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not compare resume with job description. Please retry.')
    } finally {
      setJdComparing(false)
    }
  }

  const loadResumes = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await resumeService.getMyResumes()
      const list = res.data || []
      setResumes(list)
      const currentMatch = active ? list.find((item) => item.id === active.id) : null
      const selected = currentMatch || list[0] || null
      syncFormFromResume(selected)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load your resumes. Please retry.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadResumes()
  }, [])

  const validateClientFile = (file) => {
    if (!file) return 'No file selected.'
    const lower = file.name.toLowerCase()
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
      return 'Unsupported file format. Please upload a PDF (.pdf) or Word (.docx) document.'
    }
    if (file.size > 5 * 1024 * 1024) {
      return 'File exceeds the 5 MB limit. Please upload a smaller PDF or DOCX.'
    }
    return null
  }

  const processFileUpload = async (file) => {
    const errMsg = validateClientFile(file)
    if (errMsg) {
      setError(errMsg)
      return
    }
    setError('')
    setMessage('')
    setUploading(true)
    setUploadProgress(5)
    try {
      const res = await resumeService.uploadResume(file, aiConsent, (pct) => setUploadProgress(pct))
      setWorkspaceTab('ats')
      setEditDetailsMode(false)
      setResumes((prev) => [res.data, ...prev])
      syncFormFromResume(res.data)
      const score = Math.round(res.data.parsed_data?.ats_analysis?.ats_score ?? res.data.resume_score ?? 0)
      const skillsCount = (res.data.extracted_skills || res.data.parsed_data?.technical_skills || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean).length
      setMessage(
        res.data.rag_indexing?.retrieval_ready
          ? `"${res.data.original_filename}" analyzed — ATS Score: ${score}/100 · ${skillsCount} skills extracted · Ready for job matching & AI mock interviews.`
          : `"${res.data.original_filename}" analyzed (ATS Score: ${score}/100 · ${skillsCount} skills retrieved), but AI interview context sync is incomplete.`
      )
    } catch (err) {
      setError(err.response?.data?.detail || 'Upload failed. Please verify the file or enter your resume details manually.')
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  const handleFileInput = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) processFileUpload(file)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    if (uploading) return
    const file = e.dataTransfer?.files?.[0]
    if (file) processFileUpload(file)
  }

  const handleReplace = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!active || !file) return
    const errMsg = validateClientFile(file)
    if (errMsg) {
      setError(errMsg)
      return
    }
    setError('')
    setMessage('')
    setUploading(true)
    setUploadProgress(5)
    try {
      const res = await resumeService.replaceResume(active.id, file, aiConsent, (pct) => setUploadProgress(pct))
      setResumes((prev) => prev.map((r) => (r.id === res.data.id ? res.data : r)))
      syncFormFromResume(res.data)
      setEditDetailsMode(false)
      const score = Math.round(res.data.parsed_data?.ats_analysis?.ats_score ?? res.data.resume_score ?? 0)
      const skillsCount = (res.data.extracted_skills || res.data.parsed_data?.technical_skills || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean).length
      setMessage(
        res.data.rag_indexing?.retrieval_ready
          ? `Resume updated — ATS Score: ${score}/100 · ${skillsCount} skills extracted · Ready for job matching & AI interviews.`
          : `Resume replaced (ATS Score: ${score}/100), but AI interview context sync needs attention.`
      )
    } catch (err) {
      setError(err.response?.data?.detail || 'Replacement failed.')
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  const handleReindexRag = async (target = active) => {
    if (!target) return
    setReindexing(true)
    setError('')
    setMessage('')
    try {
      const res = await resumeService.reindexResume(target.id)
      setResumes((prev) => prev.map((r) => (r.id === res.data.id ? res.data : r)))
      if (active?.id === res.data.id) syncFormFromResume(res.data)
      const score = Math.round(res.data.parsed_data?.ats_analysis?.ats_score ?? res.data.resume_score ?? 0)
      setMessage(
        `Resume details synced for "${res.data.original_filename}" — ATS Score: ${score}/100 · ${res.data.rag_indexing.vector_count} resume sections retrieved & ready.`
      )
    } catch (err) {
      if (err.response?.data?.id) {
        setResumes((prev) => prev.map((r) => (r.id === err.response.data.id ? err.response.data : r)))
        if (active?.id === err.response.data.id) syncFormFromResume(err.response.data)
      }
      setError(err.response?.data?.detail || 'Failed to store embeddings in ChromaDB.')
    } finally {
      setReindexing(false)
    }
  }

  const handlePreviewRagContext = async (customQuery) => {
    if (!active) return
    const q = (customQuery ?? ragQuery).trim()
    setRagPreviewLoading(true)
    setError('')
    try {
      const res = await resumeService.previewResumeRag(active.id, q)
      setRagPreview(res.data)
      if (res.data?.resume) {
        setResumes((prev) => prev.map((r) => (r.id === res.data.resume.id ? res.data.resume : r)))
        setActive(res.data.resume)
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not inspect RAG chunks for this resume.')
    } finally {
      setRagPreviewLoading(false)
    }
  }

  const handleSaveConfirmedDetails = async (e) => {
    e.preventDefault()
    if (!active) return
    setError('')
    setMessage('')
    setSaving(true)
    try {
      const { original_filename, ...confirmPayload } = form
      const res = await resumeService.confirmResume(active.id, confirmPayload)
      setResumes((prev) => prev.map((r) => (r.id === res.data.id ? res.data : r)))
      syncFormFromResume(res.data)
      setEditDetailsMode(false)
      const score = Math.round(res.data.parsed_data?.ats_analysis?.ats_score ?? res.data.resume_score ?? 0)
      setMessage(`Resume details saved — updated ATS Score: ${score}/100 · Ready for job matching & AI mock interviews.`)
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save confirmed resume details.')
    } finally {
      setSaving(false)
    }
  }

  const handleManualSubmit = async (e) => {
    e.preventDefault()
    setManualValidation('')
    if (!manualForm.full_name.trim()) {
      setManualValidation('Please enter your Full Name.')
      return
    }
    if (!manualForm.technical_skills.trim() && !manualForm.programming_languages.trim()) {
      setManualValidation('Please enter at least one skill or programming language so ATS & RAG indexing can match roles.')
      return
    }
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const res = await resumeService.createManualResume({ ...manualForm, ai_consent: aiConsent })
      setResumes((prev) => [res.data, ...prev])
      syncFormFromResume(res.data)
      setManualOpen(false)
      setManualForm(emptyForm)
      setWorkspaceTab('ats')
      const score = Math.round(res.data.parsed_data?.ats_analysis?.ats_score ?? res.data.resume_score ?? 0)
      setMessage(`Resume profile saved — ATS Score: ${score}/100 · Ready for job matching & AI mock interviews.`)
    } catch (err) {
      setManualValidation(err.response?.data?.detail || 'Failed to save manual resume.')
    } finally {
      setSaving(false)
    }
  }

  const handleRenameSubmit = async (e, resumeId) => {
    e.preventDefault()
    const trimmed = renameText.trim()
    if (!trimmed) {
      setError('Resume name cannot be empty.')
      return
    }
    setRenameSaving(true)
    setError('')
    try {
      const res = await resumeService.renameResume(resumeId, trimmed)
      setResumes((prev) => prev.map((r) => (r.id === res.data.id ? res.data : r)))
      if (active?.id === res.data.id) syncFormFromResume(res.data)
      setRenamingId(null)
      setMessage(`Renamed resume to "${res.data.original_filename}".`)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not rename resume.')
    } finally {
      setRenameSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setError('')
    setMessage('')
    try {
      await resumeService.deleteResume(deleteTarget.id)
      const remaining = resumes.filter((r) => r.id !== deleteTarget.id)
      setResumes(remaining)
      syncFormFromResume(active?.id === deleteTarget.id ? remaining[0] || null : active)
      setDeleteTarget(null)
      setMessage('Resume and its saved analysis have been deleted.')
    } catch {
      setError('Failed to delete resume.')
    } finally {
      setDeleting(false)
    }
  }

  const handleDownload = async (resumeObj) => {
    try {
      const res = await resumeService.downloadResume(resumeObj.id)
      const url = window.URL.createObjectURL(new Blob([res.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = resumeObj.original_filename || `resume_${resumeObj.id}.${resumeObj.file_type || 'pdf'}`
      a.click()
      window.URL.revokeObjectURL(url)
    } catch {
      setError('Could not download private resume file.')
    }
  }

  const openDocumentPreview = async (resumeObj) => {
    syncFormFromResume(resumeObj)
    setPreviewDoc(resumeObj)
    if (previewBlobUrl) {
      window.URL.revokeObjectURL(previewBlobUrl)
      setPreviewBlobUrl('')
    }
    if (resumeObj.has_file && resumeObj.file_type === 'pdf') {
      setPreviewLoading(true)
      try {
        const res = await resumeService.downloadResume(resumeObj.id)
        const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
        setPreviewBlobUrl(url)
      } catch {
        setError('Could not load secure PDF preview. You can still inspect extracted text below.')
      } finally {
        setPreviewLoading(false)
      }
    }
  }

  const closeDocumentPreview = () => {
    if (previewBlobUrl) {
      window.URL.revokeObjectURL(previewBlobUrl)
      setPreviewBlobUrl('')
    }
    setPreviewDoc(null)
  }

  const setField = (e) => setForm({ ...form, [e.target.name]: e.target.value })
  const setManualField = (e) => setManualForm({ ...manualForm, [e.target.name]: e.target.value })

  const ats = active?.parsed_data?.ats_analysis || null
  const jdAnalysis =
    jdResultOverride ||
    (active?.parsed_data?.jd_analysis && Object.keys(active.parsed_data.jd_analysis).length > 0
      ? active.parsed_data.jd_analysis
      : null)
  const atsScore = ats?.ats_score ?? active?.resume_score ?? 0
  const ragInfo = active?.rag_indexing
  const pipeline = active?.pipeline || []

  const skillList = [form.programming_languages, form.frameworks, form.technologies, form.technical_skills]
    .join(',')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const uniqueSkills = Array.from(new Set(skillList))

  return (
    <div className="space-y-6 w-full">
      <PageHeader
        eyebrow="Candidate Context & Vector Knowledge"
        title="Resume & AI Personalisation"
        subtitle="Upload PDF or DOCX resumes for structured extraction, genuine ATS gap analysis, and strictly user-isolated ChromaDB RAG indexing for Technical and HR mock interviews."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {active && (
              <button
                type="button"
                onClick={() => navigate(`/interviews?round=technical&resume_id=${active.id}`)}
                className="px-4 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold shadow-sm inline-flex items-center gap-2 transition"
              >
                <FiVideo className="w-3.5 h-3.5" />
                Practice with Active Resume
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setManualForm(emptyForm)
                setManualValidation('')
                setManualOpen(true)
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-2 transition"
            >
              <FiEdit3 className="w-3.5 h-3.5 text-primary-600" />
              Enter Details Manually
            </button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadResumes} />}

      {message && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FiCheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{message}</span>
          </div>
          <button type="button" onClick={() => setMessage('')} className="text-emerald-700 hover:text-emerald-900">
            <FiX className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Upload & Privacy Consent Hero Section */}
      <section className="surface-card p-5 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Drag-and-Drop Dropzone */}
          <div className="lg:col-span-8 flex flex-col">
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => !uploading && uploadInputRef.current?.click()}
              className={`flex-1 border-2 border-dashed rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center text-center cursor-pointer transition ${
                isDragging
                  ? 'border-primary-600 bg-primary-50/70'
                  : 'border-slate-300 hover:border-primary-400 hover:bg-slate-50/80'
              } ${uploading ? 'opacity-80 cursor-wait' : ''}`}
            >
              <div className="w-12 h-12 rounded-2xl bg-primary-50 text-primary-600 flex items-center justify-center mb-3">
                <FiUploadCloud className={`w-6 h-6 ${uploading ? 'animate-bounce' : ''}`} />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                {uploading
                  ? 'Analyzing your resume...'
                  : 'Drag & drop your resume here, or browse files'}
              </h2>
              <p className="text-sm text-slate-500 mt-1 max-w-lg">
                Supports <strong className="text-slate-700">PDF</strong> and{' '}
                <strong className="text-slate-700">DOCX</strong> documents up to{' '}
                <strong className="text-slate-700">5 MB</strong>. Previous resumes remain saved below.
              </p>

              {uploading ? (
                <div className="w-full max-w-md mt-4 space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-primary-700">
                    <span>Uploading resume, extracting skills &amp; scoring ATS readiness...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary-600 rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(10, uploadProgress)}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <span className="px-4 py-2 rounded-xl bg-primary-600 text-white text-xs font-semibold shadow-sm hover:bg-primary-700 transition">
                    Browse PDF / DOCX
                  </span>
                  <span className="text-xs text-slate-400">Stored privately · Account-isolated</span>
                </div>
              )}

              <input
                ref={uploadInputRef}
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={handleFileInput}
                className="hidden"
              />
            </div>
          </div>

          {/* Privacy & AI Consent Explanation Panel */}
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <FiShield className="w-4 h-4 text-primary-600" />
                  AI Privacy & Consent
                </span>
                <StatusBadge variant={aiConsent ? 'success' : 'neutral'} dot>
                  {aiConsent ? 'AI Enabled' : 'Local Only'}
                </StatusBadge>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                Choose how new uploads and ATS re-evaluations are processed on the server:
              </p>

              <ul className="space-y-2 text-xs text-slate-600">
                <li className="flex items-start gap-2">
                  <FiLock className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Files live in private storage and are never accessible without your auth token.</span>
                </li>
                <li className="flex items-start gap-2">
                  <FiDatabase className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                  <span>Your extracted resume profile is kept private and isolated strictly to your account.</span>
                </li>
                <li className="flex items-start gap-2">
                  <FiCpu className="w-3.5 h-3.5 text-primary-600 shrink-0 mt-0.5" />
                  <span>
                    With consent enabled, GroqCloud performs structured extraction & role matching server-side.
                    Without consent, deterministic pattern extraction is used instead.
                  </span>
                </li>
              </ul>
            </div>

            <label className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 cursor-pointer">
              <span className="text-xs font-semibold text-slate-800">
                Enable AI extraction & ATS matching
              </span>
              <input
                type="checkbox"
                checked={aiConsent}
                onChange={(e) => setAiConsent(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Job Description Input & Skill-Gap Comparison Section (Directly Below Resume Upload) */}
      <section ref={jdSectionRef} className="surface-card p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary-600">
              AI Job Description Comparison &amp; Career Roadmap
            </span>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FiTarget className="text-primary-600" />
              Job Description Comparison &amp; Skill-Gap Coach
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Paste a job description below or upload a JD document (.pdf, .docx, .txt). AI will compare your selected resume against the job requirements, identify missing skills and what you still require, suggest adaptable jobs, and explain which skills to upgrade in simple steps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {resumes.length > 0 && (
              <select
                value={active?.id || ''}
                onChange={(e) => {
                  const chosen = resumes.find((item) => String(item.id) === e.target.value)
                  if (chosen) syncFormFromResume(chosen)
                }}
                aria-label="Select resume to compare"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 max-w-[230px]"
              >
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>
                    Compare: {r.original_filename || `Resume #${r.id}`}
                  </option>
                ))}
              </select>
            )}
            <input
              ref={jdFileInputRef}
              type="file"
              accept=".pdf,.docx,.txt"
              onChange={handleJdFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => jdFileInputRef.current?.click()}
              disabled={jdParsingFile}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shadow-sm"
            >
              <FiUploadCloud className="w-4 h-4 text-primary-600" />
              {jdParsingFile ? 'Reading JD File...' : 'Upload JD File (PDF / DOCX / TXT)'}
            </button>
          </div>
        </div>

        {/* Quick Sample JD Templates */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">Quick Sample JDs:</span>
          {[
            {
              role: 'Full Stack Developer Intern',
              text: 'Role: Full Stack Developer Intern\nRequirements:\n- Strong foundation in Python (Django or Flask) and React.js with JavaScript or TypeScript.\n- Experience building REST APIs with JWT authentication and SQL/PostgreSQL or MongoDB databases.\n- Basic knowledge of Git, Docker containers, unit testing (pytest or Jest), and deploying web apps on AWS or cloud platforms.\n- Good problem-solving in Data Structures & Algorithms and clear communication skills.',
            },
            {
              role: 'Junior Backend Python Engineer',
              text: 'Role: Junior Backend Python Engineer\nRequirements:\n- Proficiency in Python, FastAPI or Django/Flask, REST API design, and PostgreSQL/MySQL.\n- Familiarity with Redis caching, Docker, CI/CD pipelines (GitHub Actions), automated testing with pytest, and cloud hosting (AWS).\n- Understanding of API security, pagination, indexing, and system design fundamentals.',
            },
            {
              role: 'AI / Machine Learning Trainee',
              text: 'Role: AI / ML Engineer Trainee\nRequirements:\n- Solid Python programming along with NumPy, Pandas, Scikit-Learn, or PyTorch.\n- Hands-on experience evaluating ML models, building FastAPI prediction endpoints, or working with RAG / ChromaDB / LLMs.\n- Familiarity with Git, Docker, SQL, and cloud deployment.',
            },
          ].map((preset) => (
            <button
              key={preset.role}
              type="button"
              onClick={() => {
                setJdRole(preset.role)
                setJdText(preset.text)
                setJdSource('sample_template')
              }}
              className="px-3 py-1 rounded-full border border-slate-200 bg-slate-50 hover:border-primary-300 hover:text-primary-700 text-slate-600 font-medium transition"
            >
              + {preset.role}
            </button>
          ))}
        </div>

        <form onSubmit={handleCompareWithJd} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Target Job Title (Optional)
              </label>
              <input
                type="text"
                value={jdRole}
                onChange={(e) => setJdRole(e.target.value)}
                placeholder="e.g. Junior Full Stack Developer"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
              />
            </div>
            <div className="md:col-span-2 flex items-end justify-between text-xs text-slate-500 pb-2">
              <span>
                Active Resume:{' '}
                <strong className="text-slate-700">
                  {active ? (active.original_filename || `Resume #${active.id}`) : 'Upload a resume above first'}
                </strong>{' '}
                · JD Source:{' '}
                <strong className="text-slate-700">
                  {jdSource === 'pasted' ? 'Typed / Pasted Description' : jdSource}
                </strong>
              </span>
              <span>{jdText.length} characters</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Job Description (Paste job description or upload a JD file above)
            </label>
            <textarea
              rows={5}
              value={jdText}
              onChange={(e) => {
                setJdText(e.target.value)
                if (jdSource !== 'pasted') setJdSource('pasted')
              }}
              placeholder="Paste responsibilities, required technical skills, tools, frameworks, and qualifications from the job posting..."
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              {active
                ? active.ai_consent
                  ? 'Uses GroqCloud AI + your ChromaDB resume vectors for an honest student-friendly comparison.'
                  : 'AI Consent is off for this resume — runs local deterministic comparison.'
                : 'Upload or select a resume above to enable AI comparison.'}
            </p>
            <button
              type="submit"
              disabled={jdComparing || !active}
              className="btn-primary text-xs sm:text-sm px-5 py-2.5 disabled:opacity-60"
            >
              <FiCompass className={`w-4 h-4 ${jdComparing ? 'animate-spin' : ''}`} />
              {jdComparing ? 'Comparing Resume & Job Description...' : 'Compare Resume & Analyze Skill Gap'}
            </button>
          </div>
        </form>

        {/* Live Comparison Output Area */}
        <div ref={jdResultRef} className="pt-2">
          {jdComparing ? (
            <div className="rounded-2xl border border-primary-200 bg-primary-50/40 p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                Comparing your resume against the job description...
              </p>
              <p className="text-xs text-slate-500">
                Identifying matched skills, skill gaps, required additions, adaptable jobs, and step-by-step learning tips.
              </p>
            </div>
          ) : jdAnalysis ? (
            <div className="space-y-6 border-t border-slate-200 pt-6">
              {/* Match Summary Banner */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="flex items-start sm:items-center gap-4">
                  <div
                    className={`w-20 h-20 rounded-full flex flex-col items-center justify-center border-[6px] shrink-0 bg-white ${
                      jdAnalysis.match_percentage >= 75
                        ? 'border-emerald-500 text-emerald-700'
                        : jdAnalysis.match_percentage >= 50
                        ? 'border-amber-500 text-amber-700'
                        : 'border-rose-500 text-rose-700'
                    }`}
                  >
                    <span className="text-xl font-extrabold">{jdAnalysis.match_percentage}%</span>
                    <span className="text-[10px] font-semibold text-slate-500">JD Fit</span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-slate-900">
                        {jdAnalysis.target_role_title || 'Target Job Match'}
                      </h3>
                      <StatusBadge
                        variant={
                          jdAnalysis.match_percentage >= 75
                            ? 'success'
                            : jdAnalysis.match_percentage >= 50
                            ? 'warning'
                            : 'danger'
                        }
                      >
                        {jdAnalysis.readiness_label}
                      </StatusBadge>
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {jdAnalysis.plain_english_summary}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Evaluated by {jdAnalysis.ai_mode === 'groq' ? 'Groq AI Career Coach' : 'Local Skill Matcher'} · {jdAnalysis.rag_chunks_used ?? 0} resume sections matched · Resume ATS Score: {Math.round(atsScore)}/100
                    </p>
                  </div>
                </div>
              </div>

              {/* Matched vs Missing & Required Checklist */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-5 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                    <FiCheckCircle /> Skills You Already Have
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {(jdAnalysis.matched_skills || []).length > 0 ? (
                      jdAnalysis.matched_skills.map((sk) => (
                        <StatusBadge key={sk} variant="success">{sk}</StatusBadge>
                      ))
                    ) : (
                      <p className="text-xs text-emerald-900/70">No exact keyword overlap found yet.</p>
                    )}
                  </div>
                  {jdAnalysis.matched_experience_highlights?.length > 0 && (
                    <ul className="list-disc pl-4 space-y-1 text-xs text-emerald-950 pt-1">
                      {jdAnalysis.matched_experience_highlights.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-2xl border border-rose-200/80 bg-rose-50/60 p-5 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-rose-900 flex items-center gap-1.5">
                    <FiAlertTriangle /> Skill Gap (Missing Skills)
                  </h4>
                  <div>
                    <p className="text-[11px] font-bold text-rose-800 mb-1.5">Must-Have Skills Missing:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(jdAnalysis.missing_must_have_skills || []).length > 0 ? (
                        jdAnalysis.missing_must_have_skills.map((sk) => (
                          <StatusBadge key={sk} variant="danger">{sk}</StatusBadge>
                        ))
                      ) : (
                        <span className="text-xs text-emerald-700 font-semibold">No critical must-have gaps!</span>
                      )}
                    </div>
                  </div>
                  {jdAnalysis.missing_good_to_have_skills?.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold text-amber-800 mb-1.5">Good-to-Have Bonus Skills:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {jdAnalysis.missing_good_to_have_skills.map((sk) => (
                          <StatusBadge key={sk} variant="warning">{sk}</StatusBadge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-5 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                    <FiBookOpen /> What You Still Require
                  </h4>
                  <ol className="list-decimal pl-4 space-y-2 text-xs sm:text-sm text-amber-950 leading-relaxed">
                    {(jdAnalysis.what_you_still_require || []).map((req, idx) => (
                      <li key={idx}>{req}</li>
                    ))}
                  </ol>
                </div>
              </div>

              {/* Student-Friendly Skills to Upgrade Roadmap */}
              {jdAnalysis.skills_to_upgrade?.length > 0 && (
                <div className="space-y-4">
                  <div>
                    <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <FiTrendingUp className="text-primary-600" />
                      Skills to Upgrade — Easy Student Guide
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Plain-language explanation of every missing skill, what you still need to build, and clear step-by-step actions.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {jdAnalysis.skills_to_upgrade.map((sk, idx) => (
                      <div key={idx} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h5 className="font-bold text-slate-900 text-sm">{sk.skill_name}</h5>
                            <p className="text-[11px] text-slate-500">
                              Status: {sk.current_level || 'Missing'} · Est. Time: {sk.estimated_time || '1 week'}
                            </p>
                          </div>
                          <StatusBadge
                            variant={
                              String(sk.priority).toLowerCase().includes('high')
                                ? 'danger'
                                : String(sk.priority).toLowerCase().includes('medium')
                                ? 'warning'
                                : 'info'
                            }
                          >
                            {sk.priority || 'Priority'}
                          </StatusBadge>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                          <strong>In simple words:</strong> {sk.simple_explanation}
                        </p>
                        <p className="text-xs text-amber-950 bg-amber-50 border border-amber-200/70 rounded-xl px-3 py-2">
                          <strong>What you still need:</strong> {sk.what_you_still_need}
                        </p>
                        {sk.how_to_learn_steps?.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              How to Upgrade Step-by-Step
                            </p>
                            <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                              {sk.how_to_learn_steps.map((step, sIdx) => (
                                <li key={sIdx}>{step}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Adaptable Jobs Based on Resume Analysis */}
              {jdAnalysis.adaptable_jobs?.length > 0 && (
                <div className="space-y-4">
                  <div>
                    <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <FiBriefcase className="text-primary-600" />
                      Adaptable Jobs Based on Your Resume Analysis
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Roles your current resume skills can immediately fit or adapt into with a short upgrade.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {jdAnalysis.adaptable_jobs.map((job, idx) => (
                      <div key={idx} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 flex flex-col justify-between">
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h5 className="font-bold text-slate-900 text-sm">{job.role_title}</h5>
                              <span className="text-[11px] font-semibold text-primary-700">
                                {job.readiness_tag}
                              </span>
                            </div>
                            <StatusBadge variant="info">{job.match_percentage}% Fit</StatusBadge>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                            {job.why_you_can_adapt}
                          </p>
                          {job.matching_skills?.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {job.matching_skills.map((s) => (
                                <StatusBadge key={s} variant="success">{s}</StatusBadge>
                              ))}
                            </div>
                          )}
                          {job.skills_to_upgrade_for_role?.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {job.skills_to_upgrade_for_role.map((s) => (
                                <StatusBadge key={s} variant="warning">Upgrade: {s}</StatusBadge>
                              ))}
                            </div>
                          )}
                          {job.job_search_keywords?.length > 0 && (
                            <p className="text-xs text-slate-500">
                              <strong>Search Keywords:</strong> {job.job_search_keywords.join(' · ')}
                            </p>
                          )}
                        </div>
                        {active && (
                          <button
                            type="button"
                            onClick={() => navigate(`/interviews?round=technical&resume_id=${active.id}`)}
                            className="w-full py-2.5 rounded-xl bg-primary-50 text-primary-700 hover:bg-primary-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                          >
                            <FiVideo className="w-3.5 h-3.5" /> Practice Mock Interview for This Job
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {jdAnalysis.resume_action_tips?.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Quick Resume Tailoring Tips for This Job Description
                  </h4>
                  <ul className="list-disc pl-4 space-y-1.5 text-xs sm:text-sm text-slate-700">
                    {jdAnalysis.resume_action_tips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-700">
                Paste a job description or upload a JD file above, then click Compare Resume &amp; Analyze Skill Gap
              </p>
              <p className="text-xs text-slate-500">
                Your match percentage, skill gap, missing requirements, student upgrade steps, and adaptable job matches will appear right here.
              </p>
            </div>
          )}
        </div>
      </section>

      {loading ? (
        <ResumeSkeleton />
      ) : resumes.length === 0 ? (
        <div className="surface-card">
          <EmptyState
            icon={FiFileText}
            title="No resumes uploaded yet"
            description="Upload a PDF or DOCX resume above, or click 'Enter Details Manually' to create your structured candidate profile and verify ChromaDB RAG indexing."
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold transition"
                >
                  Upload Resume
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setManualForm(emptyForm)
                    setManualOpen(true)
                  }}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                >
                  Enter Details Manually
                </button>
              </div>
            }
          />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Multi-Resume Card Library */}
          <section className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Saved Resumes ({resumes.length})
                </h2>
                <p className="text-sm text-slate-500">
                  Select a resume to inspect its processing pipeline, ATS breakdown, structured profile, and ChromaDB RAG context.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <FiSearch className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={librarySearch}
                    onChange={(e) => setLibrarySearch(e.target.value)}
                    placeholder="Filter resumes..."
                    className="pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                  />
                </div>
                <div className="inline-flex flex-wrap gap-1 p-1 bg-white border border-slate-200 rounded-xl">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'rag_ready', label: 'RAG Ready' },
                    { id: 'confirmed', label: 'Confirmed' },
                    { id: 'pending', label: 'Needs Indexing' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setLibraryFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                        libraryFilter === f.id
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {(() => {
              const filteredLibrary = resumes.filter((r) => {
                const q = librarySearch.trim().toLowerCase()
                const matchText =
                  !q ||
                  (r.original_filename || '').toLowerCase().includes(q) ||
                  (r.extracted_name || '').toLowerCase().includes(q) ||
                  (r.extracted_skills || '').toLowerCase().includes(q)
                const isRagReady = Boolean(r.rag_indexing?.retrieval_ready)
                const matchStatus =
                  libraryFilter === 'all' ||
                  (libraryFilter === 'rag_ready' && isRagReady) ||
                  (libraryFilter === 'confirmed' && r.is_confirmed) ||
                  (libraryFilter === 'pending' && !isRagReady)
                return matchText && matchStatus
              })
              if (filteredLibrary.length === 0) {
                return (
                  <EmptyState
                    icon={FiSearch}
                    title="No resumes match your filter"
                    description="Clear your search text or switch back to 'All' resumes."
                    action={
                      <button
                        type="button"
                        onClick={() => {
                          setLibrarySearch('')
                          setLibraryFilter('all')
                        }}
                        className="btn-secondary"
                      >
                        Reset Library Filters
                      </button>
                    }
                  />
                )
              }
              return (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {filteredLibrary.map((r) => {
                const isSelected = active?.id === r.id
                const isRagReady = Boolean(r.rag_indexing?.retrieval_ready)
                const isFailed = r.rag_indexing?.status === 'failed'
                const hasAts = Boolean(r.parsed_data?.ats_analysis?.breakdown)
                const parsedOk = Boolean((r.extraction_method || '') !== '' && (r.extracted_name || r.extracted_skills || r.parsed_data))

                return (
                  <div
                    key={r.id}
                    onClick={() => {
                      if (renamingId !== r.id) {
                        syncFormFromResume(r)
                        setEditDetailsMode(false)
                      }
                    }}
                    className={`surface-card p-5 cursor-pointer transition flex flex-col justify-between gap-4 ${
                      isSelected
                        ? 'border-primary-500 ring-2 ring-primary-100 shadow-md'
                        : 'hover:border-slate-300'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center shrink-0">
                            <FiFileText className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            {renamingId === r.id ? (
                              <form
                                onSubmit={(e) => handleRenameSubmit(e, r.id)}
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1.5"
                              >
                                <input
                                  value={renameText}
                                  onChange={(e) => setRenameText(e.target.value)}
                                  autoFocus
                                  className="w-full px-2.5 py-1 border border-primary-300 rounded-lg text-xs font-semibold focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  disabled={renameSaving}
                                  className="p-1.5 rounded-lg bg-primary-600 text-white hover:bg-primary-700"
                                  title="Save name"
                                >
                                  <FiCheck className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingId(null)}
                                  className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                                  title="Cancel"
                                >
                                  <FiX className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            ) : (
                              <>
                                <h3 className="text-sm font-bold text-slate-900 truncate" title={r.original_filename || `Resume #${r.id}`}>
                                  {r.original_filename || `Resume #${r.id}`}
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {new Date(r.uploaded_at).toLocaleDateString(undefined, {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                  })}{' '}
                                  · {formatBytes(r.file_size_bytes)} · {(r.file_type || r.extraction_method || 'PDF').toUpperCase()}
                                </p>
                              </>
                            )}
                          </div>
                        </div>

                        {isSelected && (
                          <StatusBadge variant="info">Active</StatusBadge>
                        )}
                      </div>

                      {/* Real Status Badges */}
                      <div className="flex flex-wrap gap-1.5">
                        <StatusBadge variant={parsedOk ? 'success' : 'warning'} dot>
                          {parsedOk ? 'Parsed' : 'Needs Review'}
                        </StatusBadge>
                        <StatusBadge variant={hasAts ? 'info' : 'neutral'}>
                          {hasAts ? `ATS ${Math.round(r.resume_score || 0)}/100` : 'ATS Pending'}
                        </StatusBadge>
                        <StatusBadge
                          variant={isRagReady ? 'success' : isFailed ? 'danger' : 'warning'}
                          dot
                        >
                          {isRagReady
                            ? `RAG Ready (${r.rag_indexing.vector_count} chunks)`
                            : isFailed
                            ? 'RAG Failed'
                            : 'RAG Not Indexed'}
                        </StatusBadge>
                      </div>
                    </div>

                    {/* Quick Card Actions */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDocumentPreview(r)}
                          className="px-3 py-1.5 rounded-lg bg-primary-50 hover:bg-primary-100 text-primary-700 font-semibold inline-flex items-center gap-1.5 transition"
                        >
                          <FiEye className="w-3.5 h-3.5" /> Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            syncFormFromResume(r)
                            setWorkspaceTab('details')
                            setEditDetailsMode(true)
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold inline-flex items-center gap-1.5 transition"
                        >
                          <FiEdit2 className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(r.id)
                            setRenameText(r.original_filename || `Resume #${r.id}`)
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 font-medium"
                          title="Rename resume"
                        >
                          Rename
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {r.has_file && (
                          <button
                            type="button"
                            onClick={() => handleDownload(r)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-primary-600 hover:bg-primary-50"
                            title="Private download"
                          >
                            <FiDownload className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            syncFormFromResume(r)
                            replaceInputRef.current?.click()
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-primary-600 hover:bg-primary-50"
                          title="Replace file"
                        >
                          <FiRefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(r)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Delete resume"
                          aria-label="Delete resume"
                        >
                          <FiTrash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
                </div>
              )
            })()}
          </section>

          {/* Active Resume Detail & Pipeline */}
          {active && (
            <div className="space-y-6">
              {/* 7-Stage Real Backend Processing Pipeline */}
              <section className="surface-card p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 mt-0.5">
                      {active.original_filename || `Resume #${active.id}`} — Indexing &amp; Readiness Verification
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      variant={
                        ragInfo?.retrieval_ready
                          ? 'success'
                          : ragInfo?.status === 'failed'
                          ? 'danger'
                          : 'warning'
                      }
                      dot
                    >
                      {ragInfo?.retrieval_ready
                        ? 'ChromaDB RAG Verified'
                        : ragInfo?.status === 'failed'
                        ? 'RAG Indexing Failed'
                        : 'RAG Pending Verification'}
                    </StatusBadge>
                    <button
                      type="button"
                      onClick={() => handleReindexRag(active)}
                      disabled={reindexing}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <FiRefreshCw className={`w-3.5 h-3.5 ${reindexing ? 'animate-spin' : ''}`} />
                      {reindexing ? 'Indexing...' : 'Re-index Vectors'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
                  {pipeline.map((st, idx) => {
                    const effectiveStatus =
                      reindexing && (st.key === 'embedding' || st.key === 'chromadb_indexing' || st.key === 'rag_readiness')
                        ? 'processing'
                        : analyzing && st.key === 'ats_analysis'
                        ? 'processing'
                        : st.status
                    return (
                      <div
                        key={st.key}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-slate-400">0{idx + 1}</span>
                          <StatusBadge variant={STAGE_VARIANT[effectiveStatus] || 'neutral'}>
                            {effectiveStatus}
                          </StatusBadge>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900 leading-snug">{st.label}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate" title={st.detail}>
                            {st.detail}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>

              {/* Main Resume Inspection Workspace */}
              <section className="surface-card p-5 sm:p-6 space-y-6">
                {/* Workspace Sub-header */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
                  <div className="flex items-center gap-4 min-w-0">
                    <div
                      className={`w-20 h-20 rounded-full flex flex-col items-center justify-center border-[6px] shrink-0 ${
                        atsScore >= 80
                          ? 'border-emerald-500 text-emerald-700'
                          : atsScore >= 60
                          ? 'border-amber-500 text-amber-700'
                          : 'border-rose-500 text-rose-700'
                      }`}
                    >
                      <span className="text-xl font-extrabold">{Math.round(atsScore)}</span>
                      <span className="text-[10px] text-slate-500 font-semibold">/ 100 ATS</span>
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-xl font-bold text-slate-900 truncate">
                        {form.full_name || active.original_filename}
                      </h2>
                      <p className="text-sm text-slate-600 mt-0.5 truncate">
                        {form.degree || 'Candidate Resume'}
                        {form.college_university ? ` · ${form.college_university}` : ''}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {form.email || 'No email extracted'}
                        {form.phone ? ` · ${form.phone}` : ''}
                        {form.location ? ` · ${form.location}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl">
                      {[
                        { id: 'ats', label: 'ATS & Job Roles', icon: FiBriefcase },
                        { id: 'details', label: 'Extracted Details', icon: FiUser },
                        { id: 'rag', label: 'RAG Diagnostics & Context', icon: FiDatabase },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setWorkspaceTab(tab.id)}
                          className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                            workspaceTab === tab.id
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <tab.icon className="w-3.5 h-3.5" />
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {active.has_file && (
                      <button
                        type="button"
                        onClick={() => handleDownload(active)}
                        className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                      >
                        <FiDownload className="w-3.5 h-3.5" /> Download
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => replaceInputRef.current?.click()}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                    >
                      <FiRefreshCw className="w-3.5 h-3.5" /> Replace
                    </button>
                    <input
                      ref={replaceInputRef}
                      type="file"
                      accept=".pdf,.docx"
                      onChange={handleReplace}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(active)}
                      className="px-3 py-2 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1.5"
                    >
                      <FiTrash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>

                {/* TAB 1: ATS & RECOMMENDED ROLES */}
                {workspaceTab === 'ats' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">ATS Category Breakdown</h3>
                        <p className="text-xs text-slate-500">
                          Calculated server-side from extracted resume facts, portfolio links, quantified impact, and skills.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => jdSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                          className="px-3.5 py-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition"
                        >
                          <FiTarget className="w-3.5 h-3.5" />
                          Compare with Job Description
                        </button>
                        <button
                          type="button"
                          onClick={() => runAnalysisForResume(active)}
                          disabled={analyzing}
                          className="px-3.5 py-2 rounded-xl border border-primary-200 bg-primary-50 hover:bg-primary-100 text-xs font-semibold text-primary-700 inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <FiRefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
                          {analyzing ? 'Analyzing...' : 'Refresh ATS Analysis'}
                        </button>
                      </div>
                    </div>

                    {analyzing ? (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
                        Evaluating resume against ATS rubric and role requirements...
                      </div>
                    ) : ats ? (
                      <>
                        {ats.breakdown && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                            {Object.entries(ats.breakdown).map(([key, val]) => {
                              const [label, maxVal] = BREAKDOWN_LABELS[key] || [key, 20]
                              const pct = Math.min(100, Math.round((val / maxVal) * 100))
                              return (
                                <div key={key} className="bg-slate-50 border border-slate-200/70 rounded-xl p-4 space-y-2">
                                  <p className="text-xs font-semibold text-slate-600">{label}</p>
                                  <p className="text-lg font-extrabold text-slate-900">
                                    {val} <span className="text-xs font-semibold text-slate-400">/ {maxVal}</span>
                                  </p>
                                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                    <div className="h-full bg-primary-600 rounded-full" style={{ width: `${pct}%` }} />
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}

                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                          <div className="bg-rose-50/70 rounded-2xl p-5 border border-rose-200/70 space-y-2.5">
                            <h4 className="font-bold text-rose-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                              <FiAlertTriangle /> What Is Missing
                            </h4>
                            <ul className="list-disc pl-4 space-y-1.5 text-sm text-rose-950">
                              {(ats.missing_items || []).map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="bg-amber-50/70 rounded-2xl p-5 border border-amber-200/70 space-y-2.5">
                            <h4 className="font-bold text-amber-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                              <FiEdit3 /> How to Improve
                            </h4>
                            <ul className="list-disc pl-4 space-y-1.5 text-sm text-amber-950">
                              {(ats.improvement_suggestions || []).map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="bg-emerald-50/70 rounded-2xl p-5 border border-emerald-200/70 space-y-2.5">
                            <h4 className="font-bold text-emerald-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                              <FiCheckCircle /> Verified Strengths
                            </h4>
                            <ul className="list-disc pl-4 space-y-1.5 text-sm text-emerald-950">
                              {(ats.strengths || []).map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        {(ats.preferred_jobs?.length > 0 ||
                          ats.industry_trends_to_learn?.length > 0 ||
                          ats.must_have_in_resume?.length > 0) && (
                          <div className="space-y-4">
                            {ats.preferred_jobs?.length > 0 && (
                              <div className="bg-indigo-50/70 rounded-2xl p-5 border border-indigo-200/70 space-y-3">
                                <h4 className="font-bold text-indigo-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                                  <FiBriefcase /> Preferred Jobs Based on Your Resume &amp; What Is Missing Per Role
                                </h4>
                                <div className="space-y-3">
                                  {ats.preferred_jobs.map((job, i) =>
                                    typeof job === 'string' ? (
                                      <div key={i} className="bg-white rounded-xl p-3.5 border border-indigo-100 text-sm text-indigo-950 font-medium">
                                        {job}
                                      </div>
                                    ) : (
                                      <div key={i} className="bg-white rounded-xl p-4 border border-indigo-100 space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="font-bold text-slate-900 text-sm">{job.role_title}</span>
                                          {job.fit_percentage != null && (
                                            <StatusBadge variant={job.fit_percentage >= 75 ? 'success' : 'info'}>
                                              {job.fit_percentage}% Resume Fit
                                            </StatusBadge>
                                          )}
                                        </div>
                                        {job.why_it_fits && (
                                          <p className="text-xs sm:text-sm text-slate-700">{job.why_it_fits}</p>
                                        )}
                                        {job.missing_for_role?.length > 0 && (
                                          <div className="pt-1">
                                            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 mb-1">
                                              Missing for this role:
                                            </p>
                                            <div className="flex flex-wrap gap-1.5">
                                              {job.missing_for_role.map((m, mi) => (
                                                <StatusBadge key={mi} variant="warning">{m}</StatusBadge>
                                              ))}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    )
                                  )}
                                </div>
                              </div>
                            )}

                            {ats.industry_trends_to_learn?.length > 0 && (
                              <div className="bg-sky-50/70 rounded-2xl p-5 border border-sky-200/70 space-y-3">
                                <h4 className="font-bold text-sky-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                                  <FiTrendingUp /> Current &amp; Growing Industry Skills to Learn
                                </h4>
                                <div className="space-y-3">
                                  {ats.industry_trends_to_learn.map((trend, i) =>
                                    typeof trend === 'string' ? (
                                      <div key={i} className="bg-white rounded-xl p-3.5 border border-sky-100 text-sm text-sky-950 font-medium">
                                        {trend}
                                      </div>
                                    ) : (
                                      <div key={i} className="bg-white rounded-xl p-4 border border-sky-100 space-y-1.5">
                                        <p className="font-bold text-slate-900 text-sm">{trend.skill}</p>
                                        {trend.why_trending && (
                                          <p className="text-xs sm:text-sm text-slate-700">{trend.why_trending}</p>
                                        )}
                                        {trend.how_to_start && (
                                          <p className="text-xs text-sky-900 bg-sky-50 rounded-lg px-3 py-1.5">
                                            <strong>How to start:</strong> {trend.how_to_start}
                                          </p>
                                        )}
                                      </div>
                                    )
                                  )}
                                </div>
                              </div>
                            )}

                            {ats.must_have_in_resume?.length > 0 && (
                              <div className="bg-violet-50/70 rounded-2xl p-5 border border-violet-200/70 space-y-3">
                                <h4 className="font-bold text-violet-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                                  <FiCheckCircle /> Must Be Present in Your Resume
                                </h4>
                                <div className="space-y-3">
                                  {ats.must_have_in_resume.map((item, i) =>
                                    typeof item === 'string' ? (
                                      <div key={i} className="bg-white rounded-xl p-3.5 border border-violet-100 text-sm text-violet-950 font-medium">
                                        {item}
                                      </div>
                                    ) : (
                                      <div key={i} className="bg-white rounded-xl p-4 border border-violet-100 space-y-1.5">
                                        <p className="font-bold text-slate-900 text-sm">{item.requirement}</p>
                                        {item.reason && (
                                          <p className="text-xs sm:text-sm text-slate-700">{item.reason}</p>
                                        )}
                                        {item.example && (
                                          <p className="text-xs text-violet-900 bg-violet-50 rounded-lg px-3 py-1.5">
                                            <strong>Example:</strong> {item.example}
                                          </p>
                                        )}
                                      </div>
                                    )
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {ats.recommended_roles?.length > 0 && (
                          <div className="space-y-4">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                              <FiBriefcase className="text-primary-600" />
                              Recommended Jobs & Target Roles
                            </h3>
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              {ats.recommended_roles.map((role, idx) => (
                                <div
                                  key={idx}
                                  className="border border-slate-200 rounded-2xl p-5 space-y-3 flex flex-col justify-between bg-white"
                                >
                                  <div className="space-y-2.5">
                                    <div className="flex items-start justify-between gap-2">
                                      <h4 className="font-bold text-slate-900 text-sm">{role.role_title}</h4>
                                      <StatusBadge variant="info">{role.match_percentage}% Match</StatusBadge>
                                    </div>
                                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{role.why_you_fit}</p>
                                    {role.matching_skills?.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {role.matching_skills.map((sk) => (
                                          <StatusBadge key={sk} variant="success">{sk}</StatusBadge>
                                        ))}
                                      </div>
                                    )}
                                    {role.missing_skills_to_add?.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {role.missing_skills_to_add.map((sk) => (
                                          <StatusBadge key={sk} variant="warning">+ {sk}</StatusBadge>
                                        ))}
                                      </div>
                                    )}
                                    {role.job_search_keywords?.length > 0 && (
                                      <p className="text-xs text-slate-500">
                                        <strong>Search Titles:</strong> {role.job_search_keywords.join(' · ')}
                                      </p>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/interviews?round=technical&resume_id=${active.id}`)}
                                    className="w-full py-2.5 rounded-xl bg-primary-50 text-primary-700 hover:bg-primary-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                                  >
                                    <FiVideo className="w-3.5 h-3.5" /> Practice Interview for This Profile
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {ats.skills_to_upgrade?.length > 0 && (
                          <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                  <FiTrendingUp className="text-primary-600" />
                                  Skills to Upgrade — Student Learning Guide
                                </h3>
                                <p className="text-xs text-slate-500">
                                  Clear, step-by-step explanations of high-impact skills to boost your interview readiness.
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => jdSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                                className="text-xs font-semibold text-primary-700 hover:text-primary-800 inline-flex items-center gap-1"
                              >
                                Match against a specific Job Description <FiArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              {ats.skills_to_upgrade.map((sk, idx) => (
                                <div key={idx} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-3">
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <h4 className="font-bold text-slate-900 text-sm">{sk.skill_name}</h4>
                                      <p className="text-[11px] text-slate-500">Est. Time: {sk.estimated_time || '1 week'}</p>
                                    </div>
                                    <StatusBadge
                                      variant={
                                        String(sk.priority).toLowerCase().includes('high')
                                          ? 'danger'
                                          : String(sk.priority).toLowerCase().includes('medium')
                                          ? 'warning'
                                          : 'info'
                                      }
                                    >
                                      {sk.priority || 'Recommended'}
                                    </StatusBadge>
                                  </div>
                                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                                    <strong>What it is:</strong> {sk.simple_explanation}
                                  </p>
                                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200/70 rounded-xl px-3 py-2">
                                    <strong>What you still need:</strong> {sk.what_you_still_need}
                                  </p>
                                  {sk.how_to_learn_steps?.length > 0 && (
                                    <div className="space-y-1">
                                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                        Step-by-Step Upgrade Plan
                                      </p>
                                      <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                                        {sk.how_to_learn_steps.map((step, sIdx) => (
                                          <li key={sIdx}>{step}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center space-y-3">
                        <p className="text-sm text-slate-600">
                          No ATS breakdown is stored yet for this resume.
                        </p>
                        <button
                          type="button"
                          onClick={() => runAnalysisForResume(active)}
                          className="px-4 py-2 rounded-xl bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700"
                        >
                          Run ATS Evaluation
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: ORGANISED EXTRACTED RESUME DETAILS (PREVIEW & EDIT) */}
                {workspaceTab === 'details' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          {editDetailsMode ? 'Edit & Confirm Extracted Fields' : 'Structured Candidate Profile'}
                        </h3>
                        <p className="text-xs text-slate-500">
                          Review extracted sections below and correct any parsing errors before syncing to ChromaDB RAG.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditDetailsMode((v) => !v)}
                        className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                      >
                        {editDetailsMode ? (
                          <>
                            <FiEye className="w-3.5 h-3.5" /> Switch to Formatted View
                          </>
                        ) : (
                          <>
                            <FiEdit3 className="w-3.5 h-3.5 text-primary-600" /> Edit Extracted Information
                          </>
                        )}
                      </button>
                    </div>

                    {editDetailsMode ? (
                      <form onSubmit={handleSaveConfirmedDetails} className="space-y-5">
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                          {[
                            ['full_name', 'Full Name'],
                            ['email', 'Email'],
                            ['phone', 'Phone'],
                            ['location', 'Location'],
                            ['college_university', 'College / University'],
                            ['degree', 'Degree'],
                            ['graduation_year', 'Graduation Year'],
                            ['programming_languages', 'Programming Languages'],
                            ['frameworks', 'Frameworks'],
                            ['technologies', 'Technologies'],
                          ].map(([name, label]) => (
                            <div key={name}>
                              <label className="text-xs font-semibold text-slate-700">{label}</label>
                              <input
                                name={name}
                                value={form[name]}
                                onChange={setField}
                                className="mt-1 w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                              />
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {[
                            ['professional_summary', 'Professional Summary', 3],
                            ['technical_skills', 'All Technical Skills (comma-separated)', 3],
                            ['education', 'Education Details', 3],
                            ['projects', 'Projects & Architecture', 5],
                            ['work_experience', 'Work Experience', 4],
                            ['internships', 'Internships', 4],
                            ['certifications', 'Certifications', 3],
                            ['achievements', 'Achievements & Hackathons', 3],
                          ].map(([name, label, rows]) => (
                            <div key={name}>
                              <label className="text-xs font-semibold text-slate-700">{label}</label>
                              <textarea
                                name={name}
                                value={form[name]}
                                onChange={setField}
                                rows={rows}
                                className="mt-1 w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                              />
                            </div>
                          ))}
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-slate-700">
                            Positions of Responsibility & Other Extracted Info
                          </label>
                          <textarea
                            name="positions_of_responsibility"
                            value={form.positions_of_responsibility}
                            onChange={setField}
                            rows={2}
                            className="mt-1 w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                          />
                        </div>

                        <div className="flex flex-wrap justify-end gap-3 pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => {
                              syncFormFromResume(active)
                              setEditDetailsMode(false)
                            }}
                            className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Discard Changes
                          </button>
                          <button
                            type="submit"
                            disabled={saving}
                            className="px-6 py-2.5 rounded-xl bg-primary-600 text-white text-xs sm:text-sm font-semibold hover:bg-primary-700 disabled:opacity-60"
                          >
                            {saving ? 'Saving, Re-scoring & Updating ChromaDB...' : 'Save Confirmed Details & Update RAG'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                        {/* Left Structured Sections */}
                        <div className="lg:col-span-5 space-y-4">
                          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <FiUser className="text-primary-600" /> Personal Information
                            </h4>
                            <dl className="grid grid-cols-1 gap-2 text-sm">
                              <div>
                                <dt className="text-xs text-slate-400">Full Name</dt>
                                <dd className="font-semibold text-slate-900">{form.full_name || '—'}</dd>
                              </div>
                              <div>
                                <dt className="text-xs text-slate-400">Email</dt>
                                <dd className="font-medium text-slate-800">{form.email || '—'}</dd>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <dt className="text-xs text-slate-400">Phone</dt>
                                  <dd className="font-medium text-slate-800">{form.phone || '—'}</dd>
                                </div>
                                <div>
                                  <dt className="text-xs text-slate-400">Location</dt>
                                  <dd className="font-medium text-slate-800">{form.location || '—'}</dd>
                                </div>
                              </div>
                            </dl>
                          </div>

                          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <FiBookOpen className="text-primary-600" /> Education
                            </h4>
                            <p className="text-sm font-semibold text-slate-900">
                              {form.degree || 'Degree not specified'}
                            </p>
                            <p className="text-xs text-slate-600">
                              {form.college_university || 'Institution not specified'}
                              {form.graduation_year ? ` · Class of ${form.graduation_year}` : ''}
                            </p>
                            {form.education && (
                              <p className="text-xs text-slate-600 whitespace-pre-line pt-1 border-t border-slate-200/70">
                                {form.education}
                              </p>
                            )}
                          </div>

                          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <FiSliders className="text-primary-600" /> Technical Skills
                            </h4>
                            {uniqueSkills.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {uniqueSkills.map((sk) => (
                                  <span
                                    key={sk}
                                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700"
                                  >
                                    {sk}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-slate-500">No technical skills extracted yet.</p>
                            )}
                          </div>

                          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <FiAward className="text-primary-600" /> Certifications & Achievements
                            </h4>
                            <div className="space-y-2 text-xs text-slate-700 whitespace-pre-line">
                              <p>{form.certifications || 'No certifications extracted.'}</p>
                              {form.achievements && (
                                <p className="pt-2 border-t border-slate-200/70">{form.achievements}</p>
                              )}
                              {form.positions_of_responsibility && (
                                <p className="pt-2 border-t border-slate-200/70">
                                  <strong>Responsibilities:</strong> {form.positions_of_responsibility}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Right Summary, Projects & Experience */}
                        <div className="lg:col-span-7 space-y-4">
                          {form.professional_summary && (
                            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                Professional Summary
                              </h4>
                              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                                {form.professional_summary}
                              </p>
                            </div>
                          )}

                          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <FiLayers className="text-primary-600" /> Projects & Architecture
                            </h4>
                            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                              {form.projects || 'No projects extracted yet. Click "Edit Extracted Information" to add projects.'}
                            </p>
                          </div>

                          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <FiBriefcase className="text-primary-600" /> Work Experience & Internships
                            </h4>
                            {form.work_experience || form.internships ? (
                              <div className="space-y-3 text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                                {form.work_experience && (
                                  <div>
                                    <p className="text-xs font-bold text-slate-500 mb-1">Work Experience</p>
                                    <p>{form.work_experience}</p>
                                  </div>
                                )}
                                {form.internships && (
                                  <div className={form.work_experience ? 'pt-3 border-t border-slate-100' : ''}>
                                    <p className="text-xs font-bold text-slate-500 mb-1">Internships</p>
                                    <p>{form.internships}</p>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <p className="text-sm text-slate-500">No work experience or internships extracted yet.</p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: RAG DIAGNOSTICS & RETRIEVED CONTEXT PREVIEW */}
                {workspaceTab === 'rag' && (
                  <div className="space-y-6">
                    {/* Diagnostics Metadata Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Document IDs
                        </p>
                        <p className="text-sm font-bold text-slate-900 font-mono">
                          {ragInfo?.document_ids?.length ? ragInfo.document_ids.map((id) => `#${id}`).join(', ') : 'None'}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {ragInfo?.source_refs?.join(', ') || `resume:${active.id}`}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Verified Vector Chunks
                        </p>
                        <p className="text-lg font-extrabold text-slate-900">
                          {ragInfo?.vector_count ?? 0} chunks
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {ragInfo?.verified_in_chroma ? 'Verified in ChromaDB' : 'Not stored in ChromaDB'}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Embedding Model
                        </p>
                        <p className="text-sm font-bold text-slate-900 font-mono">
                          {ragInfo?.embedding_model || 'all-MiniLM-L6-v2'}
                        </p>
                        <p className="text-[11px] text-slate-500">384-d cosine similarity</p>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Last Indexed
                        </p>
                        <p className="text-xs font-bold text-slate-900 flex items-center gap-1 mt-1">
                          <FiClock className="w-3.5 h-3.5 text-primary-600 shrink-0" />
                          {ragInfo?.last_indexed_at
                            ? new Date(ragInfo.last_indexed_at).toLocaleString()
                            : 'Never indexed'}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Last Retrieval Status
                        </p>
                        {ragInfo?.last_retrieval ? (
                          <>
                            <StatusBadge
                              variant={
                                ragInfo.last_retrieval.status === 'hit'
                                  ? 'success'
                                  : ragInfo.last_retrieval.status === 'error'
                                  ? 'danger'
                                  : 'warning'
                              }
                            >
                              {ragInfo.last_retrieval.status.toUpperCase()} ({ragInfo.last_retrieval.retrieved_count} hits)
                            </StatusBadge>
                            <p className="text-[11px] text-slate-500">
                              Score {ragInfo.last_retrieval.top_score} · {ragInfo.last_retrieval.latency_ms}ms
                            </p>
                          </>
                        ) : (
                          <p className="text-xs font-semibold text-slate-500 mt-1">No retrievals logged yet</p>
                        )}
                      </div>
                    </div>

                    {/* Interactive Retrieve & Inspect Context */}
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">
                            Inspect Retrieved RAG Context (User-Isolated)
                          </h3>
                          <p className="text-xs text-slate-500">
                            Run a real similarity query against ChromaDB strictly filtered to your authenticated account and Resume #{active.id}.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleReindexRag(active)}
                          disabled={reindexing}
                          className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                        >
                          <FiRefreshCw className={`w-3.5 h-3.5 ${reindexing ? 'animate-spin' : ''}`} />
                          Re-index Resume Vectors
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <div className="relative flex-1">
                          <FiSearch className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={ragQuery}
                            onChange={(e) => setRagQuery(e.target.value)}
                            placeholder="Query e.g. React projects, IoT ESP32, SQL internships..."
                            className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handlePreviewRagContext(ragQuery)}
                          disabled={ragPreviewLoading}
                          className="px-5 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition"
                        >
                          <FiDatabase className="w-4 h-4" />
                          {ragPreviewLoading ? 'Retrieving Chunks...' : 'Inspect Retrieved Context'}
                        </button>
                      </div>

                      {ragPreview && (
                        <div className="space-y-3 pt-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                            <span>
                              Retrieved <strong className="text-slate-900">{ragPreview.retrieved_chunks?.length || 0}</strong> chunks
                              ({ragPreview.stored_chunk_count} total chunks stored for Resume #{ragPreview.resume_id})
                            </span>
                            <StatusBadge variant="success" dot>
                              Strict User + Resume Isolation Verified
                            </StatusBadge>
                          </div>

                          {ragPreview.retrieved_chunks?.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                              {ragPreview.retrieved_chunks.map((ch) => (
                                <div
                                  key={ch.chunk_id}
                                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-mono text-[11px] font-bold text-primary-700">
                                      {ch.chunk_id}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <StatusBadge variant="info">{ch.document_type || 'chunk'}</StatusBadge>
                                      {ch.score !== null && ch.score !== undefined && (
                                        <StatusBadge variant="success">
                                          Score {(ch.score * 100).toFixed(0)}%
                                        </StatusBadge>
                                      )}
                                    </div>
                                  </div>
                                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                                    {ch.text}
                                  </p>
                                  <p className="text-[11px] text-slate-400 font-mono">
                                    doc={ch.metadata?.document_id || '—'} · resume={ch.metadata?.resume_id || active.id} · topic={ch.topic || 'general'}
                                  </p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4">
                              No chunks found in ChromaDB for this resume yet. Click &quot;Re-index Resume Vectors&quot; above to generate and store embeddings.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* Manual Resume Entry Modal / Drawer (Hidden until user clicks "Enter Details Manually") */}
      <AnimatePresence>
        {manualOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 12 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Enter Resume Details Manually</h2>
                  <p className="text-xs text-slate-500">
                    Saved resumes are scored by ATS and indexed privately into ChromaDB for AI interviews.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => !saving && setManualOpen(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <FiX className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleManualSubmit} className="p-6 overflow-y-auto space-y-4 text-sm">
                {manualValidation && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 text-xs font-medium">
                    {manualValidation}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold text-slate-700">Resume Label / Title (optional)</label>
                    <input
                      name="original_filename"
                      value={manualForm.original_filename}
                      onChange={setManualField}
                      placeholder="e.g. Backend Engineering Resume"
                      className="mt-1 w-full px-3.5 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  {[
                    ['full_name', 'Full Name *'],
                    ['email', 'Email'],
                    ['phone', 'Phone'],
                    ['location', 'Location'],
                    ['college_university', 'College / University'],
                    ['degree', 'Degree'],
                    ['graduation_year', 'Graduation Year'],
                    ['programming_languages', 'Programming Languages'],
                    ['frameworks', 'Frameworks'],
                    ['technologies', 'Tools & Technologies'],
                  ].map(([name, label]) => (
                    <div key={name}>
                      <label className="text-xs font-semibold text-slate-700">{label}</label>
                      <input
                        name={name}
                        value={manualForm[name]}
                        onChange={setManualField}
                        className="mt-1 w-full px-3.5 py-2 border border-slate-200 rounded-xl"
                      />
                    </div>
                  ))}
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700">Technical Skills Summary (comma-separated)</label>
                  <input
                    name="technical_skills"
                    value={manualForm.technical_skills}
                    onChange={setManualField}
                    placeholder="Python, Django, React, SQL, Docker"
                    className="mt-1 w-full px-3.5 py-2 border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-700">Projects & Architecture</label>
                    <textarea
                      name="projects"
                      value={manualForm.projects}
                      onChange={setManualField}
                      rows={3}
                      placeholder="Key projects, tech stack, and measurable impact..."
                      className="mt-1 w-full px-3.5 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700">Work Experience / Internships</label>
                    <textarea
                      name="internships"
                      value={manualForm.internships}
                      onChange={setManualField}
                      rows={3}
                      placeholder="Internships, roles, and engineering outcomes..."
                      className="mt-1 w-full px-3.5 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700">Certifications & Achievements</label>
                  <textarea
                    name="certifications"
                    value={manualForm.certifications}
                    onChange={setManualField}
                    rows={2}
                    placeholder="Courses, workshops, hackathons, awards..."
                    className="mt-1 w-full px-3.5 py-2 border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => !saving && setManualOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
                  >
                    {saving ? 'Saving & Indexing...' : 'Save, Score & Index for RAG'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Secure Document Preview Modal */}
      <AnimatePresence>
        {previewDoc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 12 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    {previewDoc.original_filename || `Resume #${previewDoc.id}`}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {formatBytes(previewDoc.file_size_bytes)} · Parsed via {previewDoc.extraction_method.toUpperCase()} · ATS {Math.round(previewDoc.resume_score || 0)}/100
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {previewDoc.has_file && (
                    <button
                      type="button"
                      onClick={() => handleDownload(previewDoc)}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                    >
                      <FiDownload className="w-3.5 h-3.5" /> Download Original
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewDoc
                      closeDocumentPreview()
                      syncFormFromResume(target)
                      setWorkspaceTab('details')
                      setEditDetailsMode(true)
                    }}
                    className="px-3.5 py-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <FiEdit3 className="w-3.5 h-3.5" /> Edit Extracted Fields
                  </button>
                  <button
                    type="button"
                    onClick={closeDocumentPreview}
                    className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    aria-label="Close document preview"
                  >
                    <FiX className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-6">
                {previewLoading ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-600 font-medium">
                    Loading encrypted private document...
                  </div>
                ) : previewBlobUrl && previewDoc.file_type === 'pdf' ? (
                  <iframe
                    src={previewBlobUrl}
                    title={previewDoc.original_filename || 'Resume PDF Preview'}
                    className="w-full h-full min-h-[600px] rounded-xl border border-slate-200 bg-white shadow-sm"
                  />
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 max-w-3xl mx-auto space-y-5">
                    <div className="border-b border-slate-100 pb-4">
                      <h4 className="text-xl font-bold text-slate-900">
                        {previewDoc.parsed_data?.full_name || previewDoc.extracted_name || previewDoc.original_filename}
                      </h4>
                      <p className="text-sm text-slate-600 mt-1">
                        {[previewDoc.parsed_data?.email || previewDoc.extracted_email, previewDoc.parsed_data?.phone || previewDoc.extracted_phone, previewDoc.parsed_data?.location]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    {previewDoc.raw_text ? (
                      <pre className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed font-sans">
                        {previewDoc.raw_text}
                      </pre>
                    ) : (
                      <p className="text-sm text-slate-500">No raw document text stored for this entry.</p>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Resume?"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.original_filename || `Resume #${deleteTarget.id}`}", parsed records, and all associated ChromaDB RAG embeddings?`
            : ''
        }
        confirmLabel="Delete Resume"
        tone="danger"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  )
}
