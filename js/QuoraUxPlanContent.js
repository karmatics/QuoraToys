// ============================================================================
// QuoraToys Chapter 8: Studio UX Redesign — Audit, Proposed Design & Open Questions
// A proposal for review. Nothing in this chapter has been built yet.
// ============================================================================

class QuoraUxPlanContent {

  static getMeta() {
      return {
        kicker: "Living Spec • Steps 1–6 Landed",
        title: "8. Studio UX Redesign: Progress, Resolved Decisions & Next Horizon",
        subtitle: "Intent-driven studio with alpha click-through, click-again layer diving, 1–2000px coverage brush, unified bottom strip, Smart Remove & Recolor, Magic Eye 2, and the upcoming In-Page Browser Extension."
      };
    }

  static manifest() {
      return [
        {
          section: "ux_orientation",
          partLabel: "Chapter 8 • Status",
          title: "Where We Are & the Five Showpiece Flows",
          blocks: [
            { id: "p_ux_status", type: "p" },
            { id: "quote_ux_north_star", type: "quote" },
            { id: "sidebar_ux_showpieces", type: "sidebar", kicker: "Definition of Done", title: "Five Flows (Implemented & Active)" }
          ]
        },
        {
          section: "ux_steps_landed",
          partLabel: "Chapter 8 • Completed Milestones",
          title: "Landed Steps 1–6: Picking, Brush, Intent, Strip, Remove/Recolor & Magic Eye 2",
          blocks: [
            { id: "p_ux_landed_summary", type: "p" },
            { id: "sidebar_ux_step1", type: "sidebar", kicker: "Step 1 • Done", title: "Trust, Click-Through & Undo/Redo" },
            { id: "sidebar_ux_step2", type: "sidebar", kicker: "Step 2 • Done", title: "Grab Anything Without Reordering" },
            { id: "sidebar_ux_step3", type: "sidebar", kicker: "Step 3 • Done", title: "Soft Brush (1–2000px, Max-Blend, Edge View)" },
            { id: "sidebar_ux_surface", type: "sidebar", kicker: "Step 4 • Done", title: "Intent Pointer, KeyRouter & One Strip" },
            { id: "sidebar_ux_remove", type: "sidebar", kicker: "Step 5 • Done", title: "Smart Remove & Shading-Preserving Recolor" },
            { id: "sidebar_ux_step6", type: "sidebar", kicker: "Step 6 • Done", title: "Magic Eye 2 Studio Dialog & 4× Worker" }
          ]
        },
        {
          section: "ux_remaining",
          partLabel: "Chapter 8 • Active & Next",
          title: "Steps 7–9: Touch/Autosave, Consolidation & Browser Extension Mode",
          blocks: [
            { id: "p_ux_step7", type: "p" },
            { id: "p_ux_step8", type: "p" },
            { id: "p_ux_step9_extension", type: "p" },
            { id: "sidebar_ux_extension_plan", type: "sidebar", kicker: "Step 9 • Next Horizon", title: "In-Page Chrome & Firefox Extension Architecture" }
          ]
        },
        {
          section: "ux_decisions",
          partLabel: "Chapter 8 • Decisions",
          title: "Resolved Defaults & Open Extension Questions",
          blocks: [
            { id: "p_ux_questions_intro", type: "p" },
            { id: "sidebar_ux_resolved_decisions", type: "sidebar", kicker: "Resolved", title: "Design Decisions Baked Into the Studio" },
            { id: "sidebar_ux_extension_questions", type: "sidebar", kicker: "For Review", title: "Questions for the In-Page Browser Extension" }
          ]
        }
      ];
    }
  static _b(...lines) {
    return lines.join("\n");
  }

  // ───────────────────────── Orientation ─────────────────────────

  static p_ux_status() {
        return [
          "**Steps 1–6 and Step 8 are now complete.** `QuoraMinimalStudio` has been modularized into four focused runtime files (`QuoraMinimalStudio.js`, `MinimalStudioMatting.js`, `MinimalStudioVector.js`, and `MinimalStudioLayersExport.js` + `StereogramEngine.js`), and the 15 superseded legacy studio files (`QuoraAnnotationComponent`, its managers, `QuoraControlPanel`, and `QuoraCleanStudioDialog`) have been retired.",
          "Remaining roadmap items are **Step 7** (unified Pointer Events, smart trackpad two-finger pan vs. pinch-zoom, and IndexedDB session autosave) and **Step 9** (running the studio directly inside Quora and any webpage as a Chrome/Firefox extension)."
        ];
      }
  static quote_ux_north_star() {
    return [
      "Drop a photo. Do something astonishing in three gestures. Never click a mode button."
    ];
  }

  static sidebar_ux_showpieces() {
    return [
      QuoraUxPlanContent._b(
        "Each flow has a gesture budget and a keyboard path, and must be undoable at every step:",
        "• **1. Remove a background.** Drop a photo → press R (or click the Remove chip) → click the background. Three gestures. Then brush the rough edges.",
        "• **2. Change a color.** Drop a car or fashion photo → double-click the paint → drag in the color picker that blooms under the cursor. Two gestures, and the highlights stay on the car.",
        "• **3. Make a Magic Eye.** Drop a photo → Remove it (or paint a depth map) → press M → choose a palette → Save. The noise condensing into blobs is the hero animation.",
        "• **4. Compose.** Drag a cutout over a new backdrop, then grab any buried layer — without ever reordering anything. Add an arrow and a note by dragging and typing.",
        "• **5. Touch up.** Hold B, hold Ctrl to flip erase and restore, zoom in between the hairs, or zoom out and dissolve a whole rough edge with one huge soft stroke."
      )
    ];
  }

