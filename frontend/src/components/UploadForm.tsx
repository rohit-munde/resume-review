import { useRef, useState, type DragEvent, type FormEvent } from 'react'

const MAX_BYTES = 5 * 1024 * 1024
const ALLOWED_EXTENSIONS = ['.pdf', '.docx']
const API_BASE = import.meta.env.VITE_API_URL ?? ''

type Status =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'done'; reviewId: string }
  | { kind: 'error'; message: string }

function validate(file: File): string | null {
  const name = file.name.toLowerCase()
  if (!ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext))) {
    return 'Please upload a PDF or DOCX file.'
  }
  if (file.size > MAX_BYTES) {
    return 'The file is larger than 5 MB.'
  }
  return null
}

export default function UploadForm() {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [role, setRole] = useState('')
  const [jobDescription, setJobDescription] = useState('')
  const [dragging, setDragging] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })

  function pick(candidate: File | undefined) {
    if (!candidate) return
    const error = validate(candidate)
    if (error) {
      setFile(null)
      setStatus({ kind: 'error', message: error })
      return
    }
    setFile(candidate)
    setStatus({ kind: 'idle' })
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    pick(event.dataTransfer.files[0])
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) {
      setStatus({ kind: 'error', message: 'Choose a resume to review.' })
      return
    }

    const body = new FormData()
    body.append('file', file)
    if (role.trim()) body.append('targetRole', role.trim())
    if (jobDescription.trim()) body.append('jobDescription', jobDescription.trim())

    setStatus({ kind: 'submitting' })
    try {
      const response = await fetch(`${API_BASE}/api/reviews`, { method: 'POST', body })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.message ?? `Upload failed (${response.status}).`)
      }
      setStatus({ kind: 'done', reviewId: data.id })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Upload failed.'
      setStatus({ kind: 'error', message })
    }
  }

  const submitting = status.kind === 'submitting'

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-5 rounded-xl border border-gray-200 p-6"
      noValidate
    >
      <label
        htmlFor="file"
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center gap-2.5 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${
          dragging ? 'border-blue-600 bg-blue-50' : 'border-slate-300 bg-slate-50'
        }`}
      >
        <svg
          width="36"
          height="36"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-blue-700"
          aria-hidden="true"
        >
          <path d="M12 16V4" />
          <path d="M7 9l5-5 5 5" />
          <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </svg>
        {file ? (
          <span className="font-semibold">{file.name}</span>
        ) : (
          <span className="font-semibold">
            Drop your resume here or{' '}
            <span className="text-blue-700 underline">browse files</span>
          </span>
        )}
        <span className="text-sm text-gray-600">PDF or DOCX, up to 5 MB</span>
        <input
          ref={inputRef}
          id="file"
          type="file"
          accept=".pdf,.docx"
          className="sr-only"
          onChange={(event) => pick(event.target.files?.[0])}
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="role" className="text-sm font-semibold">
          Target role <span className="font-normal text-gray-600">(optional)</span>
        </label>
        <input
          id="role"
          type="text"
          value={role}
          onChange={(event) => setRole(event.target.value)}
          placeholder="e.g. Java Full Stack Developer"
          className="h-11 rounded-lg border border-gray-300 px-3 text-[15px] focus:border-blue-600 focus:outline-none"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="jd" className="text-sm font-semibold">
          Job description{' '}
          <span className="font-normal text-gray-600">(optional, for a closer match)</span>
        </label>
        <textarea
          id="jd"
          rows={4}
          value={jobDescription}
          onChange={(event) => setJobDescription(event.target.value)}
          placeholder="Paste the job description here"
          className="resize-y rounded-lg border border-gray-300 px-3 py-2.5 text-[15px] focus:border-blue-600 focus:outline-none"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="h-12 rounded-lg bg-blue-700 font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
      >
        {submitting ? 'Uploading…' : 'Review my resume'}
      </button>

      {status.kind === 'error' && (
        <p role="alert" className="text-center text-sm text-red-700">
          {status.message}
        </p>
      )}
      {status.kind === 'done' && (
        <p role="status" className="text-center text-sm text-green-800">
          Uploaded. Review {status.reviewId} is queued.
        </p>
      )}

      <p id="privacy" className="text-center text-sm leading-relaxed text-gray-600">
        Contact details are removed before analysis. Your file is deleted after 30 days.
      </p>
    </form>
  )
}
