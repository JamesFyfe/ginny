/** Small line icons for the HUD, drawn in currentColor at 14 px. */

import type { ReactNode } from 'react'

type IconProps = { className?: string; title?: string }

function Icon({ className, title, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className ? `hud-icon ${className}` : 'hud-icon'}
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  )
}

export function SunIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="8" r="2.8" />
      <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
    </Icon>
  )
}

/** The sun low on the horizon. */
export function SunLowIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 11a3.5 3.5 0 0 1 7 0" />
      <path d="M1.5 11h13M8 4.5v1.5M3.2 6.6l1 1M12.8 6.6l-1 1" />
    </Icon>
  )
}

export function TrashIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.6 9h6.8l.6-9M6.7 7v4M9.3 7v4" />
    </Icon>
  )
}

export function DownloadIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 2v8M4.8 7L8 10.2 11.2 7M2.5 13.5h11" />
    </Icon>
  )
}

export function MoonIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12.5 10.2A5 5 0 0 1 5.8 3.5a5 5 0 1 0 6.7 6.7z" />
    </Icon>
  )
}

/** Percy's charge plug. */
export function PlugIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 1.8v3M10.5 1.8v3" />
      <path d="M3.8 4.8h8.4v2.4a4.2 4.2 0 0 1-8.4 0z" />
      <path d="M8 11.4v2.8" />
    </Icon>
  )
}

export function FlameIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 14.5c-2.6 0-4.3-1.8-4.3-4.2 0-2.8 2.6-4.1 3-7.8 2.4 1.4 2.4 3.6 2.2 4.8.9-.6 1.4-1.5 1.5-2.4 1.4 1.2 1.9 3 1.9 4.6 0 3-1.9 5-4.3 5z" />
    </Icon>
  )
}

/** The solar panel on its mast. */
export function PanelIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 3.5h11l-1.2 7h-8.6z" />
      <path d="M8 3.5v7M3.1 7h9.8M8 10.5v3M5.5 13.5h5" />
    </Icon>
  )
}

export function ClockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.8V8l2.2 1.4" />
    </Icon>
  )
}

export function BoltIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9.2 1.5 3.8 9h3.8l-.9 5.5L12.2 7H8.4z" fill="currentColor" stroke="none" />
    </Icon>
  )
}
