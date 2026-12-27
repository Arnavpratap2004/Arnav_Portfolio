"use client"

import { Mesh, Program, Renderer, Triangle } from "ogl"
import { decorativeRenderer, decorativeSize, disposeDecorative, watchDecorativeScene } from "@/lib/decorative-renderer.mjs";
import { memo, useEffect, useRef } from "react"

interface LineWavesProps {
  speed?: number
  innerLineCount?: number
  outerLineCount?: number
  warpIntensity?: number
  rotation?: number
  edgeFadeWidth?: number
  colorCycleSpeed?: number
  brightness?: number
  color1?: string
  color2?: string
  color3?: string
  enableMouseInteraction?: boolean
  mouseInfluence?: number
}

function hexToVec3(hex: string): [number, number, number] {
  const h = hex.replace("#", "")
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ]
}

const vertexShader = `
attribute vec2 uv;
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0, 1);
}
`

const fragmentShader = `
precision highp float;

uniform float uTime;
uniform vec3 uResolution;
uniform float uSpeed;
uniform float uInnerLines;
uniform float uOuterLines;
uniform float uWarpIntensity;
uniform float uRotation;
uniform float uEdgeFadeWidth;
uniform float uColorCycleSpeed;
uniform float uBrightness;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform vec2 uMouse;
uniform float uMouseInfluence;
uniform bool uEnableMouse;

#define HALF_PI 1.5707963

float hashF(float n) {
  return fract(sin(n * 127.1) * 43758.5453123);
}

float smoothNoise(float x) {
  float i = floor(x);
  float f = fract(x);
  float u = f * f * (3.0 - 2.0 * f);
  return mix(hashF(i), hashF(i + 1.0), u);
}

float displaceA(float coord, float t) {
  float result = sin(coord * 2.123) * 0.2;
  result += sin(coord * 3.234 + t * 4.345) * 0.1;
  result += sin(coord * 0.589 + t * 0.934) * 0.5;
  return result;
}

float displaceB(float coord, float t) {
  float result = sin(coord * 1.345) * 0.3;
  result += sin(coord * 2.734 + t * 3.345) * 0.2;
  result += sin(coord * 0.189 + t * 0.934) * 0.3;
  return result;
}

vec2 rotate2D(vec2 p, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

void main() {
  vec2 coords = gl_FragCoord.xy / uResolution.xy;
  coords = coords * 2.0 - 1.0;
  coords = rotate2D(coords, uRotation);

  float halfT = uTime * uSpeed * 0.5;
  float fullT = uTime * uSpeed;

  float mouseWarp = 0.0;
  if (uEnableMouse) {
    vec2 mPos = rotate2D(uMouse * 2.0 - 1.0, uRotation);
    float mDist = length(coords - mPos);
    mouseWarp = uMouseInfluence * exp(-mDist * mDist * 4.0);
  }

  float warpAx = coords.x + displaceA(coords.y, halfT) * uWarpIntensity + mouseWarp;
  float warpAy = coords.y - displaceA(coords.x * cos(fullT) * 1.235, halfT) * uWarpIntensity;
  float warpBx = coords.x + displaceB(coords.y, halfT) * uWarpIntensity + mouseWarp;
  float warpBy = coords.y - displaceB(coords.x * sin(fullT) * 1.235, halfT) * uWarpIntensity;

  vec2 fieldA = vec2(warpAx, warpAy);
  vec2 fieldB = vec2(warpBx, warpBy);
  vec2 blended = mix(fieldA, fieldB, mix(fieldA, fieldB, 0.5));

  float fadeTop = smoothstep(uEdgeFadeWidth, uEdgeFadeWidth + 0.4, blended.y);
  float fadeBottom = smoothstep(-uEdgeFadeWidth, -(uEdgeFadeWidth + 0.4), blended.y);
  float vMask = 1.0 - max(fadeTop, fadeBottom);

  float tileCount = mix(uOuterLines, uInnerLines, vMask);
  float scaledY = blended.y * tileCount;
  float nY = smoothNoise(abs(scaledY));

  float ridge = pow(
    step(abs(nY - blended.x) * 2.0, HALF_PI) * cos(2.0 * (nY - blended.x)),
    5.0
  );

  float lines = 0.0;
  for (float i = 1.0; i < 3.0; i += 1.0) {
    lines += pow(max(fract(scaledY), fract(-scaledY)), i * 2.0);
  }

  float pattern = vMask * lines;

  float cycleT = fullT * uColorCycleSpeed;
  float lum = (pattern + lines * ridge) * (cos(blended.y + cycleT * 0.5) * 0.5 + 1.0);

  // Decouple alpha from color so dark-colored lines stay visible.
  // Pattern intensity drives visibility; color drives hue.
  float intensity = lum * uBrightness;
  vec3 baseColor = (uColor1 + uColor2 + uColor3) / 3.0;
  vec3 col = intensity * baseColor;
  float alpha = clamp(intensity * 2.0, 0.0, 1.0);

  gl_FragColor = vec4(col, alpha);
}
`