  static sidebar_ux_principles() {
    return [
      QuoraUxPlanContent._b(
        "1. **The cursor tells the truth.** Before you press, the cursor shape and a hover outline say what a drag will do.",
        "2. **Verbs, not tools.** Remove, Recolor, Brush, Draw, Magic Eye. Jargon such as Garbage Mask, Pair, Hue → Alpha and Stereogram becomes plain words.",
        "3. **Hold to borrow, tap to keep.** Holding a key gives you a verb until you let go; a tap latches it. No toolbar round trips.",
        "4. **Nothing is destructive.** Every gesture is one undo step, and Revert is itself undoable.",
        "5. **One surface.** A single contextual strip replaces the popover zoo.",
        "6. **Always live.** Previews follow the pointer at full frame rate on a proxy; full quality lands when you pause.",
        "7. **Training wheels that teach.** Every chip shows its key; experts never need the chips.",
        "8. **Picking never changes the picture.** Selecting or moving something never reorders the stack."
      )
    ];
  }

  // ───────────────────────── Audit ─────────────────────────

  static p_ux_audit_intro() {
    return [
      "Three complete studios share one idea. `QuoraMinimalStudio` is the new default and owns its own model (plates, annotations, `zOrder`, masks, history). `QuoraAnnotationComponent` (the legacy studio) with `QuoraControlPanel`, the Key-In Matrix HUD and eight manager classes does much of the same with a different model and different keys. `QuoraCleanStudioDialog` rides on `StudioEngine`, which neither of the others uses. Add Spot-the-Difference and AlphaChannelMagic as separate window-based apps and the user meets four interaction styles inside one product.",
      "The findings below are things I can point at in the source, not impressions. Several explain symptoms you described directly; the first one very probably explains why buried graphics cannot be grabbed."
    ];
  }

  static sidebar_ux_defects() {
    return [
      QuoraUxPlanContent._b(
        "• **Click-through is silently broken.** `_isPlateOpaqueAt` rejects points where the y coordinate exceeds `plate.height` instead of `plate.y + plate.height`. Any image placed lower on the stage than it is tall is never treated as opaque, so the alpha-aware picking falls back to “topmost rectangle wins” and a transparent cutout on top blocks everything behind it. It is a one-line fix and probably the main cause of “I can't grab things that aren't on top.”",
        "• **Everything re-renders on every mouse move.** Dragging, resizing, panning and wheel-zooming all call `_renderAll`, which clears the stage and rebuilds it, and `_makeMediaElement` copies each full-size canvas every time. Cost scales with pixel count rather than with what changed, which produces jank, flicker and lost hover states on large photos.",
        "• **Undo exists but cannot be trusted.** `QuoraMinimalStudio` keeps 30 snapshots with Ctrl+Z and no redo. Each brush stroke retains at least one full-resolution canvas, so a 12-megapixel image costs roughly 48 MB per step. The Undo button sits in the top bar, says nothing about what it will undo, and lives far from the Revert button that wipes the image back to its original. Crop overwrites `originalImg`, so even Revert cannot recover uncropped pixels.",
        "• **No redo anywhere in the default studio**, and the legacy undo only pops the last annotation.",
        "• **Wheel always zooms.** On a laptop trackpad two-finger scrolling should pan; here it zooms, and horizontal scroll is ignored.",
        "• **Mouse events only.** No Pointer Events, no touch, no pen pressure. A wide audience arrives on iPads.",
        "• **Hover gives no preview.** The Select tool changes the cursor but never outlines what a press will take, so you cannot tell what you are about to grab.",
        "• **Glow regressed.** The Minimal studio hard-codes its neon glow (blur 6, filter region from minus 4000 to 8000 pixels) and exposes none of the glow, intensity or backdrop controls the legacy tuner had. The oversized filter region is also expensive.",
        "• **The soft brush produces its own artifacts.** Size is capped at 180 stage pixels, feather eats into the size so a soft brush has a tiny core, each dab is a destination-out radial gradient with a kink at its 0.5 stop, and dabs accumulate along the stroke so 40 percent strength reaches 100 percent when you scrub. Those are the hard-edged, weird results you see when attempting a big soft touch-up.",
        "• **Dead and duplicate code.** `_handleSecondBgButtonClick` and `_openSecondBgPopover` (replaced by the Pair popover), `_applyGarbageMask` and `_rebuildColorMaskPreview` (they read `maskSettings`, `_preMaskImg` and `gm.data`, which no longer exist), a static `_openStereogramPopover` inside `QuoraMinimalStudio` that duplicates `StereogramEngine.openPopover` and refers to mode names that were removed, and a typo in `_loadFileAsPlate` that passes `worldX` where the y origin belongs.",
        "• **Documented but missing.** Hold-H self-annotating help is described in Chapter 1 but is not wired into either studio in the bundle."
      )
    ];
  }

