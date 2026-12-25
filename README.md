<div align="center">

# ✏️ ChalkMind

### The whiteboard that understands what teachers write.

**Write maths by hand → get a real equation, a graph, verified step-by-step working, and instant marking.**

[![Try it live](https://img.shields.io/badge/▶_Try_it_live-chalkmind.vercel.app-f6e27a?style=for-the-badge&labelColor=101a16)](https://chalkmind.vercel.app/)
&nbsp;
![Built for](https://img.shields.io/badge/SLAY_HACKS-2026-101a16?style=for-the-badge&labelColor=101a16&color=6fdc9b)

<br>

<a href="https://chalkmind.vercel.app/"><img src="docs/screenshots/09-ai-graph-with-badge.png" alt="ChalkMind: an AI-drawn graph with the AI badge" width="820"></a>

</div>

---

## 🧩 The problem

Teaching maths online is harder than it looks, and the tools are the reason.

| What a teacher does in a classroom | What happens on a normal online whiteboard |
|---|---|
| Writes `x² − 5x + 6 = 0` on the board in five seconds | Handwriting is just **pixels**. Nothing can read it, graph it or check it. |
| Sketches the parabola next to it | Switch to another app, retype the function, screenshot it, paste it back. |
| Walks through the working one step at a time | Pre-make slides, or type LaTeX by hand and hope it compiles. |
| Marks a student's work with a red pen | Squint at a photo, then type comments somewhere else. |

So teachers lose time **switching tools**, students lose the **flow** of the lesson, and a wrong answer can slip through because nobody had time to double-check every line.

> **The gap:** whiteboards are free-form but "dumb"; maths tools are smart but rigid. Teachers need both at once, without leaving the board.

## 💡 The idea

**Keep writing by hand. Let the board do the rest.**

```mermaid
flowchart LR
    A["✍️ Write by hand"] --> B["⭕ Loop it with the lasso"]
    B --> C["🧮 Real equation"]
    C --> D["📈 Plot it"]
    C --> E["🪜 Explain it"]
    C --> F["✅ Check it"]
    E --> G["🛡️ Verified by math.js"]
```

And the one rule that makes it trustworthy:

> ### 🛡️ The AI never has the last word on maths.
> The AI *proposes* steps and verdicts. **math.js independently re-checks** them in the browser. If they disagree, **math.js wins** and the board says so. A green "Verified" badge only appears when the numbers actually agree.

---

## 🚀 Try it in 60 seconds

**👉 [chalkmind.vercel.app](https://chalkmind.vercel.app/)**

Pick a path:

<details open>
<summary><b>🟢 No setup: use the demo board</b></summary>

1. Open the live link.
2. Press **Load demo board** (top bar). It adds worked examples.
3. Click an equation, then press **Plot it** or **Explain**.
4. Select the two matrices (Shift-click) and press **Add** or **Multiply**.

The demo works with no AI quota at all.
</details>

<details>
<summary><b>✍️ Handwriting to maths</b></summary>

1. Choose the **pen** and write an equation, e.g. `x² − 5x + 6 = 0`.
2. Choose the **lasso** and loop your handwriting.
3. Press **Convert to maths**. Your ink becomes a real, editable equation.
4. With it selected, press **Plot it** (roots are marked) or **Explain** (steps + ✅ badge).

Made a mistake? One **Undo** brings your handwriting back.
</details>

<details>
<summary><b>✨ Ask the AI to draw (Ctrl / Cmd + K)</b></summary>

Press **Ctrl+K** and type things like:

- `plot sin x and cos x from -2π to 2π`
- `right triangle with a 30° angle and labelled sides`
- `number line from -5 to 5 marking -2 and 3`
- `2x2 matrix [[1,2],[3,4]]`

The result appears in the middle of your view, grouped, with a small **AI** badge. Don't like it? **Undo AI action** (bottom-left) removes it.
</details>

<details>
<summary><b>🔴 Check student work</b></summary>

1. Select a student's working (handwritten or typed equations, one per line).
2. Press **Check**.
3. A **red circle and a short note** appear on the first wrong line; **green ticks** mark the correct ones.

math.js re-checks every line it can. If it disagrees with the AI, it overrules it and the note says *"Checked with math.js"*.
</details>

<details>
<summary><b>⌨️ Shortcuts</b></summary>

| Key | Action |
|---|---|
| `Ctrl/Cmd + K` | Ask the AI to draw |
| `M` | New matrix |
| `E` | Type an equation (MathLive) |
| `G` | New graph |
| `X` | Eraser |
| `?` | Show all shortcuts |
</details>

---

## 🖼️ See it work

| 1 · Write and loop | 2 · Real equation |
|:--:|:--:|
| ![Handwriting](docs/screenshots/02-handwriting.png) | ![Converted equation](docs/screenshots/04-converted-equation.png) |

| 3 · Plot it | 4 · Explain, verified |
|:--:|:--:|
| ![Plot with roots](docs/screenshots/05-plot-with-roots.png) | ![Explain with verified badge](docs/screenshots/06-explain-verified.png) |

| 5 · Check student work |
|:--:|
| ![Check student work](docs/screenshots/11-check-student-work.png) |

---

## 🎁 Everything it does

- [x] **Full whiteboard**: pen, shapes, arrows, text, eraser, undo/redo, zoom, pan (tldraw)
- [x] **Handwriting → maths** (Gemini reads the image, KaTeX renders it)
- [x] **Plot it**: graphs with draggable zoom/pan; roots and intersections marked
- [x] **Multi-function graphs**: up to six functions, legend, editable domain and range
- [x] **Matrices**: add, multiply, determinant, inverse, transpose, rank, eigenvalues
- [x] **Handwritten matrices** become real matrices
- [x] **Typed equations** with a visual maths keyboard (MathLive)
- [x] **Explain**: step-by-step solutions, final answer verified by math.js
- [x] **Natural-language drawing** (Ctrl/Cmd+K) with strict validation
- [x] **Check student work**: red circle, comment, ticks, math.js overrides the AI
- [x] **AI badge + Undo AI action** on everything the AI creates
- [x] **Multiple pages**, each autosaved
- [x] **Dark chalkboard and light paper** themes
- [x] **Response cache**: repeats are instant and cost no AI quota

---

## 🧠 How it stays trustworthy

```mermaid
sequenceDiagram
    participant T as Teacher
    participant B as Browser (React + tldraw)
    participant F as /api/ai (Vercel function)
    participant G as Gemini
    T->>B: Loops handwriting / types a request
    B->>B: Checks the local cache first
    B->>F: One request (no API key in the browser)
    F->>G: Structured JSON request (key in a header)
    G-->>F: JSON reply
    F-->>B: Cleaned, size-limited JSON
    B->>B: Validates every field, then math.js re-checks the maths
    B-->>T: Shapes on the board (✅ verified, or flagged)
```

| Safeguard | Why it matters |
|---|---|
| 🔑 **API key lives only on the server** | It is never bundled into the browser build and never sent to the client. |
| 🧾 **Strict JSON, validated twice** | The server trims it; the browser rejects the *whole* command if any action is invalid, so a bad AI answer can't half-draw something. |
| 🧮 **math.js has the last word** | Answers are substituted back into the equation; student lines are compared numerically; disagreements are shown, not hidden. |
| ↩️ **Everything AI-made is undoable** | Each AI result is one batch with a badge. **Undo AI action** removes the latest. |
| ⚡ **Cache** | Same input, same answer, no extra API call. |

<details>
<summary><b>🔧 Technical details</b></summary>

**Stack:** React 19, Vite, TypeScript, Tailwind CSS 4, tldraw 5, KaTeX, MathLive, function-plot, math.js. Backend: one Vercel serverless function, `api/ai.ts`.

**AI:** Google Gemini via REST. `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`. Four actions share one endpoint:

| Action | Input | Output |
|---|---|---|
| `convert` | PNG of handwriting | `{ latex, plainExpression, type }` (or matrix rows) |
| `explain` | an equation | steps + machine-checkable answer |
| `draw` | a short text request | a list of `createGraph / createEquation / createMatrix / createShape` actions |
| `check` | handwriting image or typed lines | `{ lines: [{ latex, correct, comment, y? }], firstErrorIndex }` |

**Project layout**

```
api/ai.ts               The only serverless function (convert, explain, draw, check)
src/App.tsx             tldraw setup, autosave, lasso, wiring
src/actions.ts          Convert / Plot / Explain flows
src/aiactions.ts        Ask-the-AI-to-draw and Check flows
src/lib/drawplan.ts     Strict validator for AI drawing plans
src/lib/checkwork.ts    math.js verification of student working
src/lib/aibatch.ts      AI badge + Undo AI action bookkeeping
src/lib/ai.ts           Browser client + response cache
src/lib/mathcheck.ts    math.js verification and plot logic
src/shapes/             Equation, Graph, Steps, Matrix and AI-mark shapes
src/components/         Toolbar, command bar, context bar, overlays
```
</details>

---

## 🛠️ Run it yourself

Requires **Node.js 20.19+ or 22.12+**.

```bash
npm install
cp .env.example .env.local      # then fill in GEMINI_API_KEY
npx vercel dev                  # runs the app and /api/ai together
```

`npm run dev` also works, but it does not serve `/api/ai`; the demo board still does.

<details>
<summary><b>☁️ Deploy to Vercel</b></summary>

1. Push to GitHub and import the repo in Vercel (the Vite preset is detected).
2. Add environment variables under **Settings → Environment Variables**:
   - `GEMINI_API_KEY`: from <https://aistudio.google.com/apikey> (**never** prefix with `VITE_`)
   - `GEMINI_MODEL`: optional
   - `VITE_TLDRAW_LICENSE_KEY`: tldraw production licence key for your domain. Without it, tldraw stops rendering on a deployed site after a few seconds.
3. Redeploy.
</details>

## ⚠️ Honest limits

- Handwriting accuracy depends on the Gemini model you choose; write large and clearly.
- Automatic verification covers single-variable equations, numeric values and expression simplification. Anything else shows a grey "Not auto-checked" badge instead of a false green one.
- When checking student work, marks don't follow if you move the handwriting afterwards, and positions for handwritten lines come from the AI so can be a few pixels off.
- Boards are saved in your browser only (no accounts, no sync yet).

## 🗺️ What's next

- [ ] Share a board with students via a link
- [ ] Check whole-page worksheets in one go
- [ ] Teacher-defined marking schemes
- [ ] More subjects: physics formulas, chemistry equations

---

<div align="center">

**Made solo for SLAY HACKS 2026.**
Loop it. Plot it. Prove it.

[**▶ Open ChalkMind**](https://chalkmind.vercel.app/)

</div>
