# Resume Review

Evidence-based resume reviewer for software engineers and students. Upload a PDF or DOCX and get an overall score, ATS score and projected score, all computed in code, not guessed by AI. Every finding quotes your resume, weak or risky claims are flagged, and suggested rewrites never invent skills or numbers.

> **Status:** early. The upload page works and the API accepts uploads; the review pipeline is not built yet. See [the architecture](docs/architecture.md) for the plan.

## Repository layout

| Folder | What's in it |
| --- | --- |
| `frontend/` | React + Vite + TypeScript + Tailwind upload page |
| `backend/` | Spring Boot 3 (Java 21) API |
| `skill/` | The review methodology (`SKILL.md`): rules, rubric, report format |
| `docs/` | Architecture and design decisions |

## Run it locally

You need Node.js 20+, Java 21 and Maven.

```bash
cp .env.example .env   # then add your keys
```

**Backend** (http://localhost:8080). Spring Boot reads environment variables, not `.env` files, so load them first:

```bash
set -a && source .env && set +a
cd backend
mvn spring-boot:run
```

**Frontend** (http://localhost:5173):

```bash
cd frontend
npm install
npm run dev
```

In development, the frontend forwards `/api` calls to the backend, so no extra setup is needed.

## API

`POST /api/reviews` (multipart form)

| Field | Required | Notes |
| --- | --- | --- |
| `file` | Yes | PDF or DOCX, up to 5 MB |
| `targetRole` | No | e.g. "Java Full Stack Developer" |
| `jobDescription` | No | Pasted job description text |

Returns `202 Accepted` with `{ "id": "...", "status": "queued" }`.

## How reviews work (planned)

1. Parse the resume and run ATS checks in code.
2. Extract facts and claims (Claude Haiku).
3. Rate each rubric criterion 0–4 with quoted evidence (Claude Sonnet).
4. Compute scores in code from those ratings.
5. Write fixes and rewrites (Claude Sonnet), then block any rewrite that adds skills or numbers not in the resume.
6. Render the PDF report.

The model never outputs a score. Details are in [docs/architecture.md](docs/architecture.md).

## Disclaimer

This tool gives feedback on resumes. It does not guarantee interviews or job offers.

## License

[MIT](LICENSE)
