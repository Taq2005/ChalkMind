import { useEditor, useValue, type TLShapeId } from 'tldraw'
import { LineChart, ListOrdered, Sigma } from 'lucide-react'

interface Props {
  hidden: boolean
  converting: boolean
  explaining: Set<TLShapeId>
  onConvert: () => void
  onPlot: (id: TLShapeId) => void
  onExplain: (id: TLShapeId) => void
}

/** A small floating bar anchored to the selection: Convert for ink, Plot it / Explain for equations. */
export function ContextBar({ hidden, converting, explaining, onConvert, onPlot, onExplain }: Props) {
  const editor = useEditor()

  const anchor = useValue(
    'ctxbar',
    () => {
      if (editor.getCurrentToolId() !== 'select' || !editor.isIn('select.idle')) return null
      const shapes = editor.getSelectedShapes()
      if (shapes.length === 0) return null

      let mode: 'ink' | 'equation' | null = null
      let id: TLShapeId | null = null
      if (shapes.length === 1 && shapes[0].type === 'equation') {
        if ((shapes[0] as { props: { loading: boolean } }).props.loading) return null
        mode = 'equation'
        id = shapes[0].id
      } else if (shapes.some((s) => s.type === 'draw')) {
        mode = 'ink'
      }
      if (!mode) return null

      const b = editor.getSelectionPageBounds()
      if (!b) return null
      const top = editor.pageToViewport({ x: b.midX, y: b.minY })
      const bottom = editor.pageToViewport({ x: b.midX, y: b.maxY })
      const vw = editor.getViewportScreenBounds().w
      const x = Math.min(Math.max(top.x, 150), vw - 150)
      const placeAbove = top.y > 86
      return { mode, id, x, y: placeAbove ? top.y - 58 : bottom.y + 14 }
    },
    [editor],
  )

  if (hidden || !anchor) return null

  return (
    <div className="cm-ui cm-panel cm-ctx" style={{ left: anchor.x, top: anchor.y }} role="toolbar" aria-label="Actions for selection">
      {anchor.mode === 'ink' ? (
        <button type="button" className="cm-btn cm-btn-primary" disabled={converting} onClick={onConvert}>
          <Sigma size={16} strokeWidth={2.4} /> {converting ? 'Reading…' : 'Convert to maths'}
        </button>
      ) : (
        <>
          <button type="button" className="cm-btn" onClick={() => anchor.id && onPlot(anchor.id)}>
            <LineChart size={16} strokeWidth={2.2} /> Plot it
          </button>
          <button
            type="button"
            className="cm-btn cm-btn-primary"
            disabled={!!anchor.id && explaining.has(anchor.id)}
            onClick={() => anchor.id && onExplain(anchor.id)}
          >
            <ListOrdered size={16} strokeWidth={2.4} /> {anchor.id && explaining.has(anchor.id) ? 'Explaining…' : 'Explain'}
          </button>
        </>
      )}
    </div>
  )
}
