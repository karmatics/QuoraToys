// ============================================================================
// QuoraToys: Master Living Architecture & Specification
// ============================================================================

// --- Chapter 0: Spot-The-Difference Studio ---
class QuoraStudioContent {
  static getMeta() {
    return {
      kicker: 'Visual Difference Solvers',
      title: '0. Spot-The-Difference Optical Studio',
      subtitle: 'Superimpose puzzle halves with sub-pixel alignment using 50% Alpha Opacity, Optical Flashing, or Scrolling Zebra Stripes.'
    };
  }

  static manifest() {
    return [
      {
        section: 'studio_interactive',
        partLabel: 'Chapter 0 • Interactive Tool',
        title: 'Spot-The-Difference Comparator',
        blocks: [
          { id: 'comp_studio', type: 'component', component: 'QuoraStudioComponent' }
        ]
      },
      {
        section: 'studio_overview',
        partLabel: 'Chapter 0 • Optical Methodology',
        title: 'Sub-Pixel Superimposition & Visual Motion Reflex',
        blocks: [
          { id: 'p_studio_intro_1', type: 'p' },
          { id: 'p_studio_intro_2', type: 'p' },
          { id: 'sidebar_comparator_features', type: 'sidebar', kicker: 'Optical Modes', title: 'Three Modes of Optical Comparison' }
        ]
      }
    ];
  }

  static p_studio_intro_1() {
      return [
        "Look, let's just admit it: nobody actually enjoys squinting back and forth between two nearly identical cartoon panels for ten minutes. Spot-the-difference puzzles on Quora and social media feeds are engineered to exploit human cognitive blindspots and waste your time.",
        "When you've stared at the screen until your eyes water and your brain refuses to see that fifth microscopic difference, you don't need a lecture on visual psychology—you need a fun, shameless optical cheat code.",
        "QuoraToys is your digital X-ray machine. It takes the side-by-side puzzle, lets you crop either half, and superimposes it right on top of the other with pixel-perfect alignment. You get to solve the puzzle in five seconds, drop your answer in the comments, and get on with your day."
      ];
    }

  static p_studio_intro_2() {
      return [
        "Here's how you can cheat—err, scientifically solve—any puzzle in seconds:",
        "1. **50% Ghost Alpha:** Overlap both halves with transparency. Everything identical turns sharp and solid; any modified pixel immediately doubles or looks fuzzy.",
        "2. **⚡ Optical Flashing (600ms):** Toggles the overlay on and off. The human visual system has an involuntary, hardwired motion reflex. Any difference starts dancing and flickering right in front of your eyes—it's impossible to miss.",
        "3. **▤ Scrolling Zebra Stripes:** Sweeps moving zebra lines across the seam. Subtle line shifts and color variances flutter like a venetian blind.",
        "Once you spot them, click '⭕ Circle Diff', drag a ring around each difference, and export a clean comparison card with twin magnifier lenses."
      ];
    }

  static sidebar_comparator_features() {
      return [
        "The Shameless Shortcut Engine:\n" +
        "• 1-Click Crop: Crop Puzzle B, drag it over Puzzle A, and tap Arrow keys for sub-pixel nudge.\n" +
        "• Optical Flashing: Triggers the biological motion reflex so differences jump right into your vision.\n" +
        "• Circle & Export: Automatically generates side-by-side magnifier lenses comparing before and after, ready to paste into Quora replies."
      ];
    }
}

// --- Chapter 1: Pro Annotation & Kinetic Splines ---
class QuoraAnnotationContent {
  static getMeta() {
    return {
      kicker: 'Universal Graphic Studio',
      title: '1. Pro Annotation, Kinetic Splines & Blockout Paint',
      subtitle: 'Draw smooth cubic Bézier splines with kinetic string-tether, directional concave arrowheads, text balloons, and AI blockout masking.'
    };
  }

  static manifest() {
      return [
        {
          section: 'annotation_studio',
          partLabel: 'Chapter 1 • Live Studio',
          title: 'Interactive Annotation & Vector Canvas',
          blocks: [
            { id: 'comp_annotation', type: 'component', component: 'QuoraAnnotationComponent' }
          ]
        },
        {
          section: 'unified_recon',
          partLabel: 'Chapter 1 • System Evolution',
          title: 'The Unified Hybrid Pen & Ambient Canvas Architecture',
          blocks: [
            { id: 'p_living_plan_update', type: 'p' },
            { id: 'sidebar_living_plan_roadmap', type: 'sidebar', kicker: 'Iteration Plan', title: 'Text, Glow, HUD & Export Architecture' },
            { id: 'p_hybrid_pen_intro', type: 'p' },
            { id: 'sidebar_hybrid_pen_mechanics', type: 'sidebar', kicker: 'Unified Input', title: 'Tether Backup-Erase, Slack Zone & Drawstring' },
            { id: 'p_cusp_plan', type: 'p' },
            { id: 'sidebar_cusp_plan', type: 'sidebar', kicker: 'Next Milestone', title: 'Slack-String Redirection & Persistent Cusp Plan' },
            { id: 'p_pause_clutch_handrest', type: 'p' },
            { id: 'sidebar_pause_clutch', type: 'sidebar', kicker: 'Control Key Clutch', title: 'Resting Hand & String Radius Tuning' },
            { id: 'p_self_annotating_help', type: 'p' },
            { id: 'sidebar_meta_help', type: 'sidebar', kicker: 'Meta-UI', title: 'Interactive Help with Native Vector Annotations' },
            { id: 'p_interview_frontier', type: 'p' },
            { id: 'sidebar_interview_frontier', type: 'sidebar', kicker: 'Active Design Interview', title: 'Where We Are Thinking of Going Next' }
          ]
        },
        {
          section: 'annotation_techniques',
          partLabel: 'Chapter 1 • Mathematical Engine',
          title: 'Kinetic Drag-Lead & On-Curve Knot Relaxation',
          blocks: [
            { id: 'p_annot_intro_1', type: 'p' },
            { id: 'sidebar_annot_features', type: 'sidebar', kicker: 'Ergonomics', title: 'Why Drawing in QuoraToys Feels Natural' }
          ]
        }
      ];
    }
  static p_hybrid_pen_intro() {
    return [
      "In the unified ambient canvas, modal tool switching is completely eliminated. When the pen touches the canvas at $P_0$, a subtle circular deadzone radius ($R = 32\\text{px}$) appears with a fat white point indicator.",
      "If the mouse is released within this circle, it registers a discrete knot insertion, allowing point-by-point curve placement with full dynamic relaxation. If the mouse is dragged beyond $R$, the kinetic string-tether engages smoothly, drawing a solid white lead pulling the curve tip."
    ];
  }

