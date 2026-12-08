/**
 * StudioKeyRouter
 * Single declarative keyboard & hold-or-tap verb router for QuoraToys.
 * Respects KeyCommandHandler.isPaused and editable targets, detects key collisions,
 * and feeds the Command Bar & chip tooltips from one source of truth.
 */
class StudioKeyRouter {
  constructor(options = {}) {
    this.studio = options.studio || null;
    this.holdThresholdMs = options.holdThresholdMs || 200;
    this.commands = [];
    this.collisions = [];
    this._activeHold = null;
    this._onKeyDown = (e) => this.handleKeyDown(e);
    this._onKeyUp = (e) => this.handleKeyUp(e);
    this._onBlur = () => this.cancelHold();
  }

  static normalizeCombo(combo) {
    if (!combo) return '';
    const parts = String(combo).toLowerCase().split('+').map(s => s.trim()).filter(Boolean);
    const key = parts.pop();
    const mods = new Set(parts);
    const ordered = [];
    if (mods.has('ctrl') || mods.has('mod')) ordered.push('mod');
    if (mods.has('alt')) ordered.push('alt');
    if (mods.has('shift')) ordered.push('shift');
    ordered.push(key === ' ' ? 'space' : key);
    return ordered.join('+');
  }

  static eventToCombo(e) {
    let k = (e.key || '').toLowerCase();
    if (k === ' ') k = 'space';
    else if (e.code === 'Backslash') k = '\\';
    else if (k === 'control' || k === 'meta' || k === 'shift' || k === 'alt') return null;

    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('mod');
    if (e.altKey) parts.push('alt');
    if (e.shiftKey && k.length > 1) parts.push('shift');
    else if (e.shiftKey && /^[a-z]$/.test(k)) parts.push('shift');
    parts.push(k);
    return parts.join('+');
  }

  register(def) {
    if (!def || !def.id) return this;
    const combos = (Array.isArray(def.keys) ? def.keys : (def.key ? [def.key] : []))
      .map(c => StudioKeyRouter.normalizeCombo(c))
      .filter(Boolean);

    const entry = {
      id: def.id,
      label: def.label || def.id,
      category: def.category || 'general',
      combos,
      displayKey: def.displayKey || (combos[0] || '').toUpperCase().replace('MOD+', 'Ctrl+'),
      holdVerb: Boolean(def.holdVerb),
      when: typeof def.when === 'function' ? def.when : null,
      onBorrow: def.onBorrow || null,
      onLatch: def.onLatch || null,
      onRelease: def.onRelease || null,
      run: def.run || null
    };

    combos.forEach(c => {
      const clash = this.commands.find(other =>
        other.id !== entry.id &&
        other.combos.includes(c) &&
        !other.when && !entry.when
      );
      if (clash) {
        this.collisions.push({ combo: c, first: clash.id, second: entry.id });
      }
    });

    this.commands.push(entry);
    return this;
  }

  attach() {
    if (this._attached) return;
    this._attached = true;
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  destroy() {
    if (!this._attached) return;
    this._attached = false;
    this.cancelHold();
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }

  markHoldUsed() {
    if (this._activeHold) this._activeHold.didAct = true;
  }

  cancelHold() {
    if (!this._activeHold) return;
    const hold = this._activeHold;
    this._activeHold = null;
    if (hold.cmd?.onRelease) {
      try { hold.cmd.onRelease(this.studio); } catch (e) {}
    }
  }

  _isBlockedTarget(target) {
    if (!target) return false;
    if (typeof KeyCommandHandler !== 'undefined' && typeof KeyCommandHandler.isEditableTarget === 'function') {
      if (KeyCommandHandler.isEditableTarget(target)) return true;
    }
    return Boolean(target.closest?.('input, textarea, select, [contenteditable="true"]'));
  }

  _isExternallyPaused() {
    if (typeof KeyCommandHandler !== 'undefined' && KeyCommandHandler.isPaused) return true;
    if (globalThis._cadPlanInstance?.aardvark?.isActive) return true;
    return false;
  }

  handleKeyDown(e) {
          if (this.studio && !this.studio.rootEl?.isConnected) return;
          if (this._isExternallyPaused()) return;
          if (this._isBlockedTarget(e.target)) return;

          const s = this.studio;
          if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const selAnn = s?._getSelectedAnnotation?.();
            if (selAnn?.type === 'curve' && !selAnn._isEditingText) {
              e.preventDefault();
              e.stopPropagation();
              s._armedNoteCurveId = null;
              s.vector.openInlineTextEditor(selAnn, s.vector.getCurveTextAnchorInfo(selAnn).anchorPt, null);
              return;
            }
            if (selAnn?.type === 'text_badge' && !selAnn._isEditingText) {
              e.preventDefault();
              e.stopPropagation();
              s.vector.openInlineTextEditor(selAnn, [selAnn.x, selAnn.y], null);
              return;
            }
          }

          const combo = StudioKeyRouter.eventToCombo(e);
          if (!combo) return;

          const matched = this.commands.find(cmd =>
            cmd.combos.includes(combo) && (!cmd.when || cmd.when(this.studio, e))
          );
          if (!matched) return;

          e.preventDefault();
          if (s?.options?.isolateKeys) e.stopPropagation();
          if (e.repeat && matched.holdVerb) return;

          if (matched.holdVerb) {
            if (this._activeHold?.cmd?.id === matched.id) return;
            this.cancelHold();
            this._activeHold = {
              combo,
              cmd: matched,
              downAt: performance.now(),
              didAct: false
            };
            matched.onBorrow?.(this.studio, e);
            return;
          }

          matched.run?.(this.studio, e);
        }
  handleKeyUp(e) {
    if (!this._activeHold) return;
    const hold = this._activeHold;
    const k = (e.key || '').toLowerCase();
    const holdKey = hold.combo.split('+').pop();
    if (k !== holdKey && !(holdKey === 'space' && e.code === 'Space')) return;

    this._activeHold = null;
    const heldMs = performance.now() - hold.downAt;
    if (hold.didAct || heldMs >= this.holdThresholdMs) {
      hold.cmd.onRelease?.(this.studio, e);
    } else if (hold.cmd.onLatch) {
      hold.cmd.onLatch(this.studio, e);
    } else {
      hold.cmd.onRelease?.(this.studio, e);
    }
  }

  search(query = '') {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return this.commands.slice();
    return this.commands.filter(c =>
      c.label.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.displayKey.toLowerCase().includes(q)
    );
  }
}

globalThis.StudioKeyRouter = StudioKeyRouter;
if (typeof module !== 'undefined' && module.exports) module.exports = StudioKeyRouter;