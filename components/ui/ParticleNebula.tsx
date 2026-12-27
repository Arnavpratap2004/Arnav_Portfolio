"use client";
import { decorativeRenderer, decorativeSize, disposeDecorative, watchDecorativeScene } from "@/lib/decorative-renderer.mjs";
import { memo, useEffect, useRef } from "react";
import { ACESFilmicToneMapping, AdditiveBlending, BufferAttribute, BufferGeometry, Color, FogExp2, PerspectiveCamera, Points, Scene, ShaderMaterial, WebGLRenderer } from "three"; // PERF: Named Three.js imports avoid namespace retention in this particle renderer.

function ParticleNebulaComponent() {
  const containerRef = useRef<HTMLDivElement>(null);


  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    return watchDecorativeScene(container, visibility => {

    // Frame IDs and latest pointer belong to this visible GPU lease,
    // not the React component across policy-driven re-admission.
    let mouseRafId: number | null = null;
    let scrollRafId: number | null = null;
    const pendingMouse = { clientX: 0, clientY: 0 };
    // The source-derived still handles reduced motion/data saving without a
    // GPU context. The original live nebula below is admitted only on sight.
    const isMobile = window.innerWidth < 768;
    const isLowEnd = navigator.hardwareConcurrency !== undefined && navigator.hardwareConcurrency < 4;
    const clusterCount = isMobile ? 15 : isLowEnd ? 20 : 30;
    const particlesPerCluster = isMobile ? 150 : isLowEnd ? 250 : 500;
    const dustCount = isMobile ? 40 : isLowEnd ? 80 : 200;

    const scene = new Scene(); // PERF: Named Three.js import keeps this particle setup tree-shakable.
    scene.fog = new FogExp2(0x06090f, 0.0008); // PERF: Named Three.js import keeps this particle setup tree-shakable.

    const measure = () => decorativeSize(container, window.innerWidth < 768 ? 1.25 : 1.5);
    let drawnSize = measure();
    const camera = new PerspectiveCamera(75, drawnSize.width / drawnSize.height, 1, 3000); // PERF: Named Three.js import keeps this particle setup tree-shakable.
    camera.position.z = 800;

    const surface = decorativeRenderer(container, () => new WebGLRenderer({ // PERF: Named Three.js import keeps this particle setup tree-shakable.
      antialias: false, // PERF: MSAA does nothing for alpha-blended point sprites — pure cost.
      alpha: true,
      powerPreference: "high-performance",
    }), r => r.domElement);
    if (!surface) return;
    const renderer = surface.renderer;
    renderer.debug.onShaderError = () => { throw new Error("Nebula shader unavailable"); };
    // PERF: Cap DPR at 1.5/1.25 — additive-blended overdraw scales with the square of the ratio,
    // and soft nebula particles look identical at the lower density.
    const sizeCanvas = (size: ReturnType<typeof decorativeSize>) => {
      renderer.setDrawingBufferSize(size.width, size.height, size.pixelRatio);
      renderer.domElement.style.width = size.width + "px";
      renderer.domElement.style.height = size.height + "px";
    };
    try {
      sizeCanvas(drawnSize);
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = ACESFilmicToneMapping; // PERF: Named Three.js import keeps this particle setup tree-shakable.
      renderer.toneMappingExposure = 1.0;
      container.appendChild(renderer.domElement);
    } catch {
      surface.unavailable();
      surface.dispose();
      disposeDecorative(
        () => { if (container.contains(renderer.domElement)) container.removeChild(renderer.domElement); },
        () => renderer.dispose(), () => renderer.forceContextLoss(),
      );
      return;
    }

    const owned: (() => void)[] = [];
    let active = true;
    let resourcesReleased = false;
    const releaseResources = () => {
      if (resourcesReleased) return;
      resourcesReleased = true;
      surface.dispose();
      disposeDecorative(
        () => { if (container.contains(renderer.domElement)) container.removeChild(renderer.domElement); },
        ...owned, () => renderer.dispose(), () => renderer.forceContextLoss(),
      );
    };
    try {
    const particleCount = clusterCount * particlesPerCluster;
    const pGeometry = new BufferGeometry(); // PERF: Named Three.js import keeps geometry construction tree-shakable.
    owned.push(() => pGeometry.dispose());
    const pPositions = new Float32Array(particleCount * 3);
    const pColors = new Float32Array(particleCount * 3);
    const pSizes = new Float32Array(particleCount);

    const palette = [
      new Color(0x3b82f6), // PERF: Named Three.js import keeps palette construction tree-shakable.
      new Color(0x8b5cf6), // PERF: Named Three.js import keeps palette construction tree-shakable.
      new Color(0xc026d3), // PERF: Named Three.js import keeps palette construction tree-shakable.
      new Color(0x06b6d4), // PERF: Named Three.js import keeps palette construction tree-shakable.
      new Color(0xf59e0b), // PERF: Named Three.js import keeps palette construction tree-shakable.
      new Color(0x10b981), // PERF: Named Three.js import keeps palette construction tree-shakable.
    ];

    let pIdx = 0;
    for (let c = 0; c < clusterCount; c++) {
      const cx = (Math.random() - 0.5) * 4000;
      const cy = (Math.random() - 0.5) * 4000;
      const cz = (Math.random() - 0.5) * 3000 + 400;
      const clusterColor = palette[Math.floor(Math.random() * palette.length)];

      for (let p = 0; p < particlesPerCluster; p++) {
        const r = Math.pow(Math.random(), 2) * 400;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);

        pPositions[pIdx * 3] = cx + r * Math.sin(phi) * Math.cos(theta);
        pPositions[pIdx * 3 + 1] = cy + r * Math.sin(phi) * Math.sin(theta);
        pPositions[pIdx * 3 + 2] = cz + r * Math.cos(phi);

        const isCore = Math.random() > 0.85;
        const brightness = 0.6 + Math.random() * 0.6;
        pColors[pIdx * 3] = isCore ? 1.0 : clusterColor.r * brightness;
        pColors[pIdx * 3 + 1] = isCore ? 1.0 : clusterColor.g * brightness;
        pColors[pIdx * 3 + 2] = isCore ? 1.0 : clusterColor.b * brightness;

        pSizes[pIdx] = Math.random() * 15 + 5;
        if (Math.random() > 0.95) pSizes[pIdx] *= 4.0;

        pIdx++;
      }
    }

    pGeometry.setAttribute("position", new BufferAttribute(pPositions, 3)); // PERF: Named Three.js import keeps attribute construction tree-shakable.
    pGeometry.setAttribute("color", new BufferAttribute(pColors, 3)); // PERF: Named Three.js import keeps attribute construction tree-shakable.
    pGeometry.setAttribute("size", new BufferAttribute(pSizes, 1)); // PERF: Named Three.js import keeps attribute construction tree-shakable.

    const pMaterial = new ShaderMaterial({ // PERF: Named Three.js import keeps shader material construction tree-shakable.
      uniforms: {
        time: { value: 0 },
      },
      vertexShader: `
        uniform float time;
        attribute float size;
        attribute vec3 color;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec3 pos = position;
          pos.y += sin(time * 1.5 + pos.x * 0.02) * 20.0;
          pos.x += cos(time * 1.0 + pos.y * 0.02) * 10.0;
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = size * (600.0 / -mvPosition.z);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          vec2 xy = gl_PointCoord.xy - vec2(0.5);
          float ll = length(xy);
          if (ll > 0.5) discard;
          float intensity = smoothstep(0.5, 0.35, ll);
          gl_FragColor = vec4(vColor * intensity, intensity * 0.6);
        }
      `,
      blending: AdditiveBlending, // PERF: Named Three.js import keeps blending constant tree-shakable.
      depthWrite: false,
      transparent: true,
    });

    owned.push(() => pMaterial.dispose());
    const particleSystem = new Points(pGeometry, pMaterial); // PERF: Named Three.js import keeps point system construction tree-shakable.
    scene.add(particleSystem);

    const dustGeometry = new BufferGeometry(); // PERF: Named Three.js import keeps geometry construction tree-shakable.
    owned.push(() => dustGeometry.dispose());
    const dustPositions = new Float32Array(dustCount * 3);
    const dustSizes = new Float32Array(dustCount);
    const dustColors = new Float32Array(dustCount * 3);

    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 4000;
      dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 4000;
      dustPositions[i * 3 + 2] = Math.random() * 800 + 200;
      dustSizes[i] = Math.random() * 60 + 30;

      const col = palette[Math.floor(Math.random() * palette.length)];
      dustColors[i * 3] = col.r;
      dustColors[i * 3 + 1] = col.g;
      dustColors[i * 3 + 2] = col.b;
    }

    dustGeometry.setAttribute("position", new BufferAttribute(dustPositions, 3)); // PERF: Named Three.js import keeps attribute construction tree-shakable.
    dustGeometry.setAttribute("size", new BufferAttribute(dustSizes, 1)); // PERF: Named Three.js import keeps attribute construction tree-shakable.
    dustGeometry.setAttribute("color", new BufferAttribute(dustColors, 3)); // PERF: Named Three.js import keeps attribute construction tree-shakable.

    const dustMaterial = new ShaderMaterial({ // PERF: Named Three.js import keeps shader material construction tree-shakable.
      vertexShader: `
        attribute float size;
        attribute vec3 color;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (400.0 / -mvPosition.z);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          vec2 xy = gl_PointCoord.xy - vec2(0.5);
          float ll = length(xy);
          if (ll > 0.5) discard;
          float intensity = pow(1.0 - (ll * 2.0), 3.0) * 0.15;
          gl_FragColor = vec4(vColor, intensity);
        }
      `,
      blending: AdditiveBlending, // PERF: Named Three.js import keeps blending constant tree-shakable.
      depthWrite: false,
      transparent: true,
    });

    owned.push(() => dustMaterial.dispose());
    const dustSystem = new Points(dustGeometry, dustMaterial); // PERF: Named Three.js import keeps point system construction tree-shakable.
    scene.add(dustSystem);

    let mouseX = 0;
    let mouseY = 0;
    let targetX = 0;
    let targetY = 0;
    let scrollY = window.scrollY;
    let time = 0;
    let resizeTimeout: ReturnType<typeof setTimeout> | undefined;
    let resizeObserver: ResizeObserver | null = null;
    let unsubscribeVisibility = () => {};
    let needsResize = false;
    let forceResize = false;
    const hasMotion = () => active && visibility.visible() && surface.available();
    const paint = () => surface.draw(() => renderer.render(scene, camera));

    const updateMouse = (clientX: number, clientY: number) => {
      mouseX = (clientX / window.innerWidth) * 2 - 1;
      mouseY = -(clientY / window.innerHeight) * 2 + 1;
    };

    const scheduleMouseUpdate = (clientX: number, clientY: number) => {
      pendingMouse.clientX = clientX;
      pendingMouse.clientY = clientY;
      if (mouseRafId !== null) return;
      mouseRafId = requestAnimationFrame(() => {
        mouseRafId = null;
        if (hasMotion()) updateMouse(pendingMouse.clientX, pendingMouse.clientY);
      });
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!hasMotion()) return;
      scheduleMouseUpdate(event.clientX, event.clientY);
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!hasMotion()) return;
      const touch = event.touches[0];
      if (touch) scheduleMouseUpdate(touch.clientX, touch.clientY);
    };

    const onScroll = () => {
      if (!hasMotion() || scrollRafId !== null) return;
      scrollRafId = requestAnimationFrame(() => {
        scrollRafId = null;
        if (hasMotion()) scrollY = window.scrollY;
      });
    };

    const cancelResize = () => {
      if (resizeTimeout !== undefined) clearTimeout(resizeTimeout);
      resizeTimeout = undefined;
    };
    const applyResize = () => {
      if (!hasMotion()) { needsResize = true; return; }
      cancelResize();
      const size = measure();
      if (!forceResize && size.width === drawnSize.width && size.height === drawnSize.height &&
          size.pixelRatio === drawnSize.pixelRatio) {
        needsResize = false;
        return;
      }
      try {
        surface.invalidate();
        camera.aspect = size.width / size.height;
        camera.updateProjectionMatrix();
        sizeCanvas(size);
        drawnSize = size;
        needsResize = forceResize = false;
      } catch {
        surface.unavailable();
      }
    };

    const scheduleResize = () => {
      if (!active) return;
      needsResize = true;
      cancelResize();
      if (hasMotion()) resizeTimeout = setTimeout(applyResize, 150);
    };

    let lastScrollFrame = 0;
    let animationFrame: number | null = null;
    const stopAnimation = () => {
      if (animationFrame !== null) cancelAnimationFrame(animationFrame);
      animationFrame = null;
    };
    const animate = (frameTime: number) => {
      animationFrame = null;
      if (!hasMotion()) return;
      // Own each RAF instead of Three's animation callback: its wrapper can enqueue a
      // fresh frame after being stopped *inside* a failed draw callback.
      animationFrame = requestAnimationFrame(animate);

      // PERF: Half-rate while the page is scrolling — the orbiting cards are the show during the
      // sticky Projects scroll; the nebula can rotate at 30fps unnoticed, freeing GPU for them.
      if (document.documentElement.classList.contains("is-scrolling")) {
        if (frameTime - lastScrollFrame < 33) return;
        lastScrollFrame = frameTime;
      }

      time += 0.005;

      targetX = mouseX * 200;
      targetY = mouseY * 200;
      particleSystem.rotation.y = time * 0.05 + scrollY * 0.0005;
      pMaterial.uniforms.time.value = time;
      dustSystem.rotation.y = time * 0.03;
      dustSystem.rotation.x = time * 0.02;
      camera.position.x += (targetX - camera.position.x) * 0.05;
      camera.position.y += (targetY - camera.position.y) * 0.05;
      camera.lookAt(scene.position);

      paint();
    };

    const cancelPending = () => {
      if (mouseRafId !== null) cancelAnimationFrame(mouseRafId);
      if (scrollRafId !== null) cancelAnimationFrame(scrollRafId);
      mouseRafId = null;
      scrollRafId = null;
    };
    const refresh = () => {
      if (!active) return;
      if (hasMotion()) {
        // Use the actual sticky/compact stage size and current capped DPR
        // after orientation/zoom/re-entry. Offscreen changes are coalesced.
        const current = measure();
        if (needsResize || forceResize || current.width !== drawnSize.width ||
            current.height !== drawnSize.height || current.pixelRatio !== drawnSize.pixelRatio) applyResize();
        if (!hasMotion()) return;
        scrollY = window.scrollY;
        if (animationFrame === null) animationFrame = requestAnimationFrame(animate);
      } else {
        stopAnimation();
        cancelPending();
        cancelResize();
      }
    };

    const release = () => {
      if (!active) return;
      active = false;
      stopAnimation();
      unsubscribeVisibility();
      disposeDecorative(() => resizeObserver?.disconnect());
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", scheduleResize);
      cancelPending();
      cancelResize();
      releaseResources();
    };
    surface.onChange(state => {
      if (state === "failed") release();
      else if (state === "lost") refresh();
      else {
        needsResize = forceResize = true;
        refresh();
      }
    });
    try {
      resizeObserver = new ResizeObserver(scheduleResize);
      resizeObserver.observe(container);
      unsubscribeVisibility = visibility.onVisibility(refresh);
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("touchmove", onTouchMove, { passive: true });
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", scheduleResize, { passive: true });
      refresh();
    } catch {
      surface.unavailable();
    }
    return release;
    } catch {
      active = false;
      surface.unavailable();
      releaseResources();
    }
    });
  }, []);

  return <div ref={containerRef} data-original-scene="nebula" aria-hidden="true" className="absolute inset-0 z-0 pointer-events-none" />;
}

export const ParticleNebula = memo(ParticleNebulaComponent);