  static sidebar_hybrid_pen_mechanics() {
        return [
          "The Unified Curve & Backup-Erase Mechanics:\n" +
          "• Everything is a Curve: An arrow is a curve with an arrowhead. A highlight ring is a closed curve loop. A callout is a curve with attached text.\n" +
          "• Drag Exceeding Deadzone: A solid white drawstring pulls the curve tip at $P_{\\text{pen}} = \\text{Cursor} - \\mathbf{u} \\cdot R$ ($R = 32\\text{px}$), while a subtle dashed circle around the cursor marks the contiguous erase zone ($r_{\\text{erase}} \\le 0.62 R$).\n" +
          "• Contiguous Backup & Erase: Backing the cursor into the dashed erase circle pops trailing points sequentially from the tip (without disturbing earlier crossed loops), allowing seamless in-stroke correction.\n" +
          "• Slack Zone Redirection: Between $r_{\\text{erase}}$ and $R$, the string goes slack (shown as a dashed tether), giving room to pivot without erasing.\n" +
          "• Direct Rubber-Wire Bending: Grab any curve segment with the mouse and pull to bend the spline directly through your cursor.\n" +
          "• Endpoint Snapping & Extension: Starting a stroke at an endpoint continues the curve; ending near the origin snaps into a closed loop ring."
        ];
      }
  static p_pause_clutch_handrest() {
    return [
      "Drawing complex technical annotations with a mouse or trackpad causes hand fatigue. Under the **Pause & Tether-Clutch** protocol, holding the `Ctrl` key acts as a mechanical clutch:",
      "1. **Tether Length Tuning:** Moving the cursor while holding `Ctrl` expands or contracts the virtual string radius $R$, giving variable dampening leverage on the fly.",
      "2. **Hand-Rest State:** Releasing the mouse button while holding `Ctrl` locks the engine in clutch pause. The author can take their hand completely off the mouse to rest. Clicking down and releasing `Ctrl` resumes the curve uninterrupted."
    ];
  }

  static sidebar_pause_clutch() {
    return [
      "The Pause-Clutch State Machine:\n" +
      "• `Ctrl Down` (During Drag): Freezes curve tip; cursor modulates string radius $R$ with amber readout.\n" +
      "• `Mouse Up` (While `Ctrl` Held): Enters clutch pause with amber 'Hand-Rest Active' badge.\n" +
      "• `Mouse Down` $\\to$ `Ctrl Up`: Resumes kinetic curve pulling seamlessly from the exact same tip coordinate."
    ];
  }

  static p_self_annotating_help() {
    return [
      "Why display generic HTML dialogs when explaining an annotation tool? QuoraToys annotates its own interface.",
      "Holding the `H` key activates live vector guidance. Signature Bézier curves with concave arrowheads and Architect's Daughter callout brackets point directly to the drawstring, deadzone circle, knots, and clutch controls. Releasing `H` dismisses the guidance instantly."
    ];
  }

  static sidebar_meta_help() {
    return [
      "Meta-Annotation Architecture:\n" +
      "• Native Vector Ingestion: Help overlays use the identical Bézier spline and drop-shadow pipelines as user graphics.\n" +
      "• Real-Time Guidance: Live arrows point to the active drawstring, deadzone boundary, and knots.\n" +
      "• Instant Dismissal: Guidance renders exclusively while `H` is held down."
    ];
  }

  static sidebar_recon_decisions() {
    return [
      "Forward Roadmap Milestones:\n" +
      "• Step 1: Dynamic multi-point chain relaxation, colinear tangency, and right-click commit (Active).\n" +
      "• Step 2: Direct Typography Engine: dropping standalone text badges anywhere on canvas with Architect's Daughter font and 2-sided architectural brackets.\n" +
      "• Step 3: Chrome Extension Modernization: purging legacy triangle markers in favor of concave arrowheads and in-situ Quora image frame expansion."
    ];
  }

  static p_annot_intro_1() {
    return [
      "Traditional digital annotation tools produce shaky, jagged lines that look crude. QuoraToys solves this by coupling two foundational algorithms:",
      "1. **The Kinetic String-Tether:** An elastic 32px lead mechanically dampens high-frequency physiological tremors at the source.",
      "2. **On-Curve Knot Relaxation:** Strokes are parsed into least-squares cubic Bézier segments with knots placed directly on the curve path."
    ];
  }

  static sidebar_annot_features() {
    return [
      "Annotation Capabilities:\n" +
      "• Directional Concave Arrowheads: Arrows curve smoothly along exit tangents with unobscured tip markers.\n" +
      "• Attached Text Labels: Double-click any curve tail to add text in Architect's Daughter font with 2-sided architectural bracket frames.\n" +
      "• Blockout Paint: Mask logos or watermarks using solid or feathered paint for Gemini AI inpainting."
    ];
  }

  static p_annotation_problem() {
      return [
        "Vector curve drawing has been trapped in the 1980s for forty years. When John Warnock and Adobe introduced PostScript Bézier curves in the mid-1980s, they gave users the pen tool: click an anchor point, drag out two rigid tangent handles, guess where the curve will bow, and tweak stalks. It felt like assembling scaffolding, not drawing.",
        "Four decades later, mainstream vector editors still impose that exact same tedious ritual. If you want to draw a simple curved arrow pointing to a detail on an image, you either have to fight complex control handles or settle for squiggly mouse scribbles that look like MS Paint.",
        "QuoraToys breaks this 40-year stagnation with three foundational principles: **kinetic physical smoothing, direct rubber-wire bending, and the complete elimination of the vector/pixel boundary**.",
        "To the creator, it shouldn't matter whether an edit is raster or vector. If you need to erase an unwanted element or watermark, use the alpha eraser brush directly on the image plate. If you need an arrow or callout, just draw a curve—the kinetic string-tether absorbs hand tremors like a weighted calligraphy brush, directional arrowheads scale automatically, and an architectural text bracket appears ready for you to type in five seconds."
      ];
    }

