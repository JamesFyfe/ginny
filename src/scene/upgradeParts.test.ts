import { readFileSync } from 'node:fs'
import { Box3, Group, Mesh, MeshStandardMaterial, BoxGeometry, Object3D } from 'three'
import { describe, expect, it } from 'vitest'
import { modelFiles } from '../config/models.ts'
import { laserTuning } from '../config/laser.ts'
import { roverChargeArmTuning } from '../config/rover.ts'
import { winchTuning } from '../config/winch.ts'
import upgrades from '../content/upgrades.json'
import { meshesFromGlb } from '../game/glbMesh.ts'
import { fitUpgrades, fixedParts } from './upgradeParts.ts'

const ids = upgrades.map((upgrade) => upgrade.id)
/** Upgrades with nothing to bolt on: paint, a coat, a program. */
const unseen = ['rotors-1', 'rotors-carbon', 'coating-1', 'scanner-2']

const nodeNames = (file: string) => {
  const bytes = readFileSync(new URL(`../../public/${file}`, import.meta.url))
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true)
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))) as { nodes: { name: string }[] }
  return gltf.nodes.map((node) => node.name)
}
const partNames = nodeNames(modelFiles.ginnyParts)
const clouds = meshesFromGlb(readFileSync(new URL(`../../public/${modelFiles.ginnyParts}`, import.meta.url)), partNames)

/** Stand-ins: the parts by name, and a craft with the nodes they hang on. */
function library() {
  const root = new Group()
  for (const name of partNames) {
    const part = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
    part.name = name
    root.add(part)
  }
  return root
}
function craft() {
  const root = new Group()
  for (const name of ['attach_battery', 'attach_sampler', 'attach_solar', 'solar_panel', 'rotor_upper', 'rotor_lower', 'leg_01', 'leg_02', 'leg_03', 'leg_04']) {
    const node = name.startsWith('leg') ? new Mesh(new BoxGeometry(0.1, 0.3, 0.1), new MeshStandardMaterial()) : new Object3D()
    node.name = name
    root.add(node)
  }
  return root
}
const rotorsOf = (model: Object3D) => [model.getObjectByName('rotor_upper'), model.getObjectByName('rotor_lower')]

describe('upgrade parts', () => {
  it('has a model for every upgrade that can be seen', () => {
    const rack = nodeNames(modelFiles.sampleRack)
    for (const id of ids) {
      if (unseen.includes(id)) continue
      expect([...partNames, ...rack].some((name) => name === id || name.startsWith(`${id}_`)), id).toBe(true)
    }
  })

  it('fits each one on Ginny, and takes it all off again', () => {
    for (const id of ids) {
      if (unseen.includes(id) || id === 'rack-1') continue
      const model = craft()
      const before = JSON.stringify(model.toJSON().object)
      const fit = fitUpgrades(model, library(), new Set(), new Set([id]), rotorsOf(model))
      const shown = id === 'sampler-1' ? fit.arm?.bit : fit.parts.get(id)?.length
      expect(shown, id).toBeTruthy()
      fit.dispose()
      const names: string[] = []
      model.traverse((child) => names.push(child.name))
      expect(names.length, id).toBe((JSON.parse(before) as { children: unknown[] }).children.length + 1)
    }
  })

  it('puts the Long lens in the Telephoto lens’s place', () => {
    const model = craft()
    const owned = new Set(['camera-tele', 'camera-2'])
    const fit = fitUpgrades(model, library(), owned, owned, rotorsOf(model))
    expect(fit.parts.get(fixedParts)?.map((part) => part.name)).toEqual(['camera-2'])
  })

  it('mounts the scanner under the body between the camera and spectrometer', () => {
    const model = craft()
    const owned = new Set(['scanner-1'])
    fitUpgrades(model, library(), owned, owned, rotorsOf(model))
    expect(model.getObjectByName('scanner-1')?.parent?.name).toBe('attach_battery')

    const bounds = (name: string) => new Box3().setFromArray(clouds.find((part) => part.name === name)!.vertices)
    const scanner = bounds('scanner-1')
    expect(scanner.max.y).toBeCloseTo(0.131, 2)
    expect(scanner.min.y).toBeLessThan(0.12)
    expect(scanner.min.x).toBeGreaterThan(bounds('camera-2').max.x)
    expect(scanner.max.x).toBeLessThan(bounds('spectrometer').min.x)
  })

  it('leaves the charge socket and the winch line clear from below', () => {
    const belly = 0.12
    for (const { name, vertices } of clouds) {
      // These are modelled about their own origin, not in place.
      if (/^(scoop|sampler|legs|blade)|_leg$/.test(name)) continue
      for (let i = 0; i < vertices.length; i += 3) {
        const [x, y, z] = vertices.subarray(i, i + 3)
        if (y > belly) continue
        expect(Math.hypot(x, z), name).toBeGreaterThan(roverChargeArmTuning.plugRadius)
      }
    }
    const { roller } = winchTuning
    expect(Math.hypot(roller.x, roller.z)).toBeGreaterThan(roverChargeArmTuning.plugRadius)
  })

  it('leaves the landing laser room on the belly, and nothing in its way down', () => {
    const { at, collar } = laserTuning
    expect(Math.hypot(at.x, at.z) - collar).toBeGreaterThan(roverChargeArmTuning.plugRadius)
    for (const { name, vertices } of clouds) {
      if (/^(scoop|sampler|legs|blade)|_leg$/.test(name)) continue
      // Every part under the belly is boxy enough that its corners say where it is.
      const low = [Infinity, Infinity]
      const high = [-Infinity, -Infinity]
      for (let i = 0; i < vertices.length; i += 3) {
        const [x, y, z] = vertices.subarray(i, i + 3)
        if (y > 0.131) continue
        expect(Math.hypot(x - at.x, z - at.z), name).toBeGreaterThan(collar)
        low[0] = Math.min(low[0], x)
        low[1] = Math.min(low[1], z)
        high[0] = Math.max(high[0], x)
        high[1] = Math.max(high[1], z)
      }
      // The charge lead is a ring round the socket with two cables: its box is mostly empty.
      if (name === 'charge-lead' || low[0] === Infinity) continue
      const gap = Math.hypot(Math.max(low[0] - at.x, 0, at.x - high[0]), Math.max(low[1] - at.z, 0, at.z - high[1]))
      expect(gap, name).toBeGreaterThan(collar)
    }
  })
})
