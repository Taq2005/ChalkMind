import { useEffect, useRef } from 'react'
import fpModule from 'function-plot'
import {
  BaseBoxShapeUtil,
  HTMLContainer,
  T,
  stopEventPropagation,
  useEditor,
  useIsEditing,
  useValue,
  type RecordProps,
  type TLShape,
} from 'tldraw'
import { RotateCcw } from 'lucide-react'
import { Latex, rectPath } from './shared'

// function-plot is a CommonJS package; depending on the bundler its default import arrives
// either as the function itself or wrapped as { default: fn }. Handle both.
const functionPlot: typeof fpModule = (fpModule as unknown as { default?: typeof fpModule }).default ?? fpModule

export interface GraphProps {
  w: number
  h: number
  fn: string
  fnType: 'linear' | 'implicit'
  /** LaTeX shown in the header chip. */
  label: string
  note: string
  /** Saved viewport: [x0, x1, y0, y1]. Empty means "use the default". */
  view: number[]
  /** Default viewport used by "reset view": [x0, x1, y0, y1]. */
  home: number[]
}

declare module 'tldraw' {
  interface TLGlobalShapePropsMap {
    graph: GraphProps
  }
}

export type GraphShape = TLShape<'graph'>

const HEADER_H = 40
const FOOTER_H = 34

function GraphView({ shape }: { shape: GraphShape }) {
  const editor = useEditor()
  const { w, h, fn, fnType, label, note, view, home } = shape.props
  const isEditing = useIsEditing(shape.id)
  const dark = useValue('dark', () => editor.getColorMode() === 'dark', [editor])
  const hostRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<number[]>(view)
  const chartRef = useRef<ReturnType<typeof functionPlot> | null>(null)

  const plotW = Math.max(120, Math.round(w))
  const plotH = Math.max(100, Math.round(h - HEADER_H - FOOTER_H))

  // Keep the live viewport (what the teacher zoomed to) separate from React state.
  useEffect(() => {
    viewRef.current = view
  }, [view])

  // (Re)build the plot when its inputs change.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    host.innerHTML = ''
    const v = viewRef.current.length === 4 ? viewRef.current : home
    const colour = dark ? '#f2dc8a' : '#2a7a58'
    try {
      const chart = functionPlot({
        target: host,
        width: plotW,
        height: plotH,
        grid: true,
        xAxis: { domain: [v[0], v[1]] },
        yAxis: { domain: [v[2], v[3]] },
        data: [{ fn, fnType, color: colour, graphType: fnType === 'implicit' ? 'interval' : 'polyline' }],
        tip: { xLine: true, yLine: true },
      })
      chartRef.current = chart
      chart.on('all:zoom', () => {
        const { xScale, yScale } = chart.meta
        viewRef.current = [...xScale.domain(), ...yScale.domain()]
      })
    } catch (err) {
      console.warn('ChalkMind: could not plot', fn, err)
      host.textContent = 'Could not plot this expression.'
    }
    return () => {
      chartRef.current = null
    }
    // `view` is intentionally excluded: zooming must not rebuild the chart.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fn, fnType, plotW, plotH, dark, home])

  // Save the viewport back to the shape when the teacher stops editing.
  const wasEditing = useRef(false)
  useEffect(() => {
    if (wasEditing.current && !isEditing && viewRef.current.length === 4) {
      editor.run(() => editor.updateShape({ id: shape.id, type: 'graph', props: { view: viewRef.current } }), { history: 'ignore' })
    }
    wasEditing.current = isEditing
  }, [editor, isEditing, shape.id])

  // While editing, the plot must own wheel events so scrolling zooms the graph, not the canvas.
  useEffect(() => {
    const el = wrapRef.current
    if (!el || !isEditing) return
    const stop = (e: WheelEvent) => e.stopPropagation()
    el.addEventListener('wheel', stop, { passive: false })
    return () => el.removeEventListener('wheel', stop)
  }, [isEditing])

  const reset = () => {
    editor.run(() => editor.updateShape({ id: shape.id, type: 'graph', props: { view: [] } }), { history: 'ignore' })
    viewRef.current = []
    const chart = chartRef.current
    if (chart) {
      chart.meta.xScale.domain([home[0], home[1]])
      chart.meta.yScale.domain([home[2], home[3]])
      chart.emit('all:zoom')
      chart.draw()
    }
  }

  return (
    <HTMLContainer>
      <div className="cm-card cm-graph" style={{ width: w, height: h }} data-editing={isEditing}>
        <div className="cm-graph-head" style={{ height: HEADER_H }}>
          <span className="cm-chip cm-chip-inline">Graph</span>
          <span className="cm-graph-label">
            <Latex tex={label} />
          </span>
          {isEditing ? (
            <button
              type="button"
              className="cm-btn cm-btn-ghost cm-graph-reset"
              style={{ pointerEvents: 'all' }}
              onPointerDown={stopEventPropagation}
              onClick={reset}
              title="Reset view"
            >
              <RotateCcw size={13} /> Reset
            </button>
          ) : null}
        </div>

        <div
          ref={wrapRef}
          className="cm-graph-plot"
          style={{ height: plotH, pointerEvents: isEditing ? 'all' : 'none', cursor: isEditing ? 'grab' : 'default' }}
          onPointerDown={isEditing ? stopEventPropagation : undefined}
          onTouchStart={isEditing ? stopEventPropagation : undefined}
        >
          <div ref={hostRef} />
        </div>

        <div className="cm-graph-foot" style={{ height: FOOTER_H }}>
          {isEditing ? 'Scroll to zoom · drag to pan · Esc to finish' : `Double-click to zoom and pan. ${note}`}
        </div>
      </div>
    </HTMLContainer>
  )
}

export class GraphShapeUtil extends BaseBoxShapeUtil<GraphShape> {
  static override type = 'graph' as const
  static override props: RecordProps<GraphShape> = {
    w: T.number,
    h: T.number,
    fn: T.string,
    fnType: T.literalEnum('linear', 'implicit'),
    label: T.string,
    note: T.string,
    view: T.arrayOf(T.number),
    home: T.arrayOf(T.number),
  }

  override getDefaultProps(): GraphProps {
    return { w: 460, h: 360, fn: 'x', fnType: 'linear', label: 'y = x', note: '', view: [], home: [-10, 10, -8, 8] }
  }

  override canEdit() {
    return true
  }

  override canResize() {
    return true
  }

  override isAspectRatioLocked() {
    return false
  }

  override component(shape: GraphShape) {
    return <GraphView shape={shape} />
  }

  override getIndicatorPath(shape: GraphShape) {
    return rectPath(shape.props.w, shape.props.h)
  }
}