  static p_kinetic_tether() {
      return [
        "The drawing experience in QuoraToys combines kinetic physical dampening with direct tactile manipulation:",
        "1. **The Kinetic String-Tether (Virtual Drag-Lead):** Involuntary physiological tremors in the human hand cause jagged wobbles when using a mouse or trackpad. QuoraToys attaches a virtual 32px elastic lead between your cursor and the pen tip. Tremors are absorbed at the source, letting anyone pull sweeping, elegant calligraphy arcs with zero effort.",
        "2. **Direct 'Rubber-Wire' Reshaping:** In Illustrator, modifying a curve requires switching to the direct selection tool, clicking an anchor, and hunting for tiny handle dots. In QuoraToys, you simply grab the curve itself with your mouse and pull. The wire bends right through your cursor, dynamically placing an on-curve knot that keeps the curve smooth.",
        "3. **Instant Draw-and-Type Acceleration:** The instant a curve ends, an architectural dashed bracket shelf (`✎ Type note...`) appears at the tail. Typing any character immediately typesets your message in Architect's Daughter font with a 2-sided bracket. If you don't type anything, the ghost shelf vanishes completely."
      ];
    }

  static p_living_plan_update() {
      return [
        "The annotation workflow follows a low-friction interaction model: clicking a curve or its subtle pale `Note…` box immediately focuses inline text editing, while pressing `Escape` commits the text and drops into Curve Command Mode (`A` arrow, `X` flip, `L` loop, `S` line, `Del` delete, Arrow keys to nudge, `Alt+Arrow` to cycle focus).",
        "Line work and lettering follow a strict **Decoupled Optics** rule: every stroke primitive—curves, swept arrowheads, tight architectural darts, leader dots, highlight rings, and callout boxes—shares the identical Ink (`shadowLayer` + `strokeLayer`) or Neon (`glowLayer` + `qa-neon-glow` + luminous `strokeLayer` core) pipeline, while text lettering supports independent `textGlowMode` (`match`, `neon`, `halo`, `shadow`, `none`) so callouts remain razor-sharp over busy screenshots."
      ];
    }

  static sidebar_living_plan_roadmap() {
      return [
        "Living Iteration Plan & Implemented Milestones:\n" +
        "• Terminal Marker Triad (`arrowStyle`): Choose `Swept` (classic concave arrowhead), `Arch` (tight, narrow architectural drafting dart), or `● Dot` (architectural surface leader dot), all routed through the decoupled shadow/glow/core layer stack.\n" +
        "• Unified Line-Work Optics: Highlight rings, frame boxes, curves, arrowheads, and dots all share the exact same Ink vs. Neon glow pipeline, while text glow/shadow remains independently tunable.\n" +
        "• Zero-Friction Image Ingestion: Drag images from disk or browser tabs, paste screenshots straight from clipboard (`Ctrl+V`), composite multiple plates, and erase pixels via canvas `destination-out` alpha masking.\n" +
        "• Custom Export Area (`📐 Export Area`) & Portable Settings (`📋 Copy Settings` / `📥 Paste`)."
      ];
    }
  static p_cusp_plan() {
        return [
          "When backing up into the slack/erase zone and pulling out in a substantially different direction, the user intends a sharp corner rather than a rounded turn. Currently, `CurveFitter.fit()` smooths the entire polyline into a single chain, and `UpdateControlPoints` only preserves sharp corners when a vertex has `isCusp = true`.",
          "The upcoming **Slack-String Cusp Detection** system bridges the gesture machine directly to `BezierVertex.isCusp` so intentional direction reversals lock in as persistent, non-collinear Bézier corners until explicitly straightened."
        ];
      }

  static sidebar_cusp_plan() {
        return [
          "4-Stage Plan for Smart Slack-String Cusps:\n" +
          "• 1. Slack & Direction Memory (`QuoraGestureMachine`): Record the incoming unit pull direction $\\mathbf{d}_{\\text{in}}$ whenever the cursor backs into the slack zone ($r_{\\text{erase}} < d < R$) or stops after a contiguous erase rewind.\n" +
          "• 2. Turn-Angle Detection & Telegraph: On pulling taut again ($d > R$) in direction $\\mathbf{d}_{\\text{out}}$, compute $\\theta = \\arccos(\\mathbf{d}_{\\text{in}} \\cdot \\mathbf{d}_{\\text{out}})$. If $\\theta \\ge \\theta_{\\text{cusp}}$ (e.g. $45^\\circ$–$55^\\circ$), tag the tip index in `cuspIndices`. While slack and aimed past threshold, preview an amber diamond cusp marker at `curTip`.\n" +
          "• 3. Piecewise Spline Splitting (`CurveFitter` + `QuoraStrokeManager`): Split `strokePoints` at each index in `cuspIndices` and fit each smooth sub-chain independently, guaranteeing the corner point is an exact shared knot with independent incoming and outgoing Bézier control handles.\n" +
          "• 4. Persistent Non-Collinear Knots (`UpdateControlPoints` + `QuoraKnotManager`): Mark the boundary `BezierVertex` with `isCusp = true` and preserve both wings' independent angle offsets during neighbor drags until the author explicitly straightens/rejoins the knot (`C` hotkey or context menu)."
        ];
      }

  static p_interview_frontier() {
      return [
        "Building the best freeform drawing program ever invented means iterating rapidly between real-world sketching feel and architectural rigor. Right now, our clipboard workflow already enables a clever hybrid trick: you can copy your composite (images + vector curves + text) to the clipboard and paste it back as an alpha-editable plate whenever you want to erase *through* vector strokes.",
        "To take the next leap forward—combining AccuDraw-level spatial precision with zero-friction freeform sketching—here are the active design questions on the table for the next iteration:"
      ];
    }

