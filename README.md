# ChalkMind

An AI-powered whiteboard for online maths teachers. Write an equation by hand, loop it, and ChalkMind turns it into a live equation, plots it, and walks through the solution one step at a time, with the final answer checked by math.js.

Built for SLAY HACKS 2026.

## What it does

| Feature | How it works |
|---|---|
| **Whiteboard** | Full-screen tldraw canvas: pen, shapes, arrows, text, eraser, undo/redo, zoom, pan. Autosaves to `localStorage`. Dark chalkboard and light paper themes. |
| **Handwriting → maths** | Lasso your strokes, press **Convert to maths**. The selection is exported as a PNG and sent to Gemini, which returns `{ latex, plainExpression, type }`. The ink is replaced by an equation shape rendered with KaTeX. One undo brings the ink back. |
| **Plot it** | Builds a function-plot graph next to the equation: axes, grid, scroll-to-zoom and drag-to-pan (double-click the graph). Works for `y = f(x)`, equations in x (plotted as left minus right, so roots are the x-intercepts) and curves in x and y such as circles. |
| **Explain** | Gemini returns ordered steps (LaTeX plus one sentence each). They are shown one at a time in a steps shape. |
| **Verified badge** | Gemini also returns its final answer in machine-checkable form. math.js substitutes each solution back into the equation, scans for missed real roots, compares simplified expressions at test points, or re-evaluates numeric values. A green **Verified by math.js** badge appears only when they agree; a mismatch is flagged instead of hidden. |
| **Response cache** | AI responses are cached in `localStorage`, keyed by a SHA-256 hash of the image bytes (Convert) or the normalised expression (Explain). Repeats are instant and cost no quota. |
| **Demo board** | **Load demo board** adds worked examples and seeds the cache, so Plot it and Explain work with no network and no API quota. |
| **Loading and errors** | Shimmer on shapes while the AI works; friendly toasts for rate limits (429), offline, missing key, unreadable handwriting and oversized selections. |

## AI implementation

- **Model:** Google Gemini via the REST API, called only from one Vercel serverless function, `api/ai.ts`.
- **Default model:** `gemini-3.5-flash-lite`, changeable with the `GEMINI_MODEL` env var (use a stronger Flash model if handwriting accuracy is not good enough).
- **Two actions:** `convert` (multimodal: image in, structured JSON out) and `explain` (text in, structured JSON out). Both use Gemini's `responseMimeType: application/json` with a `responseSchema`, and the server validates and trims the result again before returning it.
- **The AI never has the last word on maths.** The model proposes steps and an answer; math.js independently checks the answer in the browser.
- **The key stays on the server.** `GEMINI_API_KEY` is read inside the function and sent in a request header. It is not prefixed `VITE_`, so Vite never bundles it.
- **429 handling:** rate limits return HTTP 429 with a clear message and a `Retry-After` hint taken from Gemini's `retryDelay`.

## Stack

React 19, Vite, TypeScript, Tailwind CSS 4, tldraw 5, KaTeX, function-plot, math.js, Lucide icons. Backend: one Vercel serverless function.

## Run locally

Requires **Node.js 20.19+ or 22.12+** (Vite 8). Works on Windows, macOS and Linux.

```bash
npm install
cp .env.example .env.local      # then fill in GEMINI_API_KEY
npx vercel dev                  # runs the app and /api/ai together
```

`npm run dev` (plain Vite) also works, but it does not serve `/api/ai`, so Convert and Explain on new problems will show an "AI backend not running" message. The demo board still works.

## Deploy to Vercel

1. Push this folder to a GitHub repo and import it in Vercel (the Vite preset is detected automatically).
2. In **Project → Settings → Environment Variables**, add:
   - `GEMINI_API_KEY` (get one at <https://aistudio.google.com/apikey>)
   - `GEMINI_MODEL` (optional)
   - `VITE_TLDRAW_LICENSE_KEY` (optional, see below)
3. Redeploy so the variables take effect.

## tldraw licence

tldraw is free to evaluate but needs a licence key for production use; without one it shows a small "Get a license for production" notice. ChalkMind reads the key from `VITE_TLDRAW_LICENSE_KEY` and passes it to tldraw. This variable is public by design (tldraw keys are bound to your domain). Check tldraw's current terms and, for a hackathon, whether their free tier covers your use.

## Project layout

```
api/ai.ts              Gemini serverless function (convert + explain)
src/App.tsx            tldraw setup, autosave, lasso, wiring
src/actions.ts         Convert / Plot / Explain flows and error messages
src/demo.ts            Demo board + seeded cache
scripts/               Copies tldraw's fonts/icons into public/ on install, dev and build
src/shapes/            Equation, Graph and Steps custom shapes
src/lib/mathcheck.ts   math.js verification and plot-spec logic
src/lib/ai.ts          Browser client + response cache
src/components/        Toolbar, lasso layer, context bar, top bar
```

## Using it

1. Pick the **pen** and write an equation.
2. Pick the **lasso**, loop the handwriting, press **Convert to maths**.
3. With the equation selected, press **Plot it** or **Explain**.
4. Use **Next** on the steps card to reveal one step at a time.

No AI quota? Press **Load demo board**.

## Known limits

- Handwriting recognition quality depends on the model you set in `GEMINI_MODEL`; write large and clearly.
- Auto-verification covers single-variable equations, numeric values and expression simplification. Anything else shows a grey "Not auto-checked" badge rather than a false green one.
- The board is saved in your browser only (no accounts, no sync).
