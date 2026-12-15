import { useCallback, useMemo, useRef, useState } from 'react'
import { Tldraw, getSnapshot, loadSnapshot, useEditor, useToasts, type Box, type Editor, type TLShapeId } from 'tldraw'
import { getAssetUrls } from '@tldraw/assets/selfHosted'
import { customShapeUtils } from './shapes'
import { convertSelection, explainEquation, plotEquation, selectInsidePolygon, type Ctx, type Notice } from './actions'
import { loadDemo } from './demo'
import { Toolbar } from './components/Toolbar'
import { ContextBar } from './components/ContextBar'
import { LassoLayer } from './components/LassoLayer'
import { SAVED_EVENT, THEME_KEY, TopBar } from './components/TopBar'
import { EmptyHint, InkBusy, ZoomPill } from './components/Overlays'

const BOARD_KEY = 'chalkmind:board:v1'
const MAX_SAVE_BYTES = 4_500_000
// Fonts, icons and translations are copied to /public/tldraw-assets (see scripts/), so the board
// never depends on cdn.tldraw.com and no bundler asset imports are needed.
const assetUrls = getAssetUrls({ baseUrl: '/tldraw-assets' })
const LICENSE = (import.meta.env.VITE_TLDRAW_LICENSE_KEY as string | undefined) || undefined

// Hide tldraw's own chrome; ChalkMind draws its own floating toolbar and menus.
const components = {
  Toolbar: null,
  MenuPanel: null,
  MainMenu: null,
  PageMenu: null,
  NavigationPanel: null,
  ZoomMenu: null,
  Minimap: null,
  HelpMenu: null,
  QuickActions: null,
  ActionsMenu: null,
  TopPanel: null,
  SharePanel: null,
  DebugPanel: null,
  DebugMenu: null,
}

/** Restore the board and theme, then autosave to localStorage on every change. */
function handleMount(editor: Editor) {
  let theme: 'dark' | 'light' = 'dark'
  try {
    if (localStorage.getItem(THEME_KEY) === 'light') theme = 'light'
  } catch {
    /* ignore */
  }
  editor.user.updateUserPreferences({ colorScheme: theme })

  try {
    const raw = localStorage.getItem(BOARD_KEY)
    if (raw) {
      loadSnapshot(editor.store, { document: JSON.parse(raw) })
      if (editor.getCurrentPageShapeIds().size > 0) editor.zoomToFit({ animation: { duration: 0 } })
    }
  } catch {
    // A corrupt or incompatible save must never block the app from opening.
    try {
      localStorage.removeItem(BOARD_KEY)
    } catch {
      /* ignore */
    }
  }

  let timer: number | undefined
  const save = () => {
    try {
      const json = JSON.stringify(getSnapshot(editor.store).document)
      if (json.length > MAX_SAVE_BYTES) return
      localStorage.setItem(BOARD_KEY, json)
      window.dispatchEvent(new Event(SAVED_EVENT))
    } catch {
      /* storage full or unavailable: skip this save */
    }
  }
  const schedule = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(save, 500)
  }
  const stop = editor.store.listen(schedule, { scope: 'document', source: 'user' })
  const flush = () => {
    window.clearTimeout(timer)
    save()
  }
  window.addEventListener('pagehide', flush)

  return () => {
    stop()
    window.clearTimeout(timer)
    window.removeEventListener('pagehide', flush)
  }
}

function ChalkLayer() {
  const editor = useEditor()
  const toasts = useToasts()
  const toastRef = useRef(toasts.addToast)
  toastRef.current = toasts.addToast

  const [lasso, setLasso] = useState(false)
  const [converting, setConverting] = useState<Box | null>(null)
  const [explaining, setExplaining] = useState<Set<TLShapeId>>(() => new Set())
  const [demoBusy, setDemoBusy] = useState(false)

  const notify = useCallback((n: Notice) => {
    toastRef.current({ title: n.title, description: n.description, severity: n.severity })
  }, [])

  const ctx = useMemo<Ctx>(
    () => ({
      editor,
      notify,
      setConverting,
      setExplaining: (id, on) =>
        setExplaining((prev) => {
          const next = new Set(prev)
          if (on) next.add(id)
          else next.delete(id)
          return next
        }),
    }),
    [editor, notify],
  )

  const toggleLasso = () => {
    if (lasso) return setLasso(false)
    editor.selectNone()
    editor.setCurrentTool('select')
    setLasso(true)
  }

  const finishLasso = useCallback(
    (poly: { x: number; y: number }[] | null) => {
      setLasso(false)
      if (!poly) return
      const ids = selectInsidePolygon(editor, poly)
      if (ids.length === 0) {
        notify({ title: 'Nothing inside that loop', description: 'Draw the loop all the way around your handwriting.', severity: 'info' })
        return
      }
      editor.setCurrentTool('select')
      editor.select(...ids)
    },
    [editor, notify],
  )

  const demo = async () => {
    setDemoBusy(true)
    try {
      await loadDemo(editor)
    } catch {
      notify({ title: "Couldn't load the demo board", description: 'Please try again.', severity: 'error' })
    } finally {
      setDemoBusy(false)
    }
  }

  return (
    <>
      <TopBar onDemo={demo} demoBusy={demoBusy} />
      <EmptyHint hidden={lasso} onDemo={demo} demoBusy={demoBusy} />
      <ContextBar
        hidden={lasso}
        converting={!!converting}
        explaining={explaining}
        onConvert={() => void convertSelection(ctx)}
        onPlot={(id) => plotEquation(ctx, id)}
        onExplain={(id) => void explainEquation(ctx, id)}
      />
      <InkBusy bounds={converting} />
      {lasso ? <LassoLayer onFinish={finishLasso} /> : null}
      <Toolbar lassoActive={lasso} onLasso={toggleLasso} />
      <ZoomPill />
    </>
  )
}

export default function App() {
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Tldraw licenseKey={LICENSE} assetUrls={assetUrls} shapeUtils={customShapeUtils} components={components} onMount={handleMount}>
        <ChalkLayer />
      </Tldraw>
    </div>
  )
}