  static sidebar_interview_frontier() {
      return [
        "Active Design Frontier (Open Questions & Next Bets):\n" +
        "• 1. One-Click 'Flatten / Bake to Alpha Plate': Should we add a button that bakes the current images + vector curves directly onto a new alpha-erasable raster layer in place (eliminating the manual Copy-to-Clipboard -> Paste-Back roundtrip), OR keep a hybrid 'Vector-Eraser Mask' so curves stay editable underneath?\n" +
        "• 2. AccuDraw-Inspired 2D Drafting Compass: When holding `Shift` (or tapping a key while dragging), should an AccuDraw-style HUD compass appear at the anchor knot with magnetic 0°/45°/90° axis lock and live distance/angle readouts for architectural diagramming?\n" +
        "• 3. Variable-Weight Calligraphic Pressure & Taper: Should curves support velocity-based or scroll-wheel stroke tapering toward the arrow tip?\n" +
        "• 4. Dot Leader Offset vs. Centered Dot: Currently the `● Dot` sits centered on the exact endpoint `P_0`. For architectural callouts, should it also have a subtle dark halo/gap around the dot when crossing busy edges?"
      ];
    }
}

// --- Chapter 2: In-Situ Bookmarklet Hub ---
class QuoraBookmarkletContent {
  static getMeta() {
    return {
      kicker: 'Browser Automation',
      title: '2. In-Situ Bookmarklet Hub',
      subtitle: 'Drag a zero-install bookmarklet to your browser bookmarks bar to launch QuoraToys directly inside any Quora page.'
    };
  }

  static manifest() {
    return [
      {
        section: 'bookmarklet_interactive',
        partLabel: 'Chapter 2 • Generator',
        title: 'Draggable In-Situ Bookmarklet',
        blocks: [
          { id: 'comp_bookmarklet', type: 'component', component: 'QuoraBookmarkletComponent' }
        ]
      }
    ];
  }
}

// --- Chapter 3: Chrome Extension & Ambient Tools ---
class QuoraExtensionContent {
  static getMeta() {
    return {
      kicker: 'Browser Extension',
      title: '3. Chrome Extension & Ambient Tools',
      subtitle: 'Load the unpacked extension to get context menu shortcuts for Spot-the-Difference, Aardvark DOM Inspection, Screen Drawing, and Voice Dictation.'
    };
  }

  static manifest() {
    return [
      {
        section: 'extension_setup',
        partLabel: 'Chapter 3 • Unpacked Extension',
        title: 'Extension Installation & Context Menus',
        blocks: [
          { id: 'comp_extension', type: 'component', component: 'QuoraExtensionComponent' }
        ]
      }
    ];
  }
}

// --- Chapter 4: Quora Answer Archiver & Scraper ---
class QuoraArchiverContent {
  static getMeta() {
    return {
      kicker: 'Content Preservation',
      title: '4. Quora Answer Archiver & Scraper',
      subtitle: 'Extract clean, self-contained HTML cards from viral Quora answers with high-res images and view metrics.'
    };
  }

  static manifest() {
    return [
      {
        section: 'archiver_tool',
        partLabel: 'Chapter 4 • Extractor',
        title: 'Quora Clean Card Formatter',
        blocks: [
          { id: 'comp_archiver', type: 'component', component: 'QuoraArchiverComponent' }
        ]
      }
    ];
  }
}

// --- Chapter 5: The Sovereign Feed ---
class QuoraVisionContent {
  static getMeta() {
    return {
      kicker: 'Strategic Vision',
      title: '5. The Sovereign Feed: Anti-Slop & Community Leverage',
      subtitle: 'How high-signal visual tools and algorithmic curation break platform capture and build sovereign knowledge.'
    };
  }

  static manifest() {
    return [
      {
        section: 'sovereign_manifesto',
        partLabel: 'Chapter 5 • Manifesto',
        title: 'High-Signal Curation vs. Algorithmic Degradation',
        blocks: [
          { id: 'p_sovereign_1', type: 'p' },
          { id: 'p_sovereign_2', type: 'p' }
        ]
      }
    ];
  }

  static p_sovereign_1() {
      return [
        "Social platforms like Quora are being overwhelmed by automated AI content farms churning out hundreds of thousands of low-effort, generic text answers to capture ad revenue. As engagement algorithms optimize for dwell time and inflammatory outrage, authentic insight is drowned in algorithmic noise.",
        "The definitive antidote to generative text-slop is **high-density visual proof**: mathematical diagrams, sub-pixel image comparisons, and verifiable graphic commentary that an LLM cannot hallucinate.",
        "A clear, beautifully annotated image cut with mathematical precision stops the scroll. A viewer can evaluate real evidence in two seconds, bypassing endless paragraphs of automated filler."
      ];
    }
  static p_sovereign_2() {
    return [
      "By decoupling visual annotation and archiving from the platform itself, authors retain sovereignty over their work. When you solve a puzzle, explain an invention, or document CAD history in Quora, QuoraToys preserves the clean visual assets locally in high resolution for reuse across all four quadrants of your portfolio."
    ];
  }
}

// --- Chapter 6: Architecture Audit & Math Specifications ---
class QuoraArchitectureContent {
  static getMeta() {
    return {
      kicker: 'Engineering Dossier & Technical Audit',
      title: '6. Architecture Audit, Math Specifications & Refactor Blueprint',
      subtitle: 'Complete forensic assessment of technical debt, mathematical algorithms, layer hierarchy, and the future development roadmap.'
    };
  }

