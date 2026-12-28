import { useKeyName } from './pad.ts'

/** A key cap, showing the matching button instead while a gamepad is in use. `k` is the key's name. */
export function Key({ k, className }: { k: string; className?: string }) {
  const name = useKeyName()
  return <kbd className={className}>{name(k)}</kbd>
}
