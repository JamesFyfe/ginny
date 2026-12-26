import { Mesh, type Material, type Object3D } from 'three'
import { sampleRackTuning as at } from '../config/rover.ts'
import { smooth } from '../game/motion.ts'
import { useCampaign } from '../state/campaign.ts'
import { materialsByName } from './materialsByName.ts'
import { installing } from './roverRig.ts'
import { upgradeLook } from './upgradeParts.ts'

/** The Sample rack upgrade: eight more tubes on Percy's deck. */
const rackId = 'rack-1'

/** Adds the rack to Percy's model root, hidden until it is fitted. */
export function fitSampleRack(root: Object3D, parts: Object3D): Object3D {
  const percyMaterials = materialsByName(root)
  const rack = parts.clone(true)
  rack.name = 'sample_rack'
  rack.traverse((child) => {
    if (child instanceof Mesh) child.material = percyMaterials.get((child.material as Material).name) ?? child.material
  })
  rack.position.set(at.x, at.y, at.z)
  rack.visible = false
  root.add(rack)
  return rack
}

/** Each frame: there once fitted, growing in while it is being fitted. */
export function animateSampleRack(rack: Object3D) {
  const job = installing()
  const { growFrom, growTo } = upgradeLook
  const owned = useCampaign.getState().live.owned.includes(rackId)
  const share = owned ? 1 : job?.id === rackId ? smooth((job.progress - growFrom) / (growTo - growFrom)) : 0
  rack.visible = share > 0.01
  rack.scale.setScalar(Math.max(share, 0.01))
}