  static manifest() {
      return [
        {
          section: 'arch_forensic_audit',
          partLabel: 'Chapter 6 • Section A',
          title: 'Forensic Self-Assessment & Defect Resolution',
          blocks: [
            { id: 'p_audit_intro', type: 'p' },
            { id: 'sidebar_audit_items', type: 'sidebar', kicker: 'Technical Debt', title: 'Defects Addressed' },
            { id: 'p_audit_resolutions', type: 'p' }
          ]
        },
        {
          section: 'unified_spec',
          partLabel: 'Chapter 6 • Section B',
          title: 'Next-Gen Specification: Layer Stack, Outbound Tangents & Split Knots',
          blocks: [
            { id: 'p_layer_stack_spec', type: 'p' },
            { id: 'sidebar_layer_hierarchy', type: 'sidebar', kicker: 'Z-Order Hierarchy', title: 'The 8-Layer Composition Pipeline' },
            { id: 'p_outbound_tangent_snap', type: 'p' },
            { id: 'sidebar_counterfactual_math', type: 'sidebar', kicker: 'Vector Formulation', title: 'Counterfactual Baseline & Snap Equations' },
            { id: 'p_de_casteljau_split_delete', type: 'p' },
            { id: 'sidebar_de_casteljau', type: 'sidebar', kicker: 'Knot Dynamics', title: 'Knot Splitting & Removal Equations' }
          ]
        },
        {
          section: 'arch_math_engine',
          partLabel: 'Chapter 6 • Section C',
          title: 'Mathematical Formulations & Algorithmic Foundations',
          blocks: [
            { id: 'p_math_tether_and_knots', type: 'p' },
            { id: 'sidebar_math_formulas', type: 'sidebar', kicker: 'Formulation Matrix', title: 'Core Vector Equations' }
          ]
        },
        {
          section: 'arch_rust_port',
          partLabel: 'Chapter 6 • Section D',
          title: 'Clean-Room Implementation Blueprint (Rust / Native Vector Engine)',
          blocks: [
            { id: 'p_rust_port_blueprint', type: 'p' },
            { id: 'sidebar_rust_schema', type: 'sidebar', kicker: 'Engine Portability', title: 'Canonical Data Model & Render Contract' }
          ]
        },
        {
          section: 'arch_luno_extensibility',
          partLabel: 'Chapter 6 • Section E',
          title: 'Live Browser Extensibility via Luno & IndexedDB',
          blocks: [
            { id: 'p_luno_indexeddb_extensibility', type: 'p' },
            { id: 'sidebar_luno_extensibility_api', type: 'sidebar', kicker: 'Zero-Save Extension', title: 'Registry Hooks & Browser-Local Persistence' }
          ]
        },
        {
          section: 'arch_matting_studio',
          partLabel: 'Chapter 6 • Section F',
          title: 'AlphaChannelMagic: Hue-to-Alpha, Closed-Form Matting & Dual-Background Triangulation',
          blocks: [
            { id: 'p_matting_architecture', type: 'p' },
            { id: 'sidebar_matting_pipeline', type: 'sidebar', kicker: 'Alpha Engine', title: 'Hue-to-Alpha, Flood Matting & Dual-BG Spec' }
          ]
        },
        {
          section: 'arch_ui_overhaul_handoff',
          partLabel: 'Chapter 6 • Section G',
          title: 'Modular Architecture Map & UI Overhaul Handoff Blueprint',
          blocks: [
            { id: 'p_ui_overhaul_handoff', type: 'p' },
            { id: 'sidebar_ui_overhaul_handoff', type: 'sidebar', kicker: 'UI Overhaul Handoff', title: 'Codebase Map, Verified State & Next-Session Plan' }
          ]
        },
        {
          section: 'arch_roadmap',
          partLabel: 'Chapter 6 • Section H',
          title: 'The Implementation Roadmap',
          blocks: [
            { id: 'p_roadmap_overview', type: 'p' },
            { id: 'sidebar_roadmap_steps', type: 'sidebar', kicker: 'Action Plan', title: 'Prioritized Implementation Checklist' }
          ]
        }
      ];
    }
  static p_audit_intro() {
      return [
        "Building high-performance creative software requires transparency regarding where shortcuts were taken and how technical debt is systematically retired.",
        "During early prototyping, vector handles and palettes were tested under rough conditions. Over successive refactorings, we replaced fragile multi-modal tool buttons with a single unified curve drafting instrument, eradicated high-frequency DOM teardown during dragging, and resolved the historic 40-year PostScript handle friction.",
        "With these issues resolved, the annotation pipeline functions as a unified system: drawing gestures convert into responsive on-curve knots, drop shadows remain strictly below foreground strokes, and floating palettes move across the entire screen without boundary clipping."
      ];
    }
  static sidebar_audit_items() {
    return [
      "Key Audit Findings:\n" +
      "• Radian vs Degree Bug: GeometryUtils.rotateVector expects radians. Passing degrees spun tangents by 7+ full revolutions ($2578^\\circ$).\n" +
      "• Viewport Clipping: Floating HUD palettes were children of an overflow:hidden container. Now fixed with global body positioning.\n" +
      "• ColorPicker Alignment: Canonical DrawingApp implementations (HueRingCP, TriangleCP, AppColorUtils) have been restored.\n" +
      "• Clean Concave Arrowheads: Looping quadratic curves replaced by dual concave Bézier wings meeting at target tip P_0.\n" +
      "• Tight Glyph Metrics: Character widths measured accurately with 2-sided architectural bracket framing."
    ];
  }

  static p_audit_resolutions() {
    return [
      "With these issues resolved, the annotation pipeline functions as a unified system: drawing gestures convert into responsive on-curve knots, drop shadows remain strictly below foreground strokes, and floating palettes move across the entire screen without boundary clipping."
    ];
  }

  static p_layer_stack_spec() {
    return [
      "A primary flaw of simple SVG rendering is layer pollution: halos, glows, or selection highlights accidentally obscuring adjacent foreground strokes. QuoraToys implements a strict 8-layer decoupled Z-stack.",
      "Every visual element distributes its graphical primitives into dedicated global SVG `<g>` groups. For instance, a spline's dark ink shadow lives exclusively in `shadowLayer`, while its luminous stroke sits in `strokeLayer`, and its selection halo occupies `glowLayer`. Even if two curves overlap, no glow or shadow can ever sit in front of any foreground line."
    ];
  }

  static sidebar_layer_hierarchy() {
    return [
      "The 8-Layer Architectural Stack (Bottom to Top):\n" +
      "1. `backdropLayer`: Canvas matte (#090d16) and base puzzle image plates.\n" +
      "2. `diffSvgLayer`: Superimposition tangent lines, anchor circles, and twin magnifier lenses.\n" +
      "3. `paintLayer`: Hard and feathered blockout mask shapes for Gemini AI inpainting.\n" +
      "4. `glowLayer`: Selection auras and 28px transparent hover pick targets.\n" +
      "5. `shadowLayer`: Solid-ink dark keyline shadows (offset +2.0px, rgba(10, 15, 25, 0.95)).\n" +
      "6. `strokeLayer`: Foreground cubic Bézier splines and dual concave arrowhead barbs.\n" +
      "7. `textBadgesLayer`: Architect's Daughter callout text and 2-sided bracket frames.\n" +
      "8. `controlsLayer`: On-curve knots, outbound tangent rays, deadzone circles, and kinetic drag-leads."
    ];
  }

