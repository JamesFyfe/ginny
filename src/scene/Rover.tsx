import { useGLTF } from '@react-three/drei'
import { modelFiles, modelUrl } from '../config/models.ts'

const perseveranceUrl = modelUrl(modelFiles.perseverance)
useGLTF.preload(perseveranceUrl)

export function Rover() {
  const { scene } = useGLTF(perseveranceUrl)
  return <primitive object={scene} />
}
