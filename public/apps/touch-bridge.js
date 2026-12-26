/**
 * Tyhco Touch Bridge for WASM/egui canvases (Yigüirro, Hormiga, Tucán).
 *
 * Fixes touch interaction on Windows touchscreens (WebView2 / Chrome / Edge),
 * Android tablets, and iPadOS where eframe/egui misses Ribbon button clicks,
 * dropdown options, double-tap cell/word edit, right-click long-press, and
 * two-finger scroll / pinch-to-zoom.
 */
export function installTouchBridge(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || canvas.__tyhcoTouchBridgeInstalled) return;
  canvas.__tyhcoTouchBridgeInstalled = true;

  // Prevent browser/WebView2 from stealing touch gestures or firing pointercancel
  canvas.style.touchAction = "none";
  canvas.style.userSelect = "none";
  canvas.style.webkitUserSelect = "none";
  canvas.style.webkitTapHighlightColor = "transparent";

  const TAP_SLOP_PX = 8;
  const DOUBLE_TAP_MS = 340;
  const DOUBLE_TAP_DIST_PX = 30;
  const LONG_PRESS_MS = 550;

  /** @type {Map<number, { x: number; y: number }>} */
  const activePointers = new Map();
  let primaryId = null;
  let startX = 0;
  let startY = 0;
  let movedBeyondSlop = false;
  let mouseDownSent = false;
  let longPressTimer = null;
  let longPressFired = false;

  // Double-tap tracking
  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  // Two-finger pan & pinch tracking
  let lastMidX = 0;
  let lastMidY = 0;
  let lastPinchDist = 0;
  let twoFingerMode = false;

  // Suppress browser-generated compatibility mouse events shortly after touch
  let lastTouchTimestamp = 0;

  function clearLongPress() {
    if (longPressTimer !== null) {
      window.clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function dispatchSynthMouse(type, x, y, opts = {}) {
    const ev = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: x,
      clientY: y,
      screenX: x,
      screenY: y,
      button: opts.button ?? 0,
      buttons: opts.buttons ?? 0,
      detail: opts.detail ?? 1,
      ctrlKey: Boolean(opts.ctrlKey),
      shiftKey: Boolean(opts.shiftKey),
      altKey: Boolean(opts.altKey),
      metaKey: Boolean(opts.metaKey),
    });
    Object.defineProperty(ev, "__tyhcoSynth", { value: true });
    canvas.dispatchEvent(ev);
  }

  function dispatchSynthPointer(type, x, y, opts = {}) {
    const PointerCtor = typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
    const ev = new PointerCtor(type, {
      bubbles: true,
      cancelable: true,
      view: window,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
      clientX: x,
      clientY: y,
      screenX: x,
      screenY: y,
      button: opts.button ?? 0,
      buttons: opts.buttons ?? 0,
      ctrlKey: Boolean(opts.ctrlKey),
      shiftKey: Boolean(opts.shiftKey),
      altKey: Boolean(opts.altKey),
      metaKey: Boolean(opts.metaKey),
    });
    Object.defineProperty(ev, "__tyhcoSynth", { value: true });
    canvas.dispatchEvent(ev);
  }

  function dispatchSynthWheel(x, y, deltaX, deltaY, ctrlKey = false) {
    const ev = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: x,
      clientY: y,
      deltaX,
      deltaY,
      deltaMode: WheelEvent.DOM_DELTA_PIXEL,
      ctrlKey,
    });
    Object.defineProperty(ev, "__tyhcoSynth", { value: true });
    canvas.dispatchEvent(ev);
  }

  function twoFingerMetrics() {
    const pts = Array.from(activePointers.values());
    const [a, b] = pts;
    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    return { midX, midY, dist };
  }

  // Block native touch->mouse ghost events so Ribbon buttons never double-trigger
  for (const ghostType of ["mousedown", "mouseup", "mousemove", "click", "dblclick"]) {
    canvas.addEventListener(
      ghostType,
      (ev) => {
        if (ev.__tyhcoSynth) return;
        if (performance.now() - lastTouchTimestamp < 600) {
          ev.stopImmediatePropagation();
          ev.preventDefault();
        }
      },
      { capture: true },
    );
  }

  // Block raw touchstart/touchmove/touchend from colliding with our synthesized pointer->mouse stream
  // while still letting the canvas own the gesture cleanly.
  for (const rawTouch of ["touchstart", "touchmove", "touchend", "touchcancel"]) {
    canvas.addEventListener(
      rawTouch,
      (ev) => {
        lastTouchTimestamp = performance.now();
        ev.preventDefault();
        ev.stopImmediatePropagation();
      },
      { capture: true, passive: false },
    );
  }

  canvas.addEventListener(
    "pointerdown",
    (ev) => {
      if (ev.__tyhcoSynth) return;
      if (ev.pointerType !== "touch" && ev.pointerType !== "pen") return;
      lastTouchTimestamp = performance.now();
      ev.preventDefault();
      ev.stopImmediatePropagation();

      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch {
        // ignore if pointer capture is unavailable
      }

      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      // Transition into 2-finger pan/zoom mode
      if (activePointers.size === 2) {
        clearLongPress();
        if (mouseDownSent) {
          dispatchSynthPointer("pointerup", startX, startY, { button: 0, buttons: 0 });
          mouseDownSent = false;
        }
        twoFingerMode = true;
        const m = twoFingerMetrics();
        lastMidX = m.midX;
        lastMidY = m.midY;
        lastPinchDist = m.dist;
        return;
      }

      if (activePointers.size > 2) return;

      primaryId = ev.pointerId;
      startX = ev.clientX;
      startY = ev.clientY;
      movedBeyondSlop = false;
      longPressFired = false;
      twoFingerMode = false;

      // Focus canvas so keyboard / IME stays active
      if (typeof canvas.focus === "function") {
        try {
          canvas.focus({ preventScroll: true });
        } catch {
          canvas.focus();
        }
      }

      // Send hover move (both mouse + pointer) + primary pointerdown so eframe 0.37 registers exact tab/button/menu/cell hit
      dispatchSynthMouse("mousemove", startX, startY, { button: 0, buttons: 0 });
      dispatchSynthPointer("pointermove", startX, startY, { button: 0, buttons: 0 });
      dispatchSynthPointer("pointerdown", startX, startY, { button: 0, buttons: 1 });
      mouseDownSent = true;

      clearLongPress();
      longPressTimer = window.setTimeout(() => {
        longPressTimer = null;
        if (!movedBeyondSlop && mouseDownSent && !twoFingerMode) {
          longPressFired = true;
          dispatchSynthPointer("pointerup", startX, startY, { button: 0, buttons: 0 });
          mouseDownSent = false;
          dispatchSynthPointer("pointerdown", startX, startY, { button: 2, buttons: 2 });
          dispatchSynthPointer("pointerup", startX, startY, { button: 2, buttons: 0 });
        }
      }, LONG_PRESS_MS);
    },
    { capture: true },
  );

  canvas.addEventListener(
    "pointermove",
    (ev) => {
      if (ev.__tyhcoSynth) return;
      if (ev.pointerType !== "touch" && ev.pointerType !== "pen") return;
      if (!activePointers.has(ev.pointerId)) return;
      lastTouchTimestamp = performance.now();
      ev.preventDefault();
      ev.stopImmediatePropagation();

      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      if (twoFingerMode && activePointers.size >= 2) {
        const m = twoFingerMetrics();
        const dx = lastMidX - m.midX;
        const dy = lastMidY - m.midY;
        const dPinch = m.dist - lastPinchDist;

        if (Math.abs(dPinch) > 4) {
          dispatchSynthWheel(m.midX, m.midY, 0, -dPinch * 2.2, true);
        } else if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          dispatchSynthWheel(m.midX, m.midY, dx * 1.4, dy * 1.4, false);
        }
        lastMidX = m.midX;
        lastMidY = m.midY;
        lastPinchDist = m.dist;
        return;
      }

      if (ev.pointerId !== primaryId || longPressFired) return;

      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!movedBeyondSlop && dist < TAP_SLOP_PX) {
        // Keep pointer steady on Ribbon buttons / dropdown items while finger settles
        return;
      }

      movedBeyondSlop = true;
      clearLongPress();
      dispatchSynthMouse("mousemove", ev.clientX, ev.clientY, {
        button: 0,
        buttons: mouseDownSent ? 1 : 0,
      });
      dispatchSynthPointer("pointermove", ev.clientX, ev.clientY, {
        button: 0,
        buttons: mouseDownSent ? 1 : 0,
      });
    },
    { capture: true },
  );

  function finishPointer(ev, cancelled = false) {
    if (ev.__tyhcoSynth) return;
    if (ev.pointerType !== "touch" && ev.pointerType !== "pen") return;
    if (!activePointers.has(ev.pointerId)) return;
    lastTouchTimestamp = performance.now();
    ev.preventDefault();
    ev.stopImmediatePropagation();

    activePointers.delete(ev.pointerId);
    try {
      canvas.releasePointerCapture(ev.pointerId);
    } catch {
      // ignore
    }

    if (twoFingerMode) {
      if (activePointers.size === 0) {
        twoFingerMode = false;
        primaryId = null;
      }
      return;
    }

    if (ev.pointerId !== primaryId) return;
    clearLongPress();

    const endX = movedBeyondSlop ? ev.clientX : startX;
    const endY = movedBeyondSlop ? ev.clientY : startY;

    if (mouseDownSent) {
      dispatchSynthMouse("mousemove", endX, endY, { button: 0, buttons: 1 });
      dispatchSynthPointer("pointermove", endX, endY, { button: 0, buttons: 1 });
      dispatchSynthPointer("pointerup", endX, endY, { button: 0, buttons: 0 });
      mouseDownSent = false;

      if (!cancelled && !longPressFired && !movedBeyondSlop) {
        dispatchSynthMouse("click", endX, endY, { button: 0, buttons: 0 });

        const now = performance.now();
        if (
          now - lastTapTime <= DOUBLE_TAP_MS &&
          Math.hypot(endX - lastTapX, endY - lastTapY) <= DOUBLE_TAP_DIST_PX
        ) {
          dispatchSynthMouse("dblclick", endX, endY, { button: 0, buttons: 0, detail: 2 });
          lastTapTime = 0;
        } else {
          lastTapTime = now;
          lastTapX = endX;
          lastTapY = endY;
        }
      }
    }

    primaryId = null;
  }

  canvas.addEventListener("pointerup", (ev) => finishPointer(ev, false), { capture: true });
  canvas.addEventListener("pointercancel", (ev) => finishPointer(ev, true), { capture: true });
  canvas.addEventListener("lostpointercapture", (ev) => {
    if (activePointers.has(ev.pointerId)) {
      finishPointer(ev, true);
    }
  });

  // Prevent browser default actions from hijacking standard Microsoft Office shortcuts
  // while letting every event continue straight into eframe/egui (never stopPropagation,
  // and never preventDefault on Ctrl+C/X/V so native browser clipboard events fire).
  if (!window.__tyhcoOfficeShortcutsInstalled) {
    window.__tyhcoOfficeShortcutsInstalled = true;
    const GUARDED_MOD_KEYS = new Set([
      "b", // Bold
      "d", // Font / Fill Down / Duplicate Slide (blocks Chrome Bookmark)
      "e", // Center align (blocks Chrome Search bar)
      "f", // Find (blocks Chrome Find)
      "g", // Go To (blocks Chrome Find Next)
      "h", // Replace (blocks Chrome History)
      "i", // Italic
      "j", // Justify (blocks Chrome Downloads)
      "k", // Insert Hyperlink (blocks Chrome Search bar)
      "l", // Align Left (blocks Chrome Address bar)
      "o", // Open
      "p", // Print
      "s", // Save
      "u", // Underline (blocks Chrome View Source)
    ]);
    window.addEventListener(
      "keydown",
      (ev) => {
        const mod = ev.ctrlKey || ev.metaKey;
        const key = (ev.key || "").toLowerCase();
        if (mod && !ev.altKey) {
          // Never block clipboard chords (c/x/v) or DevTools (Ctrl+Shift+I/J/C) or reload (Ctrl+Shift+R)
          if (key === "c" || key === "x" || key === "v") return;
          if (ev.shiftKey && (key === "i" || key === "j" || key === "c" || key === "r")) return;
          if (GUARDED_MOD_KEYS.has(key)) {
            ev.preventDefault();
          }
        } else if (!mod && !ev.altKey && (key === "f1" || key === "f3")) {
          ev.preventDefault();
        }
      },
      { capture: true },
    );
    window.addEventListener(
      "wheel",
      (ev) => {
        if (ev.ctrlKey) {
          ev.preventDefault();
        }
      },
      { capture: true, passive: false },
    );
  }
}
