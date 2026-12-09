/**
 * Can this browser draw the scene at all? three.js needs WebGL2: a browser
 * that offers only WebGL1 cannot run it either, so it gets the same notice as
 * one with no WebGL. Asked once, on a throwaway canvas.
 */
export function webgl2Available(doc: Pick<Document, 'createElement'> = document): boolean {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    // Hand the context straight back: browsers allow only a few at a time.
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}
