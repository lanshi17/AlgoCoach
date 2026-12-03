import { useEffect, useState } from 'react'
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react'

type Props = {
  index: number
  total: number
  playing: boolean
  onIndexChange: (index: number) => void
  onPlayingChange: (playing: boolean) => void
  label?: string
  className?: string
}

const TICK_MS = 900

/**
 * One player for every teaching animation. It only knows step count, current
 * position and step commands; the picture is derived by the caller from the
 * same snapshot. Starts paused, never announces every autoplay frame, and
 * keeps all discrete steps under reduced motion while hiding autoplay.
 */
export default function StepControls({
  index, total, playing, onIndexChange, onPlayingChange, label = '步骤播放器', className = '',
}: Props) {
  const reducedMotion = useReducedMotion()
  const last = Math.max(0, total - 1)
  const safeIndex = Math.min(last, Math.max(0, index))
  const stepTo = (next: number) => onIndexChange(Math.min(last, Math.max(0, next)))

  useEffect(() => {
    if (reducedMotion && playing) onPlayingChange(false)
  }, [reducedMotion, playing, onPlayingChange])

  useEffect(() => {
    if (!playing || reducedMotion) return
    if (safeIndex >= last) {
      onPlayingChange(false)
      return
    }
    const timer = window.setTimeout(() => onIndexChange(safeIndex + 1), TICK_MS)
    return () => window.clearTimeout(timer)
  }, [playing, reducedMotion, safeIndex, last, onIndexChange, onPlayingChange])

  useEffect(() => {
    const pauseWhenHidden = () => { if (document.hidden && playing) onPlayingChange(false) }
    document.addEventListener('visibilitychange', pauseWhenHidden)
    return () => document.removeEventListener('visibilitychange', pauseWhenHidden)
  }, [playing, onPlayingChange])

  const buttonClass = 'inline-flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full border border-teach-outline bg-teach-surface px-3 text-meta text-teach-ink-2 transition-colors hover:border-teach-ink-3 hover:text-teach-ink disabled:cursor-not-allowed disabled:opacity-40 md:h-8'

  return (
    <div
      role="group"
      aria-label={label}
      className={`rounded-teach-card border border-teach-hairline bg-teach-surface px-3 py-2.5 ${className}`}
      onKeyDown={event => {
        const target = event.target as HTMLElement | null
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
        if (event.altKey || event.ctrlKey || event.metaKey) return
        if (event.key === 'ArrowRight') {
          event.preventDefault()
          onPlayingChange(false)
          stepTo(safeIndex + 1)
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault()
          onPlayingChange(false)
          stepTo(safeIndex - 1)
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-auto text-meta tabular-nums text-teach-ink-2" aria-live={playing ? 'off' : 'polite'}>
          第 {safeIndex + 1} / {Math.max(1, total)} 步
        </span>
        <button type="button" className={buttonClass} disabled={safeIndex <= 0} onClick={() => { onPlayingChange(false); stepTo(safeIndex - 1) }}>
          <SkipBack size={13} />上一步
        </button>
        <button type="button" className={buttonClass} disabled={safeIndex >= last} onClick={() => { onPlayingChange(false); stepTo(safeIndex + 1) }}>
          下一步<SkipForward size={13} />
        </button>
        {!reducedMotion && (
          <button
            type="button"
            className={buttonClass}
            aria-pressed={playing}
            onClick={() => {
              if (!playing && safeIndex >= last) stepTo(0)
              onPlayingChange(!playing)
            }}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? '暂停' : '播放'}
          </button>
        )}
        <button type="button" className={buttonClass} onClick={() => { onPlayingChange(false); stepTo(0) }}>
          <RotateCcw size={13} />重新开始
        </button>
      </div>
      {reducedMotion && <p className="mt-1.5 text-[11px] text-text-muted">已按系统「减少动态效果」设置关闭自动播放，仍可逐帧步进。</p>}
      <p className="mt-1.5 text-[11px] text-text-muted">也可以聚焦本节后用左右方向键步进；不会拦截输入框的快捷键。</p>
    </div>
  )
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    update()
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])
  return reduced
}
