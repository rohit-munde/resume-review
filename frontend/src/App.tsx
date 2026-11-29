import UploadForm from './components/UploadForm'

const PRODUCT_NAME = 'Resume Review'

const steps = [
  { title: 'Upload', body: 'PDF or DOCX, plus a job description if you have one.' },
  { title: 'Get scored', body: 'Overall score, ATS score and evidence for every finding.' },
  { title: 'Fix', body: 'Top fixes, suggested rewrites and a PDF report.' },
]

export default function App() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-gray-900">
      <header className="border-b border-gray-200">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <span className="text-lg font-bold tracking-tight">{PRODUCT_NAME}</span>
          <nav className="flex gap-6 text-sm">
            <a href="#how" className="text-gray-600 hover:text-gray-900">How it works</a>
            <a href="#privacy" className="text-gray-600 hover:text-gray-900">Privacy</a>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 pt-16 pb-12">
        <div className="flex flex-col gap-3 text-center">
          <h1 className="text-4xl leading-tight font-bold tracking-tight">
            Get an honest review of your resume
          </h1>
          <p className="text-[17px] leading-relaxed text-gray-600">
            Upload your resume. We check ATS readability, weak claims and role fit, and show
            exactly what to fix first.
          </p>
        </div>

        <UploadForm />

        <section id="how" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {steps.map((step, i) => (
            <div key={step.title} className="flex flex-col gap-1">
              <span className="text-sm font-semibold text-blue-700">{i + 1}</span>
              <span className="font-semibold">{step.title}</span>
              <span className="text-sm leading-relaxed text-gray-600">{step.body}</span>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-gray-200">
        <div className="mx-auto flex max-w-5xl flex-wrap justify-between gap-4 px-6 py-5 text-sm text-gray-600">
          <span>© {new Date().getFullYear()} {PRODUCT_NAME}</span>
          <span className="flex gap-5">
            <a href="#privacy" className="hover:text-gray-900">Privacy</a>
            <a href="#terms" className="hover:text-gray-900">Terms</a>
          </span>
        </div>
      </footer>
    </div>
  )
}