  static p_outbound_tangent_snap() {
    return [
      "Standard vector editors render tangent handles that point backwards into the curve stem, causing confusion about exit velocity. In the new specification, selected endpoints project an **Outbound Tangent Ray** pointing outward *beyond* the curve.",
      "The handle can be pulled far out to gain angular leverage without altering curve curvature. Furthermore, the engine computes the **Counterfactual Natural Baseline**: the theoretical $C^1$ relaxation angle ($T_{\\text{base}}$) the curve would adopt if no user constraints were applied. When the outbound ray rotates within $\\pm 6^\\circ$ of $T_{\\text{base}}$, it snaps into place with a subtle cyan glow, allowing effortless restoration of natural curvature."
    ];
  }

  static sidebar_counterfactual_math() {
      return [
        "Counterfactual Natural Baseline & Full Tangency Line Formulation:\n" +
        "• Natural Tangent: For knot i, T_natural is the direction curve would point if ONLY knot i had zero constraint, calculated via localized relaxation over its adjacent neighborhood: computeCounterfactualTangent(vertices, knotIdx).\n" +
        "• Collinear Line Representation: For interior knots, the tangent line represents the line along which adjacent control points lie, projecting symmetrically in both directions through P_i (P_i +/- lambda * T).\n" +
        "• Relative Offset: Stored deviation theta is relative to T_natural, so moving neighbor knots rotates the natural baseline without warping the author's custom deviation.\n" +
        "• 2-Sided Bracket Rule: Always exactly two perpendicular sides (one vertical wall + one horizontal shelf). When curve enters from left/right, wall is on arrival edge; when curve enters from top/bottom, shelf runs along entry edge and single wall orients along horizontal velocity lean u_x.\n" +
        "• Auto-Bounds Envelope: computeBounds accounts for all spline envelopes and text bounding boxes with 45px safety margin, guaranteeing that brackets and shelves are never clipped by the canvas perimeter.\n" +
        "• Drawing Pause In-Situ Dial: Pausing during drawing for >400ms blooms the transient cursor dial for immediate 1-tap tuning, resuming seamlessly on cursor movement."
      ];
  }
  static p_de_casteljau_split_delete() {
    return [
      "A complete spline tool must allow direct knot manipulation on the curve without restarting the drawing gesture.",
      "Hovering over any curve segment activates a candidate insertion marker at parameter $t$. Clicking executes de Casteljau split subdivision, bisecting the cubic segment into two valid cubic segments while placing a new editable knot on the path. Conversely, selecting any knot and pressing `Del` collapses the adjacent segments and re-relaxes the curve smoothly."
    ];
  }

  static sidebar_de_casteljau() {
    return [
      "Knot Insertion & Deletion Mechanics:\n" +
      "• Subsegment 1: $[P_0, P_{01}, P_{012}, P_{0123}]$\n" +
      "• Subsegment 2: $[P_{0123}, P_{123}, P_{23}, P_3]$\n" +
      "• Insertion Knot: Created at $P_{0123} = \\text{Curve}(t)$, initialized with relaxed constraints ($C=1, B=1, \\Delta\\theta=0$).\n" +
      "• Knot Deletion: Deletes vertex $V_i$ and re-runs `UpdateControlPoints` over $[V_{i-1}, V_{i+1}]$."
    ];
  }

  static p_math_tether_and_knots() {
      return [
        "QuoraToys replaces the 1980s PostScript handle dogma with two unified, human-centered systems:",
        "1. **Kinetic Physical Smoothing:** Simulates analog mechanical lead dampening ($P_{\\text{pen}} = \\text{Cursor} - \\mathbf{u} \\cdot R$). The author draws with natural speed, and physiological tremors are eliminated before points ever reach the solver.",
        "2. **On-Curve Knots & Direct Wire Bending:** Schneider's least-squares algorithm fits cubic Bézier segments with knots placed directly on the curve path. Clicking and dragging the curve body calculates the parameter $t$ under the mouse and solves adjacent control points so the spline passes through the cursor without requiring handle manipulation."
      ];
    }

  static sidebar_math_formulas() {
      return [
        "Core Mathematical Formulations:\n" +
        "• Kinetic Drag-Lead: P_pen = Cursor - normalize(Cursor - P_last) * R (R = 32px)\n" +
        "• True Opposite-Corner Bounds: Fixed = P_orig + Size_orig; P_new = Fixed - Size_new (SW/NE/NW/SE invariant)\n" +
        "• Text Decoupled Layers: Glow in glowLayer; Plasma Core in stroke/text layers; Drop Shadow in shadowLayer\n" +
        "• Smooth Angle Projection: P_deg = P_knot + T * 94px (projected 26px beyond grab handle at 60 FPS)\n" +
        "• CAD Zoom Invariance: W_svg = W_screen / z (constant pixel width across zoom for lines and handles)\n" +
        "• Plasma Neon: Core = 255 * 0.88 + C * 0.12 over pure 14px feGaussianBlur stdDeviation=5.0 bloom"
      ];
    }

  static p_roadmap_overview() {
      return [
        "With dead code pruned, shared color/curve primitives moved to `Library/`, and `AlphaChannelMagic` separated into a lazy-loaded sibling app with Hue-to-Alpha restored, the roadmap shifts cleanly to unifying the Studio UI on top of `StudioEngine` + `StudioSvgRenderer` + `StudioGeometry`."
      ];
    }