  static sidebar_ux_redundancy() {
    return [
      QuoraUxPlanContent._b(
        "• **Nineteen controls in the top bar:** three tools, Add, Paste, Undo, Zoom, Alpha with its caret, Color, Layers, Shadow, Crop, export scale, Copy PNG, Save, Spot Diff, Legacy and Docs.",
        "• **Up to seventeen buttons on one image's header pill:** four reorder buttons, backdrop color and its clear, Pair / Mask, Mask with its eye, Hue → Alpha, Soft Brush, Magic Eye, Crop, Clone, Revert, Copy, Delete. Around them sit at least a dozen distinct floating surfaces (popovers, docks, HUD pills, loupe, reticle, menus), each positioned and dismissed by its own code.",
        "• **Seven doors into one room.** Pixels can be made transparent by the two-background knockout, Hue → Alpha, the soft brush, the Draw tool's Transparency target, the To Alpha curve stamp, the garbage-mask path, and the AlphaChannelMagic matte.",
        "• **Five routes to add a picture** (Add button, Paste button, Ctrl+V, drag a file, drag from a browser tab) plus three demo buttons on the empty state.",
        "• **Five ways to change stacking order:** the header pill, the Draw bar, the Layers dock, the right-click menu, and Ctrl with the bracket keys.",
        "• **Same word, different meaning.** Two things called Crop (export frame in the top bar, image crop on the pill). Two Copy buttons (selected image without ink versus the whole composite). The wand icon means Key BG in the legacy studio and Pair / Mask in the new one.",
        "• **Jargon a general audience will not decode:** Garbage Mask, Pair, Hue → Alpha, Dual-BG, Closed-Form Matte, Stereogram.",
        "• **Three preference stores and two vocabularies:** `quoratoys_prefs_v1`, `quoratoys_minimal_prefs_v1` and the HUD and panel keys; arrow ends are tip and tail in one studio, start and end in the other."
      )
    ];
  }

  static sidebar_ux_modes() {
    return [
      QuoraUxPlanContent._b(
        "The studio decides what a press means from these independent flags: `activeTool`, `_pickMode` with `_pickPlateId`, `_huePickPlateId`, `_brushPlateId`, `_stereogramPlateId`, `_maskOverlayPlateId`, `_isDrawingExportCrop`, `_activePlateCropCleanup`, `moveWholeCurveMode`, `_isSpaceDown` and `_activePopover`.",
        "• One function, `_closePopover`, doubles as the global “exit every mode” switch and is called from a dozen-plus places, each expecting slightly different side effects. This is where “moving things to the top messes things up” style bugs breed.",
        "• **Key collisions:** D is Draw here but Clone in the legacy image deck; C is Cusp while Ctrl+C is Copy; R is Reset Knot; M toggles move-whole; the bracket keys mean brush size, stroke width or stacking order depending on hidden state; Tab means next knot only when a curve happens to be selected; Shift draws straight lines, cycles picks, toggles knot selection and frees aspect on resize depending on context.",
        "• **Five separate key handlers** (Minimal studio, legacy studio, gesture machine, control panel, Clean dialog) with no shared registry, so nothing can detect a collision and no cheat sheet can be generated."
      )
    ];
  }

  // ───────────────────────── Step 1 ─────────────────────────

  static p_ux_step1() {
    return [
      "The studio has to feel solid before it gets any smarter. This step adds no new features. It makes the existing ones behave, and it makes every later step cheaper.",
      "The user-visible result: grabbing is predictable, dragging a 12-megapixel photo costs the same as dragging a thumbnail, and Ctrl+Z always does exactly what you expect — twenty steps back, twenty steps forward, pixel-identical."
    ];
  }

  static sidebar_ux_step1() {
      return [
        QuoraUxPlanContent._b(
          "✅ **Landed in `QuoraMinimalStudio`:**",
          "• Fixed `_isPlateOpaqueAt` (`plate.y + plate.height`) so transparent cutouts click through reliably anywhere on canvas.",
          "• In-place DOM transform updates (`_syncPlateBoxGeometry`, `_applyTransform`) during drag, resize, and pan — zero per-frame canvas cloning.",
          "• Full **Undo & Redo** (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`) with action names in button tooltips, non-destructive Crop (`initialOriginalImg`), and undoable **↺ Original** revert.",
          "• Live hover outline (`hoverLayer`) + `QuoraMinimalStudio.runStageSelfTest()`."
        )
      ];
    }
  // ───────────────────────── Step 2 ─────────────────────────

  static p_ux_step2() {
    return [
      "Two ideas are tangled together today: where something sits in the stack, and whether you can pick it. When you have to raise a buried photo to grab it, you change the picture — it now covers arrows, glows and other cutouts — so “moving them to the top messes things up.” The cure is to separate the two concerns completely: **picking never changes the picture.**",
      "Several small mechanisms, each solving a different failure, add up to the feeling that everything is simply grabbable."
    ];
  }

  static sidebar_ux_step2() {
      return [
        QuoraUxPlanContent._b(
          "✅ **Landed in `QuoraMinimalStudio`:**",
          "• **Two-Tier Stacking:** Untucked Ink (curves/text) stays above images by default; annotations can still be tucked behind a subject via Layers.",
          "• **Click Again to Dive:** Repeated clean clicks on overlapping opaque items cycle through every layer beneath the pointer; dragging moves whichever layer is currently selected.",
          "• **Lift and Return:** Dragging a buried plate lifts it visually while moving and returns it to its depth on drop (`F` or **📌 Keep forward** promotes it).",
          "• **X-Ray Peek (Hold `G`)** dims overlying plates to 18% so you can click straight through; **Depth Fan** is available from the right-click stack menu; **`Shift+L`** toggles Layers."
        )
      ];
    }
  // ───────────────────────── Step 3 ─────────────────────────

  static p_ux_step3() {
    return [
      "The soft brush becomes the universal finger for pixels. It erases and restores alpha, smooths hard edges, defringes halos, paints the Protect mask and paints depth for Magic Eye. It is the tool you reach for after every automatic operation, so it must be fast, huge or tiny on demand, and reversible one stroke at a time.",
      "Your requirements, restated: hold Control to flip between erase and restore for quick fixes; a size range from a few pixels (between hairs) up to very large, with real blur, so rough edges can be dissolved in one pass; and an undo for the last step."
    ];
  }

