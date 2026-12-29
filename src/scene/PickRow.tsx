import { useEffect, useRef, type ReactNode } from 'react'

/** One row of a list where the picked row's details show beside it (the workshop, Resources). It scrolls into view when picked. */
export function PickRow({ picked, className = '', onPick, children }: { picked: boolean; className?: string; onPick: () => void; children: ReactNode }) {
  const row = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (picked) row.current?.scrollIntoView({ block: 'nearest' })
  }, [picked])
  return (
    <li>
      <button ref={row} type="button" className={`pick ${className}`} aria-current={picked} onClick={onPick} onFocus={onPick}>
        {children}
      </button>
    </li>
  )
}
