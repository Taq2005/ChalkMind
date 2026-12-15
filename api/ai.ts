/**
 * ChalkMind AI backend: one Vercel serverless function (POST /api/ai).
 *
 * Two actions, both returning JSON only:
 *   { action: "convert", image: <base64 PNG>, mimeType? }
 *       -> { latex, plainExpression, type: "equation" | "function" | "expression" }
 *   { action: "explain", latex, plainExpression, type }
 *       -> { steps: [{ latex, text }], answerKind, answer, variable }
 *
 * The Gemini key lives in GEMINI_API_KEY and never reaches the browser.
 * The model comes from GEMINI_MODEL (defaults to a Flash-Lite model).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'

const DEFAULT_MODEL = 'gemini-3.5-flash-lite'
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
const TIMEOUT_MS = 25_000
const MAX_IMAGE_BASE64_CHARS = 3_400_000 // keeps us under Vercel's 4.5 MB request limit
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp'])

type ErrorCode =
  | 'METHOD'
  | 'BAD_REQUEST'
  | 'TOO_LARGE'
  | 'NO_KEY'
  | 'BAD_KEY'
  | 'RATE_LIMIT'
  | 'MODEL_NOT_FOUND'
  | 'BLOCKED'
  | 'UNREADABLE'
  | 'UPSTREAM'
  | 'TIMEOUT'

class ApiError extends Error {
  status: number
  code: ErrorCode
  retryAfter?: number
  constructor(status: number, code: ErrorCode, message: string, retryAfter?: number) {
    super(message)
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

/* ------------------------------ prompts ------------------------------ */

const CONVERT_SYSTEM = `You transcribe handwritten mathematics from an image of a teacher's whiteboard.
Return JSON with:
- latex: the writing as valid KaTeX, with no $ delimiters.
- plainExpression: the same maths in math.js syntax. Use * for every multiplication (3*x, 2*(x+1)), ^ for powers, sqrt(), sin(), cos(), tan(), log() (natural log), exp(), abs(), pi, e. The variable is x unless the writing clearly uses another letter.
- type:
  "function"   when it has the form y = f(x) or f(x) = ...; plainExpression is ONLY the right-hand side in x (for y = x^2 - 3x use "x^2 - 3*x").
  "equation"   when it contains "=" in any other form (e.g. x^2 - 5x + 6 = 0, x^2 + y^2 = 9); plainExpression keeps the full equation.
  "expression" when it has no "=" (e.g. 2 + 3 * 4, (x + 1)^2).
Transcribe exactly what is written. Do NOT solve, simplify or correct it. If nothing legible is written, return empty strings for latex and plainExpression and type "expression".`

const EXPLAIN_SYSTEM = `You are a patient maths teacher explaining one problem to a student on a whiteboard.
You are given a problem as LaTeX and as a math.js expression. Produce an ordered list of 2 to 7 steps.
Each step has:
- latex: the maths for that step as valid KaTeX, no $ delimiters.
- text: one short plain sentence (max 22 words) saying what is being done and why.
Also return a machine-checkable final result so the app can verify it with math.js:
- answerKind:
  "value"       when the problem is a numeric expression with no variables; answer = [the numeric value as a math.js expression].
  "solutions"   when the problem is an equation, or a function whose x-intercepts you found; answer = every REAL solution, each as a math.js expression (e.g. "2", "-1/2", "(1+sqrt(5))/2"). If there are no real solutions use "none".
  "equivalent"  when the problem is an expression with variables that you simplified, expanded or factorised; answer = [the final form as a math.js expression].
  "none"        for anything else (for example describing a function's shape when it has no real roots).
- answer: array of strings as above (empty array for "none").
- variable: the variable you solved for (usually "x").
Be accurate. Use * for multiplication and ^ for powers inside answer strings. Keep every step short enough to fit on a whiteboard.`

/* ------------------------------ schemas ------------------------------ */

