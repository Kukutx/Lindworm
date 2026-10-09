import { CircleAlert, RotateCw } from 'lucide-react'
import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react'
import { t } from '../../i18n'
import { useLang, useStore } from '../../store/useStore'

/** Can this browser draw the scene at all? Asked once, on a throwaway canvas. */
function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    if (!gl) return false
    // Hand the context straight back: browsers allow only a few at a time.
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

function Notice({ title, detail, onRetry }: { title: string; detail: string; onRetry?: () => void }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-app p-6">
      <div className="card flex max-w-[420px] flex-col items-center gap-[10px] px-[26px] py-[24px] text-center" role="alert">
        <CircleAlert size={26} strokeWidth={1.9} className="text-warn" />
        <div className="text-[15px] font-bold text-ink">{title}</div>
        <div className="text-[12.5px] leading-[1.55] text-ink-2">{detail}</div>
        {onRetry && (
          <button className="mt-[6px] flex h-[32px] items-center gap-[7px] rounded-[9px] bg-brand px-[14px] text-[12px] font-semibold text-white hover:bg-brand-600" onClick={onRetry}>
            <RotateCw size={13} strokeWidth={2.4} />
            {t('Try again')}
          </button>
        )}
      </div>
    </div>
  )
}

interface BoundaryProps {
  onRetry: () => void
  children: ReactNode
}

/** Catches a scene that fails while rendering, so the rest of the interface stays up. */
class Boundary extends Component<BoundaryProps, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[waretrack] the 3D scene failed', error, info.componentStack)
    useStore.setState({ graphics: 'failed' })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <Notice
        title={t('The 3D view stopped')}
        detail={t('Something went wrong while drawing the scene. The data is unaffected; reloading the view usually clears it.')}
        onRetry={() => {
          this.setState({ error: null })
          this.props.onRetry()
        }}
      />
    )
  }
}

/**
 * Stands between the page and the 3D scene. A browser without WebGL gets an
 * explanation instead of a blank rectangle; a scene that throws is replaced
 * by a notice with a way to start it again; and while the graphics context is
 * lost (a driver reset, a laptop switching GPUs) the scene is covered until
 * the browser gives it back.
 */
export function SceneGuard({ children }: { children: ReactNode }) {
  useLang()
  const [available] = useState(webglAvailable)
  const [attempt, setAttempt] = useState(0)
  const graphics = useStore((s) => s.graphics)
  // A host asking for the state should hear it too.
  useEffect(() => {
    if (!available) useStore.setState({ graphics: 'failed' })
  }, [available])

  if (!available) {
    return <Notice title={t('This browser cannot show the 3D view')} detail={t('WebGL is switched off or not supported here. Turn on hardware acceleration in the browser settings, or open the page in a current browser.')} />
  }
  return (
    <>
      <Boundary
        key={attempt}
        onRetry={() => {
          useStore.setState({ graphics: 'ok' })
          setAttempt((n) => n + 1)
        }}
      >
        {children}
      </Boundary>
      {graphics === 'lost' && (
        <div className="absolute inset-0 grid place-items-center bg-app/80 backdrop-blur-sm" role="status">
          <div className="card flex items-center gap-[10px] px-[16px] py-[11px] text-[12.5px] font-medium text-ink">
            <span className="spinner text-brand" aria-hidden />
            {t('Restoring the 3D view…')}
          </div>
        </div>
      )}
    </>
  )
}
