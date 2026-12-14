import { sceneTuning } from '../config/tuning.ts'

type EmptySceneProps = {
  groundColor: string
}

export function EmptyScene({ groundColor }: EmptySceneProps) {
  const size = sceneTuning.groundSize

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial color={groundColor} />
      </mesh>
      <gridHelper args={[size, size, '#4a3428', '#6b4a36']} position={[0, 0.02, 0]} />
    </>
  )
}
