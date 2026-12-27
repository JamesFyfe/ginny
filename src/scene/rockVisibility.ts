import { Frustum, Matrix4, Quaternion, Sphere, Vector3, type Camera, type DirectionalLight } from 'three'
import { rockLodSettings } from '../config/rocks.ts'
import type { RockBall } from './rockInstances.ts'

// Leave room for the camera to turn between instance buffer uploads.
const turn = Math.PI / 36
const turnMargin = Math.sin(turn)

export class RockVisibility {
  private readonly view = new Frustum()
  private readonly projection = new Matrix4()
  private readonly viewProjection = new Matrix4()
  private readonly lightPosition = new Vector3()
  private readonly rotation = new Quaternion()
  private readonly eye = new Vector3(NaN, 0, 0)
  private readonly sphere = new Sphere()
  private shadow: Frustum | null = null

  update(camera: Camera, sun: DirectionalLight | null, force: boolean) {
    if (
      !force &&
      this.eye.distanceTo(camera.position) < rockLodSettings.refresh &&
      this.rotation.angleTo(camera.quaternion) < turn &&
      this.projection.equals(camera.projectionMatrix) &&
      (!sun || this.lightPosition.distanceTo(sun.position) < rockLodSettings.refresh)
    ) return false

    this.eye.copy(camera.position)
    this.rotation.copy(camera.quaternion)
    camera.updateWorldMatrix(true, false)
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.view.setFromProjectionMatrix(this.viewProjection, camera.coordinateSystem)
    this.projection.copy(camera.projectionMatrix)
    // Offscreen rocks can still cast shadows into the view.
    if (sun) {
      this.lightPosition.copy(sun.position)
      sun.shadow.updateMatrices(sun)
    }
    this.shadow = sun?.shadow.getFrustum() ?? null
    return true
  }

  /** Whether `includes` could be true of anything inside this ball. */
  mayInclude({ x, y, z, radius }: RockBall) {
    // Its far side may be further from the camera than its middle, where the margin for turning is wider.
    return this.includes(x, y, z, radius * (1 + turnMargin))
  }

  includes(x: number, y: number, z: number, radius: number) {
    this.sphere.center.set(x, y, z)
    this.sphere.radius = radius + rockLodSettings.refresh + this.sphere.center.distanceTo(this.eye) * turnMargin
    return this.view.intersectsSphere(this.sphere) || !!this.shadow?.intersectsSphere(this.sphere)
  }
}
