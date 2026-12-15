import { Box, createShapeId, type Editor, type TLShapeId } from 'tldraw'
import { AiError, convertImage, explainProblem } from './lib/ai'
import { findFreeSpot } from './lib/placement'
import { suggestDomains, toPlotSpec, verifyExplain } from './lib/mathcheck'
import type { EquationShape } from './shapes'

export interface Notice {
  title: string
  description?: string
  severity?: 'info' | 'warning' | 'error' | 'success'
}

export interface Ctx {
  editor: Editor
  notify: (n: Notice) => void
  setConverting: (bounds: Box | null) => void
  setExplaining: (id: TLShapeId, on: boolean) => void
}

/** Shape types that count as the teacher's own writing/drawing. */
const INK_TYPES = new Set(['draw', 'line', 'geo', 'arrow'])
const OUR_TYPES = new Set(['equation', 'graph', 'steps'])

export function friendlyError(err: unknown): Notice {
  if (err instanceof AiError) {
    switch (err.code) {
      case 'RATE_LIMIT':
        return {
          title: 'The AI needs a breather',
          description: `${err.message} Tip: “Load demo board” works without any AI quota.`,
          severity: 'warning',
        }
      case 'NETWORK':
        return { title: 'You seem to be offline', description: err.message, severity: 'error' }
      case 'NO_BACKEND':
        return { title: 'AI backend not running', description: err.message, severity: 'error' }
      case 'NO_KEY':
      case 'BAD_KEY':
      case 'MODEL_NOT_FOUND':
        return { title: 'The AI is not set up yet', description: err.message, severity: 'error' }
      case 'UNREADABLE':
        return { title: "Couldn't read that", description: err.message, severity: 'warning' }
      case 'TOO_LARGE':
        return { title: 'Selection too large', description: err.message, severity: 'warning' }
      default:
        return { title: 'Something went wrong', description: err.message, severity: 'error' }
    }
  }
  return { title: 'Something went wrong', description: 'Please try again in a moment.', severity: 'error' }
}