const CONVERT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    latex: { type: 'STRING' },
    plainExpression: { type: 'STRING' },
    type: { type: 'STRING', enum: ['equation', 'function', 'expression'] },
  },
  required: ['latex', 'plainExpression', 'type'],
  propertyOrdering: ['latex', 'plainExpression', 'type'],
}

const EXPLAIN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    steps: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { latex: { type: 'STRING' }, text: { type: 'STRING' } },
        required: ['latex', 'text'],
        propertyOrdering: ['latex', 'text'],
      },
    },
    answerKind: { type: 'STRING', enum: ['value', 'solutions', 'equivalent', 'none'] },
    answer: { type: 'ARRAY', items: { type: 'STRING' } },
    variable: { type: 'STRING' },
  },
  required: ['steps', 'answerKind', 'answer', 'variable'],
  propertyOrdering: ['steps', 'answerKind', 'answer', 'variable'],
}

/* ------------------------------ helpers ------------------------------ */

const clean = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/\$/g, '').trim().slice(0, max) : ''

function sendJson(res: VercelResponse, status: number, body: unknown) {
  res.status(status)
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.send(JSON.stringify(body))
}

function parseRetryAfter(res: Response, bodyText: string): number | undefined {
  const header = res.headers.get('retry-after')
  if (header && !Number.isNaN(Number(header))) return Math.ceil(Number(header))
  const m = bodyText.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/)
  return m ? Math.ceil(Number(m[1])) : undefined
}

