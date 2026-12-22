import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null)
  const show = (body: ReactNode) => ({
    onPointerMove: (e: React.PointerEvent) => setTip({ x: e.clientX, y: e.clientY, body }),
    onPointerLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ x: r.x + r.width / 2, y: r.y, body }) },
    onBlur: () => setTip(null),
    tabIndex: 0,
  })
  const flip = tip && tip.x > innerWidth - 280
  const node = tip && createPortal(<div className="tip" role="status" style={{ left: tip.x + (flip ? -12 : 12), top: Math.min(tip.y + 12, innerHeight - 150), transform: flip ? 'translateX(-100%)' : undefined }}>{tip.body}</div>, document.body)
  return { show, node }
}
export function useWidth(initial = 800) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(initial)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width)))
    o.observe(ref.current!)
    return () => o.disconnect()
  }, [])
  return [ref, w] as const
}
export const TipRows = ({ title, rows }: { title: string; rows: { color?: string; label: string; value: string }[] }) => <>
  <b>{title}</b>{rows.map((r, i) => <div key={i}>{r.color && <i style={{ background: r.color }} />}<span>{r.label}</span><strong>{r.value}</strong></div>)}</>