/** Is `p` inside the polygon? (ray casting) */
export function inPolygon(p: { x: number; y: number }, poly: { x: number; y: number }[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** Select every shape that a lasso loop (in page coordinates) mostly encloses. */
export function selectInsidePolygon(editor: Editor, poly: { x: number; y: number }[]): TLShapeId[] {
  const hits: TLShapeId[] = []
  for (const shape of editor.getCurrentPageShapes()) {
    if (editor.isShapeOrAncestorLocked(shape)) continue
    const transform = editor.getShapePageTransform(shape)
    let pts = editor
      .getShapeGeometry(shape)
      .vertices.map((v) => transform.applyToPoint(v))
    if (pts.length === 0) {
      const b = editor.getShapePageBounds(shape)
      if (!b) continue
      pts = [{ x: b.midX, y: b.midY } as (typeof pts)[number]]
    }
    // Sample at most ~60 points per shape.
    const stride = Math.max(1, Math.floor(pts.length / 60))
    let total = 0
    let inside = 0
    for (let i = 0; i < pts.length; i += stride) {
      total++
      if (inPolygon(pts[i], poly)) inside++
    }
    if (total > 0 && inside / total >= 0.6) hits.push(shape.id)
  }
  return hits
}

/** True if at least one hand-drawn stroke is selected. */
export function hasInk(editor: Editor): boolean {
  return editor.getSelectedShapes().some((s) => s.type === 'draw')
}

function ensureVisible(editor: Editor, boxes: Box[]) {
  const target = Box.Common(boxes)
  // Treat the floating top bar and bottom toolbar as occupied space, not just the viewport edge.
  const tl = editor.pageToViewport({ x: target.minX, y: target.minY })
  const br = editor.pageToViewport({ x: target.maxX, y: target.maxY })
  const vp = editor.getViewportScreenBounds()
  const fits = tl.x >= 16 && tl.y >= 76 && br.x <= vp.w - 16 && br.y <= vp.h - 112
  if (fits) return
  editor.zoomToBounds(target.clone().expandBy(40), {
    animation: { duration: 380 },
    inset: 120,
    targetZoom: Math.min(editor.getZoomLevel(), 1),
  })
}

/* ------------------------------------------------------------------ */
/* 1. Handwriting -> equation shape                                    */
/* ------------------------------------------------------------------ */

export async function convertSelection(ctx: Ctx) {
  const { editor } = ctx
  const ink = editor.getSelectedShapes().filter((s) => !OUR_TYPES.has(s.type) && INK_TYPES.has(s.type))
  if (!ink.some((s) => s.type === 'draw')) {
    ctx.notify({ title: 'Select your handwriting first', description: 'Use the lasso (or drag a box) around the strokes, then press Convert.', severity: 'info' })
    return
  }
  const ids = ink.map((s) => s.id)
  const bounds = Box.Common(ids.map((id) => editor.getShapePageBounds(id)).filter((b): b is Box => !!b))

  ctx.setConverting(bounds)
  try {
    // Light background + dark ink gives the model the cleanest picture, whatever the board theme.
    const maxDim = Math.max(bounds.w, bounds.h) + 48
    const scale = Math.min(2.5, 1400 / Math.max(maxDim, 1))
    const { blob } = await editor.toImage(ids, { format: 'png', background: true, darkMode: false, padding: 24, scale, pixelRatio: 1 })
    const { result } = await convertImage(blob)

    // One undo step: removes the equation and brings the ink back.
    editor.markHistoryStoppingPoint('convert')
    const id = createShapeId()
    const w = 240
    const h = 96
    editor.createShape<EquationShape>({
      id,
      type: 'equation',
      x: bounds.midX - w / 2,
      y: bounds.midY - h / 2,
      props: { w, h, latex: result.latex, plain: result.plainExpression, kind: result.type, loading: false },
    })
    editor.deleteShapes(ids)
    editor.select(id)
  } catch (err) {
    ctx.notify(friendlyError(err))
  } finally {
    ctx.setConverting(null)
  }
}

/* ------------------------------------------------------------------ */
/* 2. Plot it                                                          */
/* ------------------------------------------------------------------ */

export function plotEquation(ctx: Ctx, eqId: TLShapeId) {
  const { editor } = ctx
  const eq = editor.getShape(eqId) as EquationShape | undefined
  const eqBounds = editor.getShapePageBounds(eqId)
  if (!eq || !eqBounds) return

  const spec = toPlotSpec(eq.props.plain, eq.props.kind)
  if (!spec) {
    ctx.notify({
      title: "Nothing to plot here",
      description: 'Plotting works for functions of x, equations in x, and curves in x and y. A plain number has no graph.',
      severity: 'info',
    })
    return
  }

  const size = { w: 460, h: 360 }
  const pos = findFreeSpot(editor, eqBounds, size, [eqId])
  const dom = suggestDomains(spec.fn, spec.fnType, size.w, size.h - 74)
  const home = [dom.x[0], dom.x[1], dom.y[0], dom.y[1]].map((n) => Math.round(n * 100) / 100)

  editor.markHistoryStoppingPoint('plot')
  const id = createShapeId()
  editor.createShape({
    id,
    type: 'graph',
    x: pos.x,
    y: pos.y,
    props: { ...size, fn: spec.fn, fnType: spec.fnType, label: eq.props.latex, note: spec.note, view: [], home },
  })
  editor.select(id)
  ensureVisible(editor, [eqBounds, new Box(pos.x, pos.y, size.w, size.h)])
}

/* ------------------------------------------------------------------ */
/* 3. Explain                                                          */
/* ------------------------------------------------------------------ */

export async function explainEquation(ctx: Ctx, eqId: TLShapeId) {
  const { editor } = ctx
  const eq = editor.getShape(eqId) as EquationShape | undefined
  const eqBounds = editor.getShapePageBounds(eqId)
  if (!eq || !eqBounds) return

  const size = { w: 460, h: 220 }
  const pos = findFreeSpot(editor, eqBounds, size, [eqId])

  editor.markHistoryStoppingPoint('explain')
  const id = createShapeId()
  editor.createShape({
    id,
    type: 'steps',
    x: pos.x,
    y: pos.y,
    props: { ...size, steps: [], current: 0, loading: true, verification: 'unchecked', note: '' },
  })
  ctx.setExplaining(eqId, true)
  ensureVisible(editor, [eqBounds, new Box(pos.x, pos.y, size.w, size.h)])

  try {
    const problem = { latex: eq.props.latex, plainExpression: eq.props.plain, type: eq.props.kind }
    const { result } = await explainProblem(problem)
    const verdict = verifyExplain(problem, result)
    if (!editor.getShape(id)) return // the teacher deleted the placeholder while we waited
    editor.updateShape({
      id,
      type: 'steps',
      props: { steps: result.steps, current: 0, loading: false, verification: verdict.verification, note: verdict.note },
    })
    editor.select(id)
  } catch (err) {
    if (editor.getShape(id)) editor.deleteShape(id)
    ctx.notify(friendlyError(err))
  } finally {
    ctx.setExplaining(eqId, false)
  }
}