  static sidebar_ux_step3() {
      return [
        QuoraUxPlanContent._b(
          "✅ **Landed in `QuoraMinimalStudio`:**",
          "• **Logarithmic Screen-Pixel Size (`1px–2000px`):** Zoom in to work between hairs, zoom out for wide soft sweeps (`[` / `]` step by ~16%).",
          "• **True External Cosine-Bell Feather (`0%–400%`):** Smooth falloff outside the core with zero 0.5-stop gradient kink.",
          "• **Max-Blend Coverage Buffer:** Scrubbing at 40% strength stays at 40% (optional **Flow** toggle for build-up), rendered on a fast `<=900px` proxy and committed at full native resolution.",
          "• **Hold `Ctrl`/`Cmd` to Invert** (Erase ↔ Restore or Protect ↔ Unprotect, with macOS Ctrl-click menu suppression), **Hold `Alt` for Smooth** (alpha-only blur), **Defringe** flavor, **`Shift+Click`** straight lines, and **`\\`** Edge-View cycle."
        )
      ];
    }
  // ───────────────────────── Step 4 ─────────────────────────

  static p_ux_step4_intent() {
    return [
      "This is the heart of the redesign. Instead of switching between Select, Draw and Text tools, the studio resolves what you mean from what is under the pointer at the moment of press and from what you are holding, and it shows its answer before you press: the cursor, a hover outline and a one-word hint (“Bend”, “Slide”, “Draw”) tell you what a drag will do. The modes still exist; you just never have to go and set them.",
      "The one genuinely new idea is **roles**. An image is either paper or an object. Paper is a surface you write on; an object is something you move. Dragging an object slides it; dragging paper draws a curve with the kinetic tether. That keeps the original promise of the product — drag anywhere on a photo to draw an arrow — while making collages work: a cutout moves like a sticker and the photo behind it stays put. Alt swaps whatever the default would be."
    ];
  }

  static sidebar_ux_press_table() {
    return [
      QuoraUxPlanContent._b(
        "• **On a handle** (knot, tangent ray, midpoint dot, corner grip): grab that handle.",
        "• **On a curve line:** drag bends it like a rubber wire; Alt-drag moves the whole curve with its text; a click selects it (a click on its Note box starts typing).",
        "• **On text:** drag moves it; click edits it.",
        "• **On an object image** (any image with transparency, any image smaller than the paper, anything you pinned as an object): drag slides it; click selects it.",
        "• **On paper** (the lowest, largest, fully opaque image, or any image you pinned) **or on bare canvas:** drag draws a curve; Alt-drag slides the paper.",
        "• **With a brush verb latched or its key held:** drag paints on the image under the pointer.",
        "• **Space or middle button, anywhere:** pan. Trackpad two-finger scroll pans; pinch and mouse wheel zoom (the device is detected from wheel deltas).",
        "• **Roles are automatic and visible:** a small badge on hover (“Object” or “Paper”) with a pin to flip it. Alt always means “the other thing.”",
        "**Open question:** Q1 (are auto roles right, or do you prefer a visible mode, a grip rim, or hold-to-grab?)."
      )
    ];
  }

  static p_ux_step4_keys() {
    return [
      "Keystrokes are the second half of “no clicking mode buttons.” The rule is **hold to borrow, tap to keep**: holding a verb key gives you that verb until you release it (hold B, paint, release, and you are back where you were), while a quick tap latches it until you tap again or press Esc. Modifiers are adverbs: Ctrl inverts, Alt swaps or smooths, Shift constrains.",
      "Hierarchy gets the same treatment. **Enter dives in and Esc climbs out:** canvas, then item, then its parts (a curve's knots, an image's effect handles, a text's characters). Tab and Shift+Tab walk siblings at the current level. That is also the complete keyboard-only path, and it replaces Tab meaning “next knot” only when a curve happens to be selected."
    ];
  }

  static sidebar_ux_keymap() {
    return [
      QuoraUxPlanContent._b(
        "• **Verbs:** D draw (hold D to draw over an object without Alt) · B brush · T text · R remove · C color of whatever is selected or under the cursor · M Magic Eye · E edit frame (crop an image, or set the export frame when nothing is selected — one rectangle gesture, one concept) · V returns to the default Predictive Pointer.",
        "• **Curve verbs:** A arrowhead · L loop · X flip ends · S straighten · **K corner** (was C) · **0 reset knot** (was R, and digits enter exact values whenever a slider is active) · plus adds a knot · Delete removes the knot under the cursor.",
        "• **Views:** Space hand · G X-ray · Shift+L layers rail · backslash edge-view cycle · H hold for self-annotating help.",
        "• **Standard keys keep their standard meaning:** Ctrl+Z undo · Ctrl+Shift+Z redo · Ctrl+D duplicate (was D in the legacy deck) · Ctrl+C copy the export frame, Ctrl+Shift+C copy only the selection · Delete removes · arrow keys nudge, Shift for ten pixels.",
        "• **Navigation:** Tab and Shift+Tab siblings · Enter dive · Esc climbs, then unlatches, then deselects · slash or Ctrl+K opens the command bar.",
        "• **Adjusting:** bracket keys step the armed size; Shift with the bracket keys steps feather or stroke width, depending on what is armed.",
        "• **Collisions removed:** C is no longer Cusp, R is no longer Reset, D is no longer Clone, M no longer toggles move-whole (Alt-drag covers it), P no longer opens a panel, Shift never drills, and the bracket keys never mean three things at once.",
        "**Open questions:** Q2 (hold-or-tap), Q3 (these reassignments and the Shift and Alt meanings)."
      )
    ];
  }