  static sidebar_roadmap_steps() {
      return [
        "Completed Foundation:\n" +
        "• Modularized `Library/curve/` & `Library/AppColorUtils.js`, extracted `QuoraToysExtension/` & `AlphaChannelMagic/`, pruned 20 dead methods, verified 33/33 JS files cleanly.\n" +
        "• Restored `ColorToAlphaProcessor` (`Hue`, `Exact RGB`, `Black→Alpha`) alongside Closed-Form Matting & Dual-BG AI Diff inside `AlphaChannelMagic`.\n" +
        "\n" +
        "Upcoming UI Overhaul Priorities:\n" +
        "• 1. Consolidate Studio v1 (`QuoraAnnotationComponent`) and Studio v2 (`QuoraCleanStudioDialog`) into one unified interface backed by `StudioEngine` + `StudioSvgRenderer`.\n" +
        "• 2. Integrate Spot-the-Difference (`QuoraToys.js`) and `AlphaChannelMagic` seamlessly into the unified Studio toolbar/workflow.\n" +
        "• 3. Add variable-width stroke tapering, AccuDraw-inspired `Shift` compass lock, and interactive SVG diff diagnostics."
      ];
    }
  static p_rust_port_blueprint() {
      return [
        "Everything in this living specification is intentionally decoupled into pure state (`StudioEngine`), pure math (`StudioGeometry`, `CurveFitter`, `UpdateControlPoints`), and a stateless pass renderer (`StudioSvgRenderer`) so an engineer—or an AI coding agent—can port the entire drafting engine cleanly into another language or host, such as **Rust** targeting `vello`, `skia-safe`, or `lyon` inside an Adobe Illustrator clone.",
        "Because all gesture physics, piecewise cusp splitting, counterfactual $C^1$ relaxation, and 8-layer compositing rules are expressed as deterministic functions over plain structs, a Rust port requires zero browser DOM assumptions. You implement the 5 core structs below, run the 4-stage gesture-to-spline solver, and execute the 8 render passes in strict Z-order."
      ];
    }

  static sidebar_rust_schema() {
      return [
        "Clean-Room Rust / Native Vector Port Contract:\n" +
        "• `struct BezierVertex { point: Vec2, cp_in: Vec2, cp_out: Vec2, curvature: f32, balance: f32, tangent_offset: f32, is_cusp: bool, is_explicit_tangent: bool, cusp_in_offset: f32, cusp_out_offset: f32 }`\n" +
        "• `enum ArrowEnd { None, Tip, Tail, Both }` and `enum ArrowStyle { Concave, Architectural, Dot }`\n" +
        "• `enum LineStyle { ClassicInk, NeonGlow }` and `enum TextGlowMode { Match, Neon, Halo, Shadow, None }`\n" +
        "• Solver Pipeline: `step_drawstring_tether()` -> contiguous tip rewind inside `r_erase <= 0.62 * R` + turn-angle cusp tagging in slack zone -> `fit_polyline_with_cusps()` (Schneider cubic fit per smooth sub-chain) -> `beziers_to_vertices()` -> `UpdateControlPoints::run()` (8-iter counterfactual natural tangent baseline + relative offset preservation).\n" +
        "• Terminal Geometry: `Concave` (`barb_len = 14 + 1.25*sw`, `spread = 8 + 0.95*sw`), `Architectural` (`barb_len = 15 + 1.35*sw`, `spread = 4.5 + 0.55*sw`, `waist_spread = 0.35*sw`), `Dot` (`circle(P_0, r = max(2.6, 1.15*sw + 1.2))`).\n" +
        "• Render Pass Order (Back -> Front): 1. Matte/ImagePlates (with `destination-out` alpha masks) -> 2. Diff Lenses -> 3. Paint Masks -> 4. `glowLayer` (Gaussian blur on pure hue; curves, terminals, rings, boxes, text) -> 5. `shadowLayer` (+2,+2 offset dark keyline when ClassicInk) -> 6. `strokeLayer` (luminous core tint `0.7*white + 0.3*hue` for Neon, or pure color for ClassicInk) -> 7. `textLayer` (optional dark halo + text fill + 2-sided architectural bracket) -> 8. `controlsLayer` (knots, tangent rays, ephemeral UI)."
      ];
    }

  static p_luno_indexeddb_extensibility() {
      return [
        "Because QuoraToys exposes `StudioEngine` as an extensible registry alongside this living documentation, creators do not need a local compiler or filesystem access to invent new tools, terminal markers, or export filters. Using **Luno** directly in the browser, anyone can patch methods or register new plugins on the fly.",
        "To allow purely online, zero-install customization without saving files to disk, extensions can be persisted locally in the browser's **IndexedDB** (`quoratoys_extensions_db`) as versioned plugin modules (holding tool definitions, custom arrowhead geometry generators, and inspector panels) that hydrate automatically on boot and can be exported/shared as JSON or Luno HTML patch bundles."
      ];
    }

  static sidebar_luno_extensibility_api() {
      return [
        "Browser-Live Extension API (Luno + IndexedDB Blueprint):\n" +
        "• `engine.registerTool({ id, label, icon, shortcut, onPointerDown, onPointerMove, onPointerUp })` — adds a first-class tool to the studio rail.\n" +
        "• `engine.registerCommand(id, { label, shortcut, execute })` — binds new keyboard/button actions with automatic undo snapshot hooks (`engine.pushHistory()`).\n" +
        "• `engine.registerInspectorSection(id, { match, render })` — injects contextual controls into the floating inspector bar when matching items are selected.\n" +
        "• Planned IndexedDB Plugin Store (`quoratoys_extensions_db`): Stores `{ id, name, code, enabled, updatedAt }` records in browser IndexedDB so custom Luno patches, arrowhead primitives, and user presets survive reloads completely offline/online with zero disk saves."
      ];
    }

  static p_matting_architecture() {
      return [
        "All alpha extraction and color-keying tools now live in the standalone sibling project **`LunoProjects/AlphaChannelMagic/`** (`QuoraMattingStudio.js`, `ColorToAlphaProcessor.js`, `SimplifiedHSV.js`, `Interpolator.js`, `AlphaChannelMagicApp.js`), rather than bloating `QuoraToys/js/`. Both `QuoraAnnotationComponent` and `QuoraCleanStudioDialog` lazy-load `AlphaChannelMagic` on demand via `LunoLoader.lazyLoad(...)` when clicking `🪄 Key BG`.",
        "1. **Hue-to-Alpha / Color Changer (`🎨 Hue Key`):** Recovered from `recursi/web/AlphaChannelMagic/`, this pre-AI engine converts RGB to `SimplifiedHSV`, computes circular hue distance within `hueTolerance`, sets `alpha = 1 - S * toleranceFactor`, and unmixes the target hue out of the foreground RGB while preserving neutral white highlights and dark shadows. Placing the cutout over any Preview background color (Black, White, Red, Green, or custom picker) recolors objects like a red sports car seamlessly while honoring `🛡️ Keep FG` and `🧹 Erase BG` masks.",
        "2. **Single-Image Flood + Closed-Form Matting (`🪄 Click BG`):** A gradient-aware connected flood-fill builds a trimap (`0` Definite BG, `128` Unknown edge/fur band, `255` Definite FG) that preserves enclosed details (like black eyes inside a black-backed animal), followed by 25-neighbor Levin matting, Pull-Push color diffusion, and inward chroma despill.",
        "3. **Dual-Image AI Background Triangulation (`+ 2nd Image`):** Pairing two pixel-aligned AI renders (`I_1, I_2`) eliminates the unknown foreground via `Delta I = I_1 - I_2 = (1 - alpha)(B_1 - B_2)`, unmixing edges and shadows 100% from the neutral render when one background is gray/white/black."
      ];
    }

