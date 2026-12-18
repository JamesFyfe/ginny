import { BoxGeometry, CylinderGeometry, Matrix4, Mesh, MeshStandardMaterial, Object3D, PropertyBinding, Vector3 } from 'three'
import { roverPadTuning as pad } from '../config/rover.ts'

/**
 * Ginny's landing pad on Percy's rear deck (roverPadTuning): a flat plate on four
 * short posts. The RTG sat where the plate goes, so it is moved back and down first.
 * Static for now. Built once into Percy's model root, which is the rover's frame.
 */
export function fitDeckPad(root: Object3D) {
  root.updateMatrixWorld(true)
  moveRtg(root)
  const plateMaterial = new MeshStandardMaterial({ color: pad.plateColour, metalness: 0.55, roughness: 0.5 })
  const postMaterial = new MeshStandardMaterial({ color: pad.postColour, metalness: 0.5, roughness: 0.55 })
  const plate = new Mesh(new BoxGeometry(pad.halfX * 2, pad.thickness, pad.halfZ * 2), plateMaterial)
  plate.name = 'deck_pad'
  plate.position.set(pad.x, pad.y - pad.thickness / 2, pad.z)
  root.add(plate)
  // Posts at the corners, from the deck up to the plate's underside.
  const postHeight = pad.y - pad.thickness - pad.baseY
  const postGeometry = new CylinderGeometry(pad.postRadius, pad.postRadius, postHeight, 8)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new Mesh(postGeometry, postMaterial)
      post.position.set(pad.x + sx * (pad.halfX - 0.06), pad.baseY + postHeight / 2, pad.z + sz * (pad.halfZ - 0.06))
      root.add(post)
    }
  }
}

/** The RTG node, moved by rtgOffset in the rover's frame. Its parent turns the model round, so convert. */
function moveRtg(root: Object3D) {
  const rtg = root.getObjectByName('rtg') ?? root.getObjectByName(PropertyBinding.sanitizeNodeName('rtg'))
  if (!rtg?.parent || rtg.userData.padMoved) return
  const toParent = new Matrix4().copy(root.matrixWorld).invert().multiply(rtg.parent.matrixWorld).invert()
  const at = new Vector3().setFromMatrixPosition(new Matrix4().copy(root.matrixWorld).invert().multiply(rtg.matrixWorld))
  at.y += pad.rtgOffset.y
  at.z += pad.rtgOffset.z
  rtg.position.copy(at.applyMatrix4(toParent))
  rtg.userData.padMoved = true
  rtg.updateMatrixWorld(true)
}