  static p_ux_step4_router() {
    return [
      "**One router replaces five key handlers** (Minimal studio, legacy studio, gesture machine, control panel and Clean dialog). Commands are declared once with an id, label, keys, a `when` condition, a hold-or-tap behavior, an undo label and a run function. The router resolves a key through scopes in order — text being edited, armed verb, selection type, canvas, global — and the first match wins. Registration detects collisions and prints them, so the C, D and R problems could never have shipped.",
      "`StudioEngine.registerCommand` already has id, label, shortcut, category and execute, so it is the seed; the plan extends it rather than inventing a second registry. The shared `KeyCommandHandler` is the part I could not see. Aardvark pauses it while inspecting, so it must remain the low-level event source (or be replaced behind the same pause interface). I need that file before committing to wrap or replace it.",
      "What makes it smart rather than merely tidy: **context** (the same key does the natural thing for whatever is selected or hovered); **hints on demand** (after a short hover or hold, a ribbon shows only the keys valid right now — over a curve it shows A, X, L, K; over a cutout it shows B, R, C, M); **generated documentation** (the cheat sheet, chip tooltips and command bar all come from the registry, replacing the hand-written Key-In Matrix list); **type-ahead** (typing a letter with nothing focused opens the command bar prefilled); and **numeric key-in** (with a slider active, typing 40 sets it to 40, in the spirit of AccuDraw's cursor-side key-in)."
    ];
  }

  static p_ux_step4_surface() {
    return [
      "The per-image header pill, the Draw bar, the popovers and the pick HUD collapse into **one contextual strip**. It shows verb chips for whatever is selected, each labeled with its key. Pressing a chip, or its key, arms that verb and the strip morphs into that verb's one or two controls (a primary slider, a swatch, a segment) with Done. No popovers: Hue, Brush, Mask, Pair and Magic Eye all become strip states.",
      "What stays as direct manipulation on the canvas: the color-picker bloom at the cursor (the ring and triangle you already built), the color loupe, the brush ring, handles and grips. The top bar shrinks to Add, Undo and Redo, Zoom, Backdrop, Copy, Save and a More menu; Spot Diff, Legacy, Docs, Shadow and export scale move to More and the command bar."
    ];
  }

  static sidebar_ux_surface() {
      return [
        QuoraUxPlanContent._b(
          "✅ **Landed in `StudioKeyRouter` + `QuoraMinimalStudio`:**",
          "• **Intent Pointer:** Auto-classifies cutouts/smaller images as **Object** (drag slides) and the base opaque photo/bare canvas as **Paper** (drag draws kinetic curves), with a 1-click **📄 Paper / 🧩 Object** toggle chip and `Alt` swap.",
          "• **Declarative `StudioKeyRouter`:** Collision-checked key map respecting `KeyCommandHandler.isPaused` & editable inputs, **Hold-to-borrow / Tap-to-keep** (`D`, `B`, `G` at 200ms), and **`/` / `Ctrl+K` Command Bar**.",
          "• **One Surface:** Slim top bar (`⋯ More ▾`), compact 5-item image badge, and one bottom contextual strip hosting Brush, Remove, Recolor, and Curve/Text controls."
        )
      ];
    }
  // ───────────────────────── Step 5 ─────────────────────────

  static p_ux_step5() {
    return [
      "Seven doors into one room become two plain verbs. **Remove** makes things transparent. **Recolor** changes a color and keeps the shading. Both start from the same idea: click the thing you mean. The engines you already built stay — two-background difference, hue-to-alpha, chroma unmixing, soft matte — but they hide behind intent detection and plain words.",
      "One honest note on Recolor. Judging from the arithmetic in `_applyHueToAlpha`, changing color today is the hue-to-alpha engine with a background fill: the pixel is flattened toward its darkest channel and the chosen color is added back in proportion to how saturated the pixel was. That works nicely on a single saturated subject and may lose detail on a photo with mixed hues. It needs a test set (a red car, a patterned dress, a portrait) before we trust it for the demo, and probably a true luminosity-preserving hue rotation as the main path."
    ];
  }

  static sidebar_ux_remove() {
      return [
        QuoraUxPlanContent._b(
          "✅ **Landed in `QuoraMinimalStudio`:**",
          "• **Smart Remove (`R`):** Auto-chooses **Connected Color-to-Alpha** (BFS flood-fill with edge color unmixing so interior eyes/highlights stay protected) for neutrals, or **Hue-to-Alpha** for vivid backdrops, plus **⚡ Auto Corners** with mixed-corner guard.",
          "• **True Shading-Preserving Recolor (`C` or Double-Click Photo Paint):** Shifts hue/saturation while leaving neutral specular highlights and dark shadows intact, opening `ColorPicker` right at the pointer.",
          "• Both respect **Protect Mask** (`B`) and live in the unified bottom strip with single-step slider undo."
        )
      ];
    }
  static sidebar_ux_recolor() {
    return [
      QuoraUxPlanContent._b(
        "1. **Double-click a colored region** of a photo (or press C while hovering). The ring and triangle picker blooms at the pointer. The region's hue becomes From; dragging in the picker sets To; the shift is live and preserves highlights and shadows, so a red car becomes teal with its gloss intact.",
        "2. **Wheel while it is open** widens or narrows the range; clicking the picker's background re-picks From.",
        "3. **Scope it** with the Protect brush (Ctrl-brush) around windows and tires, or a quick lasso.",
        "4. **Same engines, honest names.** Garbage Mask becomes Protect; Pair / Mask folds into Remove; Hue → Alpha becomes Remove by color; Stereogram becomes Magic Eye; Closed-Form Matte becomes Refine edges."
      )
    ];
  }