  static sidebar_matting_pipeline() {
      return [
        "AlphaChannelMagic Integration & Lazy-Load Contract:\n" +
        "• Standalone App: Open `/AlphaChannelMagic/index.html` directly, or click `🪄 Key BG` inside `QuoraToys` (`QuoraAnnotationComponent`, `QuoraControlPanel`, `QuoraImageManager`, or `QuoraCleanStudioDialog`).\n" +
        "• Lazy-Load Chain: `LunoLoader.lazyLoad(['../AlphaChannelMagic/js/SimplifiedHSV.js', '../AlphaChannelMagic/js/Interpolator.js', '../AlphaChannelMagic/js/ColorToAlphaProcessor.js', '../AlphaChannelMagic/js/QuoraMattingStudio.js'])`.\n" +
        "• `Hue Key` Modes (`ColorToAlphaProcessor`): `hue` (circular hue distance + saturation unmixing via `SimplifiedHSV`), `color` (exact RGB smoothstep unmixing), and `black` (black-to-alpha threshold unmixing). Includes `🚗 Test Red Car`, `🧪 Test 2-BG`, and `🐱 Test Black` samples.\n" +
        "• Bidirectional Apply (`_applyToStudio()`): Writes baked PNG canvas cutouts back into `QuoraAnnotationComponent` (`comp.stageState`) OR `QuoraCleanStudioDialog` (`comp.engine.pushHistory` + `selectImage`/`addImagePlate`)."
      ];
    }

  static p_ui_overhaul_handoff() {
      return [
        "Before starting the full UI overhaul, `QuoraToys` was systematically stripped of dead archives, duplicated library modules, and inline bloat—dropping from **85 files / 1,439 KB (~379K raw tokens, ~500K+ bundled)** down to **28 files / 661 KB (~174K tokens)**, with all 33 JS files passing `vm.Script` syntax checks and Node sandbox smoke tests.",
        "Crucially, `QuoraToys/js/` currently holds **two parallel studio UIs** side-by-side: **Studio v1** (`QuoraAnnotationComponent` + 10 manager/panel/HUD classes, ~315 KB) and **Studio v2** (`StudioGeometry` + `StudioEngine` + `StudioSvgRenderer` + `QuoraCleanStudioDialog`, ~178 KB). Both use `StudioGeometry` and both lazy-load `AlphaChannelMagic`. The next UI overhaul should standardize on **Studio v2 (`StudioEngine` + `StudioSvgRenderer` + `StudioGeometry`)** as the single engine and retire the duplicated v1 state/DOM scaffolding once remaining v1 features are ported."
      ];
    }

  static sidebar_ui_overhaul_handoff() {
      return [
        "Completed Cleanup & Modularization Inventory (Ready for UI Overhaul):\n" +
        "• Extracted to `Library/`: `Library/AppColorUtils.js` (upgraded with `#hex` support + `ColorUtils` alias), `Library/TriangleCP.js`, `Library/HueRingCP.js`, and `Library/curve/` (`GeometryUtils.js`, `BezierVertex.js`, `UpdateControlPoints.js`, `CurveFitter.js`).\n" +
        "• Extracted Sibling Projects: `LunoProjects/AlphaChannelMagic/` (Hue-to-Alpha + Matting Studio, 7 files, 130 KB) and `LunoProjects/QuoraToysExtension/` (Chrome Extension moved out of `QuoraToys/extension/`).\n" +
        "• Archived to `/Users/rob/source/trash_can/`: `imported_drawing_app/`, `recovered_content/`, `git_archaeology_report.txt`, `drawingapp_scan_report.json`, `index_legacy_recursi.html`, unused `Curve.js` & `Geometry.js`, and 20 dead/broken methods pruned from `QuoraAnnotationComponent.js`, `QuoraKnotManager.js`, `QuoraInSituHUD.js`, and `StudioGeometry.js`.\n" +
        "\n" +
        "Next-Session UI Overhaul Plan:\n" +
        "• 1. Adopt `StudioEngine` + `StudioSvgRenderer` + `StudioGeometry` as the sole vector/image canvas engine.\n" +
        "• 2. Port remaining v1-only capabilities onto `StudioEngine`: `QuoraCurveAnalyzer` diagnostics, `QuoraToys` Spot-Diff callout import (`state.diffCallouts`), `QuoraImageManager` sub-plate cropper, and live inline `Note…` ergonomics.\n" +
        "• 3. Replace the competing top ribbon / `QuoraControlPanel` / `QuoraCleanStudioDialog` popout split with one unified, full-bleed Studio shell (tool rail + contextual inspector + integrated Spot-Diff & `AlphaChannelMagic` launch + clean Docs switcher).\n" +
        "• 4. Retire `QuoraAnnotationComponent.js` (108 KB) and redundant v1 managers once unified UI reaches full parity—bringing `QuoraToys` down to ~100K tokens."
      ];
    }
}

// Global Exports
globalThis.QuoraStudioContent = QuoraStudioContent;
globalThis.QuoraAnnotationContent = QuoraAnnotationContent;
globalThis.QuoraBookmarkletContent = QuoraBookmarkletContent;
globalThis.QuoraExtensionContent = QuoraExtensionContent;
globalThis.QuoraArchiverContent = QuoraArchiverContent;
globalThis.QuoraVisionContent = QuoraVisionContent;
globalThis.QuoraArchitectureContent = QuoraArchitectureContent;

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    QuoraStudioContent,
    QuoraAnnotationContent,
    QuoraBookmarkletContent,
    QuoraExtensionContent,
    QuoraArchiverContent,
    QuoraVisionContent,
    QuoraArchitectureContent
  };
}