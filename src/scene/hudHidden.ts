import { create } from 'zustand'
import { useCampaign } from '../state/campaign.ts'

/** U: the readouts are off the screen, for the view. Windows and warnings still show. Not kept: a reload brings them back. */
export const useHudHidden = create<{ on: boolean }>(() => ({ on: false }))

/** Listens for U. Returns a cleanup. */
export function installHudToggle(): () => void {
  if (typeof window === 'undefined') return () => {}
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.code !== 'KeyU' || event.repeat || event.metaKey || event.ctrlKey) return
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
    const on = !useHudHidden.getState().on
    useHudHidden.setState({ on })
    if (on) useCampaign.getState().notify('Press U to bring the display back.')
  }
  window.addEventListener('keydown', onKeyDown)
  return () => window.removeEventListener('keydown', onKeyDown)
}