async function callGemini(opts: {
  system: string
  parts: Array<Record<string, unknown>>
  schema: Record<string, unknown>
}): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY
  if (!key) {
    throw new ApiError(500, 'NO_KEY', 'The server has no GEMINI_API_KEY set. Add it in your Vercel project settings and redeploy.')
  }
  const model = (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim()

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let upstream: Response
  try {
    upstream = await fetch(`${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: 'user', parts: opts.parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: opts.schema,
          maxOutputTokens: 2048,
        },
      }),
    })
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw new ApiError(504, 'TIMEOUT', 'The AI took too long to answer. Please try again.')
    }
    throw new ApiError(502, 'UPSTREAM', 'Could not reach the AI service. Please try again.')
  } finally {
    clearTimeout(timer)
  }

  const text = await upstream.text()

  if (!upstream.ok) {
    if (upstream.status === 429) {
      const retryAfter = parseRetryAfter(upstream, text)
      const wait = retryAfter ? ` Try again in about ${retryAfter}s.` : ' Wait a moment and try again.'
      throw new ApiError(
        429,
        'RATE_LIMIT',
        `The AI is rate-limited right now (free-tier quota reached).${wait} The demo board still works offline.`,
        retryAfter,
      )
    }
    if (upstream.status === 404) {
      throw new ApiError(
        502,
        'MODEL_NOT_FOUND',
        `The model "${model}" is not available for this API key. Set GEMINI_MODEL to a model you can use.`,
      )
    }
    if (upstream.status === 401 || upstream.status === 403 || /API_KEY_INVALID|API key not valid/i.test(text)) {
      throw new ApiError(500, 'BAD_KEY', 'The Gemini API key was rejected. Check GEMINI_API_KEY in your environment variables.')
    }
    throw new ApiError(502, 'UPSTREAM', 'The AI service returned an error. Please try again.')
  }

  let data: any
  try {
    data = JSON.parse(text)
  } catch {
    throw new ApiError(502, 'UPSTREAM', 'The AI service returned an unreadable response.')
  }

  if (data?.promptFeedback?.blockReason) {
    throw new ApiError(422, 'BLOCKED', 'The AI could not process that input.')
  }
  const out: string | undefined = data?.candidates?.[0]?.content?.parts?.find(
    (p: any) => typeof p?.text === 'string' && !p?.thought,
  )?.text
  if (!out) throw new ApiError(502, 'UPSTREAM', 'The AI returned an empty answer. Please try again.')

  try {
    return JSON.parse(out)
  } catch {
    throw new ApiError(502, 'UPSTREAM', 'The AI returned malformed JSON. Please try again.')
  }
}

/* ------------------------------ actions ------------------------------ */

async function convert(body: any) {
  const image = typeof body?.image === 'string' ? body.image.replace(/^data:[^,]+,/, '') : ''
  if (!image) throw new ApiError(400, 'BAD_REQUEST', 'No image was provided.')
  if (image.length > MAX_IMAGE_BASE64_CHARS) {
    throw new ApiError(413, 'TOO_LARGE', 'That selection is too large. Select a smaller area and try again.')
  }
  const mimeType = ALLOWED_MIME.has(body?.mimeType) ? body.mimeType : 'image/png'

  const raw: any = await callGemini({
    system: CONVERT_SYSTEM,
    parts: [{ inlineData: { mimeType, data: image } }, { text: 'Transcribe the handwritten maths in this image.' }],
    schema: CONVERT_SCHEMA,
  })

  const latex = clean(raw?.latex, 400)
  const plainExpression = clean(raw?.plainExpression, 400)
  const type = ['equation', 'function', 'expression'].includes(raw?.type) ? raw.type : 'expression'
  if (!latex || !plainExpression) {
    throw new ApiError(422, 'UNREADABLE', "I couldn't read any maths in that selection. Try writing a little larger or select just the equation.")
  }
  return { latex, plainExpression, type }
}

async function explain(body: any) {
  const latex = clean(body?.latex, 400)
  const plainExpression = clean(body?.plainExpression, 400)
  const type = clean(body?.type, 20) || 'expression'
  if (!latex && !plainExpression) throw new ApiError(400, 'BAD_REQUEST', 'No problem was provided.')

  const raw: any = await callGemini({
    system: EXPLAIN_SYSTEM,
    parts: [{ text: `Problem type: ${type}\nLaTeX: ${latex}\nmath.js: ${plainExpression}\n\nExplain how to solve or work with this, step by step.` }],
    schema: EXPLAIN_SCHEMA,
  })

  const steps = (Array.isArray(raw?.steps) ? raw.steps : [])
    .map((s: any) => ({ latex: clean(s?.latex, 300), text: clean(s?.text, 220) }))
    .filter((s: { latex: string; text: string }) => s.latex || s.text)
    .slice(0, 8)
  if (steps.length === 0) throw new ApiError(502, 'UPSTREAM', 'The AI did not return any steps. Please try again.')

  const answerKind = ['value', 'solutions', 'equivalent', 'none'].includes(raw?.answerKind) ? raw.answerKind : 'none'
  const answer = (Array.isArray(raw?.answer) ? raw.answer : [])
    .map((a: unknown) => clean(a, 120))
    .filter(Boolean)
    .slice(0, 8)
  const variable = /^[a-zA-Z]$/.test(clean(raw?.variable, 2)) ? clean(raw?.variable, 2) : 'x'

  return { steps, answerKind, answer, variable }
}

/* ------------------------------ handler ------------------------------ */

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      throw new ApiError(405, 'METHOD', 'Use POST.')
    }

    let body: any = req.body
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body)
      } catch {
        throw new ApiError(400, 'BAD_REQUEST', 'Request body must be JSON.')
      }
    }
    if (!body || typeof body !== 'object') throw new ApiError(400, 'BAD_REQUEST', 'Request body must be JSON.')

    if (body.action === 'convert') return sendJson(res, 200, await convert(body))
    if (body.action === 'explain') return sendJson(res, 200, await explain(body))
    throw new ApiError(400, 'BAD_REQUEST', 'Unknown action. Use "convert" or "explain".')
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.retryAfter) res.setHeader('Retry-After', String(err.retryAfter))
      return sendJson(res, err.status, { error: err.message, code: err.code, retryAfter: err.retryAfter })
    }
    console.error('Unhandled /api/ai error', err)
    return sendJson(res, 500, { error: 'Something went wrong on the server.', code: 'UPSTREAM' })
  }
}