  static sidebar_ux_clickwhat() {
    return [
      QuoraUxPlanContent._b(
        "• A color in a photo → Recolor (double-click) or Remove (press R, click).",
        "• A curve → its color picker (C), arrow style and width, all in the strip.",
        "• Text → font, size and frame in the strip; double-click edits the words.",
        "• An arrowhead → cycle swept, architectural, dot.",
        "• A cutout's edge → Refine edges and the touch-up brush.",
        "• The backdrop → backdrop color or alpha grid.",
        "• **Live preview on the GPU.** Alpha and recolor run as fragment shaders so sliders hold frame rate on large photos; the CPU path remains for export and as a fallback.",
        "**Open questions:** Q5 (algorithmic only, or an optional on-device cutout model), Q9 (double-click meanings)."
      )
    ];
  }

  // ───────────────────────── Step 6 ─────────────────────────

  static p_ux_step6() {
    return [
      "`StereogramEngine` treats brightness as depth, builds per-row equivalence chains at whole-pixel separations (`Math.round(maxSep - z * depthPop)`), gives each chain one of three or seven fixed colors, runs clustering passes to turn static into blobs, then paints the seams white. That explains what you are seeing: stair-stepped depth edges from integer shifts, a fixed rainbow, seams that are always white, and a photo that needs a depth map before it means anything.",
      "The redesign has to deliver the sentence in your demo: Magic Eye art **from a photo**. That means the depth map becomes a first-class choice instead of an accident of brightness."
    ];
  }

  static sidebar_ux_step6() {
      return [
        QuoraUxPlanContent._b(
          "✅ **Landed in `StereogramEngine` + `QuoraMinimalStudio`:**",
          "• **Dedicated Magic Eye Studio Dialog (`M`):** Movable right-docked `UITools` dialog with live Draft preview + background Web Worker **4× horizontal supersampled Final** pass.",
          "• **Depth Sources:** Photo Brightness (`luma`) and **Cutout 3D Relief** (`alpha` 2-pass distance transform inflating cutouts into smooth domes), Depth Smoothing (`0–8px`), and **👀 Look Through / Cross Eyes** toggle.",
          "• **Full Color & Seam Control:** Editable individual palette chips via `ColorPicker` (+ add, right-click remove, `🎲 Palette` randomizer, starter presets), **Custom Seam Color**, **Seam Style** (`Auto`, `White`, `Black`, `Custom`, `Transparent Holes`, `None`), Seam Strength, Eye Spacing (`48–240px`), Cluster Size (`0–10px`), Passes (`0–30`), `▶ Watch`, `🎲 Seed`, and UI-only **● ● Guide Dots**."
        )
      ];
    }
  // ───────────────────────── Step 7 ─────────────────────────

  static p_ux_step7() {
      return [
        "**Step 7 (In Progress — `StudioSessionStore` & Pointer/Touch Ergonomics):** Unifies all viewport, curve, knot, tangent, and brush interactions on `PointerEvents` (`_trackPointerDrag`) with stylus pressure, 2-finger pinch zoom/pan, 2-finger tap Undo, 3-finger tap Redo, smart trackpad pan vs. mouse wheel zoom, and automatic local **IndexedDB** session autosave + `.json` project export/import."
      ];
    }
  static sidebar_ux_step7() {
    return [
      QuoraUxPlanContent._b(
        "• **After a drop, ask a better question.** Instead of a header pill with seventeen buttons, five chips appear attached to the image: Remove · Recolor · Magic Eye · Draw · Touch up, each with its key. Hovering plays a two-second micro-demo; a small “Try on a sample” under each reuses the demo generators you already have (`_loadTwoBackgroundDemo`, `_loadHueDemo`, `_loadMagicEyeDemo`). After the first action the chips settle into the strip.",
        "• **Bundled samples** chosen for the showpiece flows: a car, a portrait with hair, a product on white, a depth-map shape.",
        "• **Dynamics with purpose.** Springs for Lift and Return, 150 to 200 ms morphs for the strip, handles that breathe, previews that follow the pointer. All of it respects the reduced-motion setting.",
        "• **Pointer Events everywhere,** with pointer capture, so mouse, touch and pen share one path. Pen pressure drives brush size and opacity.",
        "• **Touch has no keyboard,** so quasimodes get thumb-zone latches (Invert, Smooth, Protect); a two-finger tap undoes and a three-finger tap redoes.",
        "• **Plain words and full keyboard access:** jargon-free labels, visible focus rings, names for every chip, and the Enter and Esc hierarchy as the keyboard path.",
        "• **Kind failures.** If clipboard permission is denied, show a one-line fix and the drag-and-drop alternative instead of a toast that disappears.",
        "• **Performance budget:** first interaction under 200 ms, slider drags at 50 fps or better on a 12-megapixel image via a proxy, history memory capped by tiles.",
        "• **Local by default.** State plainly that images never leave the machine.",
        "**Open questions:** Q13 (is touch in scope for the demo build?), Q14 (autosave and project files)."
      )
    ];
  }

  // ───────────────────────── Step 8 ─────────────────────────

  static p_ux_step8() {
        return [
          "**Step 8 (Done — Modularization & Legacy Retirement):** Split `QuoraMinimalStudio` into `QuoraMinimalStudio.js` (~360 lines), `MinimalStudioMatting.js`, `MinimalStudioVector.js`, `MinimalStudioLayersExport.js`, and `StereogramEngine.js`; moved `.qms-*` styles into `basicsWithDialogBox.css`; and retired all 15 duplicate legacy studio files (`QuoraAnnotationComponent`, its managers, `QuoraControlPanel`, `QuoraCleanStudioDialog`, `StudioEngine`, `StudioSvgRenderer`)."
        ];
      }