function LineWavesComponent({
  speed = 0.3,
  innerLineCount = 32.0,
  outerLineCount = 36.0,
  warpIntensity = 1.0,
  rotation = -45,
  edgeFadeWidth = 0.0,
  colorCycleSpeed = 1.0,
  brightness = 0.2,
  color1 = "#ffffff",
  color2 = "#ffffff",
  color3 = "#ffffff",
  enableMouseInteraction = true,
  mouseInfluence = 2.0,
}: LineWavesProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!containerRef.current) return
    const container = containerRef.current
    // The shared gate selects the original wave still for reduced motion/
    // data saving and does not allocate an OGL surface offscreen.
    return watchDecorativeScene(container, visibility => {
    // These frame IDs belong only to this OGL resource lease.
    let rafId: number | null = null
    let pointerRafId: number | null = null
    // PERF: dpr pinned to 1 — this is a soft decorative wave field; device-pixel rendering
    // would multiply fragment-shader fill cost for no visible gain.
    // The installed OGL renderer has no context restoration of program/buffer handles.
    // Keep the exact still after a loss; a later fresh mount creates fresh GPU resources.
    const createdSurface = decorativeRenderer(container, () => new Renderer({ alpha: true, premultipliedAlpha: false, dpr: 1 }), r => r.gl?.canvas, { restoresContext: false })
    if (!createdSurface) return
    const surface = createdSurface
    const renderer = surface.renderer
    const gl = renderer.gl
    // PERF: 30fps cap for the slow-moving waves — halves full-section fragment work so page scroll keeps the GPU.
    const frameIntervalMs = 1000 / 30
    // PERF: While scrolling, keep the waves alive but at a reduced ~20fps instead of freezing them —
    // uTime is derived from absolute time, so motion stays continuous with no resume-jump.
    const scrollFrameIntervalMs = 1000 / 20
    let lastRenderTime = 0
    // PERF: During scroll, drop the internal render resolution to half (quarter the fragment fill)
    // so the full-screen wave shader fits the tight scroll frame budget on integrated GPUs. The
    // soft gradient waves hide the upscaling. Toggled only on scroll-start / scroll-end.
    let lowResActive = document.documentElement.classList.contains("is-scrolling")
    renderer.dpr = lowResActive ? 0.5 : 1

    const currentMouse = [0.5, 0.5]
    let targetMouse = [0.5, 0.5]
    let pendingPointer: { clientX: number; clientY: number } | null = null
    let lastPointerTime = 0
    let active = true
    let needsResize = true
    let drawnWidth = 0, drawnHeight = 0, drawnDpr = 0
    const canDraw = () => active && visibility.visible() && surface.available()

    function updatePointer(clientX: number, clientY: number) {
      const rect = gl.canvas.getBoundingClientRect()
      targetMouse = [
        (clientX - rect.left) / Math.max(1, rect.width),
        1.0 - (clientY - rect.top) / Math.max(1, rect.height),
      ]
    }

    function shouldHandlePointer() {
      if (!canDraw()) return false
      const now = performance.now()
      if (now - lastPointerTime < 16) return false
      lastPointerTime = now
      return true
    }

    function schedulePointerUpdate(clientX: number, clientY: number) {
      pendingPointer = { clientX, clientY }
      if (pointerRafId !== null) return

      // PERF: Coalesce pointer layout reads into one RAF so move events never force sync measurement.
      pointerRafId = requestAnimationFrame(() => {
        pointerRafId = null
        const point = pendingPointer
        pendingPointer = null
        if (!point || !canDraw()) return
        updatePointer(point.clientX, point.clientY)
      })
    }

    function handlePointerMove(e: PointerEvent) {
      if (!shouldHandlePointer()) return
      schedulePointerUpdate(e.clientX, e.clientY)
    }

    function handleTouchMove(e: TouchEvent) {
      if (!shouldHandlePointer()) return
      const touch = e.touches[0]
      if (touch) schedulePointerUpdate(touch.clientX, touch.clientY)
    }

    function handleMouseLeave() {
      targetMouse = [0.5, 0.5]
    }

    let geometry: Triangle | undefined
    let candidateProgram: Program | undefined
    let candidateMesh: Mesh | undefined
    const rotationRad = (rotation * Math.PI) / 180
    try {
      gl.clearColor(0, 0, 0, 0)
      geometry = new Triangle(gl)
      candidateProgram = new Program(gl, {
      vertex: vertexShader,
      fragment: fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uResolution: {
          value: [
            gl.canvas.width,
            gl.canvas.height,
            gl.canvas.width / gl.canvas.height,
          ],
        },
        uSpeed: { value: speed },
        uInnerLines: { value: innerLineCount },
        uOuterLines: { value: outerLineCount },
        uWarpIntensity: { value: warpIntensity },
        uRotation: { value: rotationRad },
        uEdgeFadeWidth: { value: edgeFadeWidth },
        uColorCycleSpeed: { value: colorCycleSpeed },
        uBrightness: { value: brightness },
        uColor1: { value: hexToVec3(color1) },
        uColor2: { value: hexToVec3(color2) },
        uColor3: { value: hexToVec3(color3) },
        uMouse: { value: new Float32Array([0.5, 0.5]) },
        uMouseInfluence: { value: mouseInfluence },
        uEnableMouse: { value: enableMouseInteraction },
      },
      })
      // Program constructor only logs link failures; don't keep a blank invalid canvas.
      if (!gl.getProgramParameter(candidateProgram.program, gl.LINK_STATUS)) throw new Error("Wave program unavailable")
      candidateMesh = new Mesh(gl, { geometry, program: candidateProgram })
      container.appendChild(gl.canvas)
    } catch {
      surface.unavailable()
      surface.dispose()
      disposeDecorative(
        () => { if (container.contains(gl.canvas)) container.removeChild(gl.canvas) },
        () => geometry?.remove(),
        () => candidateProgram?.remove(),
        () => { if (candidateProgram) gl.deleteShader(candidateProgram.vertexShader) },
        () => { if (candidateProgram) gl.deleteShader(candidateProgram.fragmentShader) },
        () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
      )
      return
    }
    const program = candidateProgram
    const mesh = candidateMesh

    let resizeTimeout: ReturnType<typeof setTimeout> | undefined
    let resizeObserver: ResizeObserver | null = null
    let unsubscribeVisibility = () => {}
    function cancelResize() {
      if (resizeTimeout !== undefined) clearTimeout(resizeTimeout)
      resizeTimeout = undefined
    }
    function resize() {
      if (!canDraw()) { needsResize = true; return }
      cancelResize()
      const size = decorativeSize(container, 1)
      if (size.width === drawnWidth && size.height === drawnHeight && renderer.dpr === drawnDpr) {
        needsResize = false
        return
      }
      try {
        surface.invalidate()
        renderer.setSize(size.width, size.height)
        drawnWidth = size.width
        drawnHeight = size.height
        drawnDpr = renderer.dpr
        program.uniforms.uResolution.value = [
          gl.canvas.width,
          gl.canvas.height,
          gl.canvas.width / Math.max(1, gl.canvas.height),
        ]
        needsResize = false
        // OGL resize clears the canvas. The very next actual draw must bypass
        // the frame-rate cap so a resolution step never flashes a blank frame.
        lastRenderTime = -Infinity
      } catch {
        surface.unavailable()
      }
    }
    function handleResize() {
      if (!active) return
      needsResize = true
      cancelResize()
      if (canDraw()) resizeTimeout = setTimeout(resize, 150)
    }
    function setResolution(scrolling: boolean) {
      if (scrolling !== lowResActive) {
        lowResActive = scrolling
        renderer.dpr = scrolling ? 0.5 : 1
        needsResize = true
      }
    }

    const stop = () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      if (pointerRafId !== null) cancelAnimationFrame(pointerRafId)
      rafId = null
      pointerRafId = null
      pendingPointer = null
      cancelResize()
    }
    const refresh = () => {
      if (!canDraw()) { stop(); return }
      setResolution(document.documentElement.classList.contains("is-scrolling"))
      const size = decorativeSize(container, 1)
      if (needsResize || size.width !== drawnWidth || size.height !== drawnHeight) resize()
      if (canDraw() && rafId === null) rafId = requestAnimationFrame(update)
    }

    function update(time: number) {
      // PERF: Bail out before drawing if unmounted or off-screen.
      if (!canDraw()) {
        rafId = null
        return
      }
      rafId = requestAnimationFrame(update)
      const scrolling = document.documentElement.classList.contains("is-scrolling")
      // While scrolling: keep drifting but at half resolution + ~20fps so scroll stays smooth.
      const resolutionChanged = scrolling !== lowResActive
      setResolution(scrolling)
      if (resolutionChanged) {
        resize()
        if (!canDraw()) return
      }
      const interval = scrolling ? scrollFrameIntervalMs : frameIntervalMs
      if (time - lastRenderTime < interval - 1) return
      lastRenderTime = time
      program.uniforms.uTime.value = time * 0.001

      if (enableMouseInteraction) {
        currentMouse[0] += 0.05 * (targetMouse[0] - currentMouse[0])
        currentMouse[1] += 0.05 * (targetMouse[1] - currentMouse[1])
        program.uniforms.uMouse.value[0] = currentMouse[0]
        program.uniforms.uMouse.value[1] = currentMouse[1]
      } else {
        program.uniforms.uMouse.value[0] = 0.5
        program.uniforms.uMouse.value[1] = 0.5
      }

      surface.draw(() => renderer.render({ scene: mesh }))
    }
    const release = () => {
      if (!active) return
      active = false
      surface.dispose()
      stop()
      unsubscribeVisibility()
      disposeDecorative(() => resizeObserver?.disconnect())
      window.removeEventListener("resize", handleResize)
      if (enableMouseInteraction) {
        window.removeEventListener("pointermove", handlePointerMove)
        window.removeEventListener("touchmove", handleTouchMove)
        window.removeEventListener("mouseleave", handleMouseLeave)
      }
      disposeDecorative(
        () => { if (container.contains(gl.canvas)) container.removeChild(gl.canvas) },
        () => geometry.remove(),
        () => program.remove(),
        () => gl.deleteShader(program.vertexShader),
        () => gl.deleteShader(program.fragmentShader),
        () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
      )
    }
    surface.onChange(state => { if (state === "failed") release() })
    try {
      resizeObserver = new ResizeObserver(handleResize)
      resizeObserver.observe(container)
      unsubscribeVisibility = visibility.onVisibility(refresh)
      window.addEventListener("resize", handleResize, { passive: true })
      if (enableMouseInteraction) {
        window.addEventListener("pointermove", handlePointerMove, { passive: true })
        window.addEventListener("touchmove", handleTouchMove, { passive: true })
        window.addEventListener("mouseleave", handleMouseLeave, { passive: true })
      }
      refresh()
    } catch {
      surface.unavailable()
    }
    return release
    })
  }, [
    speed,
    innerLineCount,
    outerLineCount,
    warpIntensity,
    rotation,
    edgeFadeWidth,
    colorCycleSpeed,
    brightness,
    color1,
    color2,
    color3,
    enableMouseInteraction,
    mouseInfluence,
  ])

  return <div ref={containerRef} data-original-scene="waves" aria-hidden="true" className="h-full w-full" />
}

export default memo(LineWavesComponent);
