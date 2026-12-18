import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  FiCamera as Camera,
  FiCheckCircle as CheckCircle2,
  FiFileText as FileText,
  FiKey as KeyRound,
  FiMail as Mail,
  FiMapPin as MapPin,
  FiPhone as Phone,
  FiSave as Save,
  FiShield as ShieldCheck,
  FiUser as User,
  FiZap as Sparkles,
} from 'react-icons/fi'
import Loader from '../components/Loader'
import {
  ErrorBanner,
  PageHeader,
  StatusBadge,
} from '../components/ui/DesignSystem'
import {
  getMyProfile,
  updateProfile,
  uploadProfilePicture,
} from '../services/profileService'
import { getResultSummary } from '../services/resultsService'
import { getMyResumes } from '../services/resumeService'
import { useAuth } from '../context/AuthContext'

export default function Profile() {
  const { setUser } = useAuth()
  const [profile, setProfile] = useState(null)
  const [summary, setSummary] = useState(null)
  const [latestResume, setLatestResume] = useState(null)
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    designation: '',
    location: '',
    education: '',
    bio: '',
    skills: '',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const loadAll = async () => {
    setLoading(true)
    setError('')
    const [profRes, sumRes, resumesRes] = await Promise.allSettled([
      getMyProfile(),
      getResultSummary(),
      getMyResumes(),
    ])

    if (profRes.status === 'fulfilled') {
      const p = profRes.value.data
      setProfile(p)
      setForm({
        first_name: p.user?.first_name || '',
        last_name: p.user?.last_name || '',
        phone: p.user?.phone || '',
        designation: p.designation || '',
        location: p.location || '',
        education: p.education || '',
        bio: p.bio || '',
        skills: p.skills || '',
      })
    } else {
      setError('Could not load your profile details. Please try again.')
    }

    if (sumRes.status === 'fulfilled') setSummary(sumRes.value.data)
    if (resumesRes.status === 'fulfilled') {
      const list = resumesRes.value.data || []
      setLatestResume(list[0] || null)
    }

    setLoading(false)
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setSuccess('')
    setError('')
    try {
      const res = await updateProfile(form)
      setProfile(res.data)
      if (res.data?.user && setUser) {
        setUser(res.data.user)
      }
      setSuccess('Profile details updated successfully.')
    } catch {
      setError('Could not save profile changes. Please verify your inputs.')
    } finally {
      setSaving(false)
    }
  }

  const handlePicUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingPhoto(true)
    setError('')
    setSuccess('')
    try {
      const res = await uploadProfilePicture(file)
      setProfile(res.data)
      setSuccess('Profile photo updated.')
    } catch {
      setError('Failed to upload profile photo. Please use a valid image file.')
    } finally {
      setUploadingPhoto(false)
    }
  }

  const skillsList = form.skills
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  const displayName =
    [form.first_name, form.last_name].filter(Boolean).join(' ') ||
    profile?.user?.username ||
    'Candidate'

  const initials =
    [form.first_name?.[0], form.last_name?.[0]].filter(Boolean).join('').toUpperCase() ||
    profile?.user?.username?.[0]?.toUpperCase() ||
    'U'

  return (
    <div className="space-y-6">
          <PageHeader
            eyebrow="Candidate Workspace"
            title="Profile & Account"
            subtitle="Manage your candidate identity, technical skillset, security settings, and AI usage quota."
            actions={
              <Link
                to="/resume"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <FileText className="w-3.5 h-3.5 text-primary-600" />
                Resume & RAG Settings
              </Link>
            }
          />

          {error && (
            <div className="mb-5">
              <ErrorBanner message={error} onRetry={loadAll} />
            </div>
          )}

          {success && (
            <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-medium">{success}</span>
            </div>
          )}

          {loading ? (
            <Loader text="Loading candidate profile..." />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Identity & Account Column */}
              <div className="lg:col-span-4 space-y-5">
                <div className="surface-card p-6 text-center space-y-4">
                  <div className="relative inline-block">
                    {profile?.profile_picture ? (
                      <img
                        src={profile.profile_picture}
                        alt={displayName}
                        className="w-24 h-24 rounded-2xl object-cover border-2 border-primary-100 shadow-sm mx-auto"
                      />
                    ) : (
                      <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-primary-600 to-indigo-700 text-white text-2xl font-bold flex items-center justify-center shadow-sm mx-auto">
                        {initials}
                      </div>
                    )}
                    <label
                      title="Upload profile picture"
                      className="absolute -bottom-2 -right-2 w-8 h-8 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center justify-center text-slate-700 hover:text-primary-600 hover:border-primary-300 cursor-pointer transition"
                    >
                      <Camera className="w-4 h-4" />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePicUpload}
                        disabled={uploadingPhoto}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{displayName}</h2>
                    <p className="text-xs font-medium text-primary-600 mt-0.5">
                      {form.designation || 'Software Engineering Candidate'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1 flex items-center justify-center gap-1">
                      <Mail className="w-3.5 h-3.5" />
                      {profile?.user?.email}
                    </p>
                    {form.location && (
                      <p className="text-xs text-slate-500 mt-0.5 flex items-center justify-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {form.location}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    <StatusBadge variant="info" dot>
                      {(profile?.user?.role || 'student').toUpperCase()}
                    </StatusBadge>
                    {latestResume?.rag_indexing?.verified_in_chroma ? (
                      <StatusBadge variant="success" dot>
                        RAG Verified
                      </StatusBadge>
                    ) : (
                      <StatusBadge variant="neutral">Standard Context</StatusBadge>
                    )}
                  </div>

                  {summary && (
                    <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-100">
                      <div className="rounded-xl bg-slate-50 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Tests
                        </p>
                        <p className="text-xl font-bold text-slate-900 mt-0.5">
                          {summary.total_tests_taken || 0}
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Interviews
                        </p>
                        <p className="text-xl font-bold text-slate-900 mt-0.5">
                          {summary.total_interviews_completed || 0}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Account Overview */}
                <div className="surface-card p-5 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-primary-600" />
                    Account Overview
                  </h3>

                  <div className="text-xs space-y-2 text-slate-600">
                    <div className="flex justify-between">
                      <span>Username</span>
                      <span className="font-semibold text-slate-900">@{profile?.user?.username}</span>
                    </div>
                    {profile?.user?.date_joined && (
                      <div className="flex justify-between">
                        <span>Member Since</span>
                        <span className="font-semibold text-slate-900">
                          {new Date(profile.user.date_joined).toLocaleDateString(undefined, {
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
                    <Link
                      to="/forgot-password"
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Reset Password
                    </Link>
                  </div>
                </div>
              </div>

              {/* Right Edit Form */}
              <form onSubmit={handleSave} className="lg:col-span-8 surface-card p-6 sm:p-7 space-y-6">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center">
                      <User className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Candidate Details</h2>
                      <p className="text-xs text-slate-500">
                        Used to personalize interview tone and workspace recommendations.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      First Name
                    </label>
                    <input
                      type="text"
                      value={form.first_name}
                      onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Last Name
                    </label>
                    <input
                      type="text"
                      value={form.last_name}
                      onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Phone Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        placeholder="+91 9876543210"
                        className="w-full pl-10 pr-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Location
                    </label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={form.location}
                        onChange={(e) => setForm({ ...form, location: e.target.value })}
                        placeholder="Bengaluru, India"
                        className="w-full pl-10 pr-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Target Role / Designation
                    </label>
                    <input
                      type="text"
                      value={form.designation}
                      onChange={(e) => setForm({ ...form, designation: e.target.value })}
                      placeholder="e.g. Full-Stack Software Engineer"
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Education
                    </label>
                    <input
                      type="text"
                      value={form.education}
                      onChange={(e) => setForm({ ...form, education: e.target.value })}
                      placeholder="e.g. B.E. Computer Science"
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Core Skills (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={form.skills}
                    onChange={(e) => setForm({ ...form, skills: e.target.value })}
                    placeholder="Python, React, Django, SQL, System Design"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                  />
                  {skillsList.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {skillsList.slice(0, 14).map((sk) => (
                        <span
                          key={sk}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Professional Bio
                  </label>
                  <textarea
                    rows={4}
                    value={form.bio}
                    onChange={(e) => setForm({ ...form, bio: e.target.value })}
                    placeholder="Brief summary of your background, key projects, and target interview goals..."
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                  />
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-primary-600" />
                    Changes reflect immediately across interviews and reports.
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60 transition"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? 'Saving...' : 'Save Profile'}
                  </button>
                </div>
              </form>
            </div>
          )}
    </div>
  )
}