  static sidebar_ux_step8() {
        return [
          QuoraUxPlanContent._b(
            "✅ **Completed Architecture Cleanup:**",
            "• `QuoraMinimalStudio.js` (~360 lines): Viewport, pan/zoom, plate lifecycle, history, and `StudioKeyRouter`.",
            "• `MinimalStudioMatting.js`: Dual-BG knockout (per-channel straight-alpha un-premultiply), connected Remove, shading-preserving Recolor, live Garbage/Protect Mask, and soft brush.",
            "• `MinimalStudioVector.js`: Kinetic drawstring curves, counterfactual tangency indexing (`UpdateControlPoints`), live inline text sync, and SVG band rendering.",
            "• `MinimalStudioLayersExport.js`: Z-order, Layers Rail, X-Ray Peek, Depth Fan, export crop, and PNG export.",
            "• **Retired:** Removed the 15 legacy studio files (`QuoraAnnotationComponent`, `QuoraCleanStudioDialog`, `QuoraControlPanel`, etc.) and updated `QuoraToysApp`, `QuoraToys`, and `QuoraToysContent`."
          )
        ];
      }
  // ───────────────────────── Questions ─────────────────────────

  static p_ux_questions_intro() {
      return [
        "The original Q1–Q16 design questions have been resolved using the studio defaults and your feedback. Below is the locked decision log, followed by the few UX questions specific to running inside Quora and other webpages as a Chrome/Firefox extension."
      ];
    }
  static sidebar_ux_q_philosophy() {
    return [
      QuoraUxPlanContent._b(
        "1. **What does a plain drag do on a photo?** Proposed: auto roles (objects grab, paper writes, Alt swaps) with a visible Object / Paper badge. Alternatives: keep an explicit Select and Draw toggle; slide by the edge rim and draw in the interior; or hold 250 ms to grab and drag immediately to draw. *Default: auto roles.*",
        "2. **Hold to borrow, tap to keep.** Is it intuitive, or will accidental taps latch modes and confuse people? Proposed threshold 200 ms; Esc always unlatches. *Default: yes, with a visible latched-verb chip.*",
        "3. **Key reassignments.** C becomes Color (cusp moves to K), R becomes Remove (reset knot moves to 0), D stays Draw (clone becomes Ctrl+D), M stops toggling move-whole, Shift only constrains or adds to selection and never drills, Alt means swap or smooth. *Default: all of them.*",
        "4. **Two-tier stacking.** Ink above images by default with a deliberate tuck-behind gesture, instead of today's single flat list where an arrow can vanish when you raise a photo. *Default: two tiers.*"
      )
    ];
  }

  static sidebar_ux_q_scope() {
    return [
      QuoraUxPlanContent._b(
        "5. **On-device models.** Auto cutout and Auto depth would make the demos dazzling but add a download (tens of megabytes, once, running locally) and a model-license question. *Default: purely algorithmic now; ML as an opt-in later.*",
        "6. **Magic Eye Final tier.** True anti-aliased shifting blends colors at the edges between shifted regions. Keep the palette pure in the interior and anti-alias only the seams, or accept blended edges for the smoothest depth? *Default: hybrid (pure interior, anti-aliased seams).*",
        "7. **Power move for deep piles.** Depth fan (Alt-press), X-ray (hold G), or both? *Default: build click-again and Lift and Return first, then let you try the fan and X-ray.*",
        "8. **Ctrl on a Mac.** Ctrl-click is a right click on macOS. We suppress the context menu while a brush is armed. Do you accept Cmd as an alias for invert, and Alt (Option) as the momentary Smooth key? *Default: yes to both.*",
        "9. **Double-click meanings.** On a colored photo region: Recolor. On text: edit the words. On bare canvas: new text (as the legacy studio does). On a curve: its color picker. Any collision you dislike? *Default: as listed.*"
      )
    ];
  }

  static sidebar_ux_q_housekeeping() {
    return [
      QuoraUxPlanContent._b(
        "10. **Retire the legacy studio** once the parity list passes, and fold Spot-the-Difference into the studio as a Compare verb? *Default: retire legacy; fold Spot-Diff.*",
        "11. **“Invisible” seam.** Do you mean no seam at all, a transparent seam (holes), or a seam colored like its neighbor? *Default: offer None, Transparent and Auto.*",
        "12. **“The glow.”** When you described hard-edged glow and artifacts, did you mean the leftover halo along a cutout after background removal, or the neon glow on annotations? *Default: halo (Smooth, Defringe and the edge-view cycle) now, plus restoring the neon glow controls to the Minimal studio, which is cheap.*",
        "13. **Touch and pen** in scope for the demo build? *Default: migrate to Pointer Events now (cheap), thumb-zone latches later.*",
        "14. **Autosave and project files.** Local-only session restore in IndexedDB plus save and open of project JSON, with a visible “Forget everything” button. *Default: yes.*",
        "15. **Brush units and gesture.** Size in screen pixels (proposed) versus image pixels, and a drag-to-resize gesture (candidates: hold B and drag with the right mouse button, or a modifier-drag like Photoshop's). *Default: screen pixels; bracket keys only until you pick a gesture.*",
        "16. **KeyCommandHandler.** Please include its source in the next bundle, and tell me whether the new router should wrap it or replace it. *Default: wrap it, keeping its pause interface for Aardvark.*"
      )
    ];
  }

  // ───────────────────────── Sequencing ─────────────────────────

