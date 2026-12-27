import { renderGroup, uniform } from 'three/tsl'

/**
 * A uniform with one value for the whole scene. A plain `uniform` belongs to each object that
 * reads it: the renderer checks it, and sends it again when it changes, once for every mesh in
 * every pass. These are sent once a pass. Only write them between renders, as in useFrame.
 */
export const sharedUniform = ((...args: Parameters<typeof uniform>) => uniform(...args).setGroup(renderGroup)) as typeof uniform
