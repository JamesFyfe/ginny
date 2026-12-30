import { keyParts } from '../game/controlText.ts'
import { useKeyName } from './pad.ts'

/** A key cap, showing the matching button instead while a gamepad is in use. `k` is the key's name. */
export function Key({ k, className }: { k: string; className?: string }) {
  const name = useKeyName()
  return <kbd className={className}>{name(k)}</kbd>
}

/** A line of text with the keys it names drawn as key caps: "4.2 m · P", "Hold Space". */
export function KeyText({ text }: { text: string }) {
  return keyParts(text).map((part, index) => (index % 2 === 1 ? <Key key={index} k={part} /> : part))
}