  static p_ux_sequence() {
    return [
      "The order follows your pain: first stop fighting the pile and losing work, then fix the brush, then restructure around intent, and only then build the showpieces on the new spine. Magic Eye 2 and Remove are largely self-contained and can start earlier if a demo date demands it."
    ];
  }

  static sidebar_ux_sequence() {
    return [
      QuoraUxPlanContent._b(
        "• **Phase A — Pain relief:** Step 1 (medium); Step 2 up to click-again and Lift and Return (medium); Step 3 core — Ctrl-invert, size range, feather, coverage-buffer opacity (medium). The first patch can ship in minutes: the one-line `_isPlateOpaqueAt` bounds fix.",
        "• **Phase B — Spine:** Step 4 (large) and Step 8 (large). Build the KeyRouter and IntentResolver first, behind the existing buttons, so nothing breaks while they take over.",
        "• **Phase C — Showpieces:** Step 5 (large), Step 6 (large), Step 7 (medium).",
        "• **Dependencies:** Step 3's per-stroke undo needs Step 1's tile history. Step 4's router needs the KeyCommandHandler decision (Q16). Step 5's live preview needs the retained-mode stage from Step 1. Step 6's Final tier needs the worker plumbing from Step 8's module split.",
        "• **Biggest risks:** hold-or-tap feeling wrong (prototype early with real users); auto roles surprising people (the hover badge is the mitigation); GPU shaders and workers on older Safari (keep CPU fallbacks); scope creep in Step 6.",
        "• **Next session:** if you approve nothing else, approve Phase A and answer Q1, Q3 and Q16. Those three unblock the most."
      )
    ];
  }

  static p_ux_landed_summary() {
      return [
        "Every core editing loop now lives on one calm surface: drop or paste an image, let the **Intent Pointer** decide whether you are sliding an Object cutout or drawing a kinetic curve on Paper (`Alt` swaps anytime), press **`/`** for the live Command Bar, or select an image to use the bottom contextual verb strip (`Remove [R]`, `Recolor [C]`, `Brush [B]`, `Magic Eye [M]`, `Crop [E]`, `Pair/Mask`)."
      ];
    }

  static p_ux_step9_extension() {
      return [
        "**Step 9 (New Horizon — In-Page Chrome & Firefox Extension):** Package the studio so it runs **directly over Quora and any webpage** without leaving the tab. An extension solves cross-origin canvas tainting (`qph.cf2.quoracdn.net`) via background `fetch()`, shares preferences across every site via `chrome.storage.sync`, isolates UI inside a Shadow DOM overlay, and copies finished PNGs straight to the clipboard for instant `Ctrl+V` pasting into Quora answers and comments."
      ];
    }

  static sidebar_ux_extension_plan() {
      return [
        QuoraUxPlanContent._b(
          "• **CORS-Free Pixel Access:** Background Service Worker fetches `<img>` URLs with host permissions so Remove, Recolor, Brush, Magic Eye, and Copy PNG never hit tainted-canvas errors on Quora CDN images.",
          "• **Cross-Site Preferences:** Wrap `localStorage` in a tiny `StudioPrefsStore` adapter that uses `chrome.storage.sync` inside the extension and `localStorage` in web mode.",
          "• **Shadow DOM Isolation:** Mount `QuoraMinimalStudio` inside a ShadowRoot overlay with keyboard event isolation so Quora's CSS and React hotkeys never interfere.",
          "• **1-Click Quora Trigger:** Subtle hover **`✨ Edit`** badge on images >100px (toggleable), context-menu entry, and toolbar icon (plus multi-image pick for Spot-the-Difference)."
        )
      ];
    }

  static sidebar_ux_resolved_decisions() {
      return [
        QuoraUxPlanContent._b(
          "• **Roles & Keys:** Auto Object/Paper roles (`Alt` swaps), Hold-to-borrow / Tap-to-keep verbs (200ms), unified `StudioKeyRouter` (`C`=Color/Recolor, `K`=Cusp, `R`=Remove, `0`=Reset knot, `Ctrl+D`=Clone, `G`=X-Ray, `\\`=Edge View, `/`=`Command Bar`).",
          "• **Stacking & Undo:** Two-tier Image/Ink stacking, Lift-and-Return, non-destructive Crop + undoable Revert, full Undo/Redo (`Ctrl+Z` / `Ctrl+Shift+Z`).",
          "• **Magic Eye:** Dedicated movable `UITools` dialog box, custom per-chip colors, custom seams, 4× supersampled Worker output, no fake empty-state demos."
        )
      ];
    }

  static sidebar_ux_extension_questions() {
      return [
        QuoraUxPlanContent._b(
          "1. **How should the extension announce itself on Quora?** Show a tiny `✨ Edit` pill on hover over images (`>120px`), OR stay 100% invisible until you right-click an image / click the toolbar icon? *(Default: subtle hover pill on Quora, right-click/toolbar icon everywhere else.)*",
          "2. **Copy-and-Close vs. Stay-Open:** When running inside a Quora answer tab, should **📋 Copy PNG** close the overlay automatically so you can immediately `Ctrl+V` into the Quora editor, or stay open with a `Done` button? *(Default: toast `Copied!` + optional `Copy & Close` button.)*",
          "3. **Cross-Site Sync Scope:** Sync style/palette/brush preferences via `chrome.storage.sync` across all sites, while keeping active image sessions local per tab/origin? *(Default: yes — prefs sync globally, images stay private and local.)*"
        )
      ];
    }
}

globalThis.QuoraUxPlanContent = QuoraUxPlanContent;
if (typeof module !== "undefined" && module.exports) module.exports = QuoraUxPlanContent;