import { extend } from '@react-three/fiber'
import { AmbientLight, BoxGeometry, CircleGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight, InstancedMesh, LineSegments, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry } from 'three'

/**
 * What the scenes write as elements (`<mesh>`, `<planeGeometry>`). The canvas would know all of three.js by itself and so keep
 * all of it in the download; the build takes that out (`ownCatalogue` in vite.config.ts), so an element used anywhere has to be
 * here. `catalogue.test.ts` reads the scenes and says which one is missing.
 */
export const CATALOGUE = { AmbientLight, BoxGeometry, CircleGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight, InstancedMesh, LineSegments, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry }

extend(CATALOGUE)
