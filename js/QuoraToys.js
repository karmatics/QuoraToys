class QuoraToys {

  async run(env) {
      if (!env || !env.container) {
        throw new Error("[QuoraToys] run() requires an environment object with a valid container.");
      }
      this._ensureStyles();
      this.env = env;
      this.targetElement = env.container;
      this.targetElement.classList.add('fdr-app-container');
      this._cleanups = [];
      this._cropCleanup = null;
      this._circleCleanup = null;

      this.sourceImage = null;
      this.imageSourceUrl = null;
      this.naturalWidth = 0;
      this.naturalHeight = 0;
      this.zoom = 1.0;

      this.mainDialog = null;
      this.mainImgElement = null;
      this.mainViewport = null;
      this.cropSurface = null;
      this.selectionBox = null;
      this.selectionTooltip = null;
      this.zoomLabel = null;
      this.metaLabel = null;
      this.cropBtn = null;

      this.isCropMode = false;
      this.activeCrop = null;
      this.overlayDialog = null;
      this.overlayViewport = null;
      this.overlayClippedImg = null;
      this.sendStudioBtn = null;
      this.flashInterval = null;
      this.isFlashing = false;
      this.currentOpacity = 0.5;

      this.isStripesMode = false;
      this.stripeWidth = 50;
      this.stripeSpeed = 45;
      this.stripeOffset = 0;
      this.stripeRunning = false;
      this.stripeDirection = 1;
      this.stripeRafId = null;

      this.diffCircles = [];
      this.selectedDiffId = null;
      this.isCircleDiffMode = false;
      this.circleDrawSurface = null;
      this.overlaySvgLayer = null;
      this.solutionDialog = null;
      this.helpDialog = null;

      this.solutionDarken = 0.35;
      this.solutionBlur = 4;
      this.solutionOutlineColor = '#00e676';
      this.solutionOutlineWidth = 3;
      this.solutionShowLabels = false;
      this.solutionConnectorStyle = 'tangents';
      this.solutionBlendAnchor = true;
      this.solutionBgMode = 'transparent';
      this.solutionBgColor = '#090d16';

      this._buildWelcomeScreen();
      this._initGlobalListeners();
    }
  _buildWelcomeScreen() {
        this.targetElement.innerHTML = '';

        const welcome = document.createElement('div');
        welcome.className = 'fdr-welcome-screen';

        const brand = document.createElement('div');
        brand.className = 'fdr-brand-banner';
        brand.innerHTML = `
          <div class="fdr-brand-icon">✨</div>
          <div class="fdr-brand-title">QuoraToys <span class="fdr-brand-badge">Power Suite</span></div>
        `;

        const dropzone = document.createElement('div');
        dropzone.className = 'fdr-dropzone';
        dropzone.innerHTML = `
          <div class="fdr-dropzone-icon">🎨</div>
          <div class="fdr-dropzone-title">Universal Graphic Studio &amp; Spot-the-Difference Comparator</div>
          <div class="fdr-dropzone-subtitle">
            Drop any image, paste with <b>Ctrl+V</b>, or choose an option below.<br>
            Draw fluid kinetic splines, arrows, and callouts with zero effort, or solve puzzles in seconds.
          </div>
          <div class="fdr-dropzone-actions">
            <button class="fdr-btn fdr-btn-accent" id="fdr-launch-annotation-direct-btn" style="background:#0284c7; border-color:#00f2fe; color:#fff; font-weight:800; padding: 8px 16px;">
              ✏️ Launch Studio (Draw, Arrows &amp; Matting)
            </button>
            <button class="fdr-btn fdr-btn-primary" id="fdr-choose-file-btn" style="padding: 8px 14px;">📁 Choose Image File</button>
            <button class="fdr-btn" id="fdr-sample-puzzle-btn" style="padding: 8px 14px;">🧩 Load Sample Puzzle</button>
          </div>
        `;

        const docs = document.createElement('div');
        docs.className = 'fdr-docs-card';
        docs.innerHTML = `
          <div class="fdr-docs-header">
            <span>💡 Two Powerful Toys in One Suite:</span>
          </div>
          <div class="fdr-docs-why">
            • <b>1. The 5-Second Graphic Studio:</b> Kinetic drag-lead smoothing, direct rubber-wire bending, instant callouts, background removal, recolor, and Magic Eye.<br>
            • <b>2. Spot-the-Difference Shortcut Engine:</b> Superimpose both halves with 50% Alpha, 600ms Optical Flashing, or Zebra Stripes to make answers jump out instantly.
          </div>
        `;

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*';
        fileInput.style.display = 'none';

        dropzone.addEventListener('click', (e) => {
          if (e.target.closest('#fdr-launch-annotation-direct-btn')) {
            if (globalThis._quoraToysAppInstance?.openAppView) {
              globalThis._quoraToysAppInstance.openAppView();
              if (this.sourceImage) {
                setTimeout(() => QuoraMinimalStudio.activeInstance?.addImagePlate(this.sourceImage), 60);
              }
            } else if (typeof QuoraMinimalStudio !== 'undefined') {
              QuoraMinimalStudio.render(this.targetElement);
              if (this.sourceImage) QuoraMinimalStudio.activeInstance?.addImagePlate(this.sourceImage);
            }
            return;
          }
          if (e.target.closest('#fdr-sample-puzzle-btn')) {
            this.loadSamplePuzzle();
            return;
          }
          fileInput.click();
        });

        fileInput.addEventListener('change', (e) => {
          if (e.target.files && e.target.files[0]) {
            this.loadFile(e.target.files[0]);
          }
        });

        ['dragenter', 'dragover'].forEach(name => {
          dropzone.addEventListener(name, (e) => {
            e.preventDefault();
            dropzone.classList.add('drag-active');
          });
        });

        ['dragleave', 'drop'].forEach(name => {
          dropzone.addEventListener(name, (e) => {
            e.preventDefault();
            dropzone.classList.remove('drag-active');
          });
        });

        dropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          this.handleDrop(e);
        });

        welcome.append(brand, dropzone, docs, fileInput);
        this.targetElement.appendChild(welcome);
        this.welcomeElement = welcome;
      }

  _initGlobalListeners() {
      this._onPaste = (e) => {
        if (!this.targetElement?.isConnected) return;
        if (e.clipboardData && e.clipboardData.items) {
          for (const item of e.clipboardData.items) {
            if (item.type.startsWith('image/')) {
              const file = item.getAsFile();
              if (file) {
                this.loadFile(file);
                return;
              }
            }
          }
        }
      };
      window.addEventListener('paste', this._onPaste);

      this._onKeyDown = (e) => {
        if (!this.overlayDialog || !this.overlayDialog.element) return;
        const isOverlayActive = document.activeElement && this.overlayDialog.element.contains(document.activeElement);
        if (isOverlayActive || this.overlayDialog.element.classList.contains('uw-active')) {
          const step = e.shiftKey ? 10 : 1;
          if (e.key === 'ArrowLeft') { this.nudgeOverlay(-step, 0); e.preventDefault(); }
          else if (e.key === 'ArrowRight') { this.nudgeOverlay(step, 0); e.preventDefault(); }
          else if (e.key === 'ArrowUp') { this.nudgeOverlay(0, -step); e.preventDefault(); }
          else if (e.key === 'ArrowDown') { this.nudgeOverlay(0, step); e.preventDefault(); }
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
          if (this.diffCircles.length > 0) {
            this.undoLastDiff();
            e.preventDefault();
          }
        }
        if (this.solutionDialog && this.selectedDiffId) {
          if (e.key === ']' && !e.shiftKey) { this.moveSelectedDiffLayer(1); e.preventDefault(); }
          else if (e.key === '[' && !e.shiftKey) { this.moveSelectedDiffLayer(-1); e.preventDefault(); }
          else if (e.key === 'Delete' || e.key === 'Backspace') { this.deleteSelectedDiff(); e.preventDefault(); }
        }
      };
      window.addEventListener('keydown', this._onKeyDown);

      this._cleanups.push(() => {
        window.removeEventListener('paste', this._onPaste);
        window.removeEventListener('keydown', this._onKeyDown);
      });
    }
  handleDrop(e) {
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      this.loadFile(e.dataTransfer.files[0]);
      return;
    }
    const uri = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('URL');
    if (uri && (uri.startsWith('http') || uri.startsWith('data:image/'))) {
      this.loadImageFromUrl(uri);
    }
  }

  loadFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      this.loadImageFromUrl(ev.target.result, file.name);
    };
    reader.readAsDataURL(file);
  }

  loadImageFromUrl(url, title = 'Puzzle Source Image') {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = async () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) return;

      this.sourceImage = img;
      this.imageSourceUrl = url;
      this.naturalWidth = w;
      this.naturalHeight = h;
      this.currentTitle = title;
      this.diffCircles = [];
      this.selectedDiffId = null;

      if (this.welcomeElement) {
        this.welcomeElement.style.display = 'none';
      }

      this.openMainWindow();
    };
    img.src = url;
  }

  loadSamplePuzzle() {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');

    const drawScene = (offsetX, hasDifferences) => {
      const skyGrad = ctx.createLinearGradient(offsetX, 0, offsetX, 260);
      skyGrad.addColorStop(0, '#38bdf8');
      skyGrad.addColorStop(1, '#bae6fd');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(offsetX, 0, 400, 260);

      // Sun
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(offsetX + 330, 60, hasDifferences ? 36 : 28, 0, Math.PI * 2);
      ctx.fill();

      // House
      ctx.fillStyle = hasDifferences ? '#f97316' : '#ef4444';
      ctx.fillRect(offsetX + 140, 210, 110, 90);

      // Roof
      ctx.fillStyle = '#7c2d12';
      ctx.beginPath();
      ctx.moveTo(offsetX + 130, 210);
      ctx.lineTo(offsetX + 195, 140);
      ctx.lineTo(offsetX + 260, 210);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(hasDifferences ? 'PUZZLE B (Differences)' : 'PUZZLE A (Original)', offsetX + 20, 30);
    };

    drawScene(0, false);
    drawScene(400, true);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(400, 0);
    ctx.lineTo(400, 400);
    ctx.stroke();

    this.loadImageFromUrl(canvas.toDataURL('image/png'), 'Sample Spot-the-Difference');
  }

  openDocumentationDialog() {
    if (this.helpDialog) {
      this.helpDialog.bringToFront();
      return;
    }

    const content = document.createElement('div');
    content.className = 'fdr-doc-modal-body';
    content.innerHTML = `
      <h4>✨ Spot-The-Difference Comparator</h4>
      <p>Superimpose two halves of a visual puzzle to instantly expose modifications with zero eye strain.</p>
      <ul>
        <li><b>50% Alpha Opacity:</b> Mismatched pixels look doubled or ghosted.</li>
        <li><b>⚡ Flashing Mode:</b> Toggles overlay at 600ms cycles, triggering the visual motion reflex.</li>
        <li><b>▤ Scrolling Stripes:</b> Sweeping zebra waves make hidden alterations flutter.</li>
      </ul>
    `;

    const dialogMaker = (typeof UITools !== 'undefined' && typeof UITools.makeDialog === 'function')
      ? UITools.makeDialog
      : (opts => new DialogBox(opts));

    this.helpDialog = dialogMaker({
      title: 'QuoraToys Guide',
      contentElement: content,
      size: [520, 420],
      position: [80, 80],
      onClose: () => { this.helpDialog = null; }
    });
  }

  openMainWindow() {
        if (this.mainDialog) {
          this.mainDialog.close();
          this.mainDialog = null;
        }
        if (this.overlayDialog) {
          this.overlayDialog.close();
          this.overlayDialog = null;
        }

        const leftSafe = (typeof SidePanel !== 'undefined' && SidePanel.getInstances()?.left?.isOpen)
          ? (SidePanel.getInstances().left.width || 300)
          : 0;

        const availW = Math.max(300, (window.innerWidth || 1024) - leftSafe - 60);
        const availH = Math.max(200, (window.innerHeight || 768) - 120);
        const overheadH = 75;

        const scaleX = availW / this.naturalWidth;
        const scaleY = (availH - overheadH) / this.naturalHeight;
        this.zoom = Math.max(0.2, Math.min(1.0, Math.min(scaleX, scaleY)));

        const initialW = Math.round(this.naturalWidth * this.zoom);
        const initialH = Math.round(this.naturalHeight * this.zoom) + overheadH;
        const initialLeft = leftSafe + 24;

        const dialogMaker = (typeof UITools !== 'undefined' && typeof UITools.makeDialog === 'function')
          ? UITools.makeDialog
          : (opts => new DialogBox(opts));

        this.mainDialog = dialogMaker({
          title: `${this.currentTitle || 'Source Image'} (${this.naturalWidth}×${this.naturalHeight})`,
          size: [initialW, initialH],
          position: [initialLeft, 40],
          noPadding: true,
          allowTransparency: false,
          allowMaximize: true,
          onClose: () => {
            if (this.overlayDialog) this.overlayDialog.close();
            if (this.solutionDialog) this.solutionDialog.close();
            if (this.welcomeElement) this.welcomeElement.style.display = 'flex';
          }
        });

        const content = this.mainDialog.contentElement;
        content.style.display = 'flex';
        content.style.flexDirection = 'column';
        content.style.width = '100%';
        content.style.height = '100%';

        const toolbar = document.createElement('div');
        toolbar.className = 'fdr-window-toolbar';

        const actionGroup = document.createElement('div');
        actionGroup.className = 'fdr-toolbar-group';

        this.cropBtn = document.createElement('button');
        this.cropBtn.className = 'fdr-btn fdr-btn-sm fdr-btn-accent';
        this.cropBtn.innerHTML = '✂ Crop Region';
        this.cropBtn.onclick = () => this.toggleCropMode();

        const drawStudioBtn = document.createElement('button');
        drawStudioBtn.className = 'fdr-btn fdr-btn-sm fdr-btn-primary';
        drawStudioBtn.innerHTML = '✏️ Open in Studio';
        drawStudioBtn.title = 'Open this image in QuoraMinimalStudio';
        drawStudioBtn.onclick = () => {
          if (typeof QuoraMinimalStudio !== 'undefined' && QuoraMinimalStudio.activeInstance?.rootEl?.isConnected) {
            document.getElementById('qms-spotdiff-modal')?.remove();
            document.getElementById('qms-spotdiff-close-btn')?.remove();
            QuoraMinimalStudio.activeInstance.addImagePlate(this.sourceImage);
          } else if (globalThis._quoraToysAppInstance?.openAppView) {
            globalThis._quoraToysAppInstance.openAppView();
            setTimeout(() => QuoraMinimalStudio.activeInstance?.addImagePlate(this.sourceImage), 60);
          }
        };

        actionGroup.append(this.cropBtn, drawStudioBtn);
        toolbar.append(actionGroup);
        content.appendChild(toolbar);

        this.mainViewport = document.createElement('div');
        this.mainViewport.className = 'fdr-image-viewport';

        this.mainImgElement = document.createElement('img');
        this.mainImgElement.className = 'fdr-main-image';
        this.mainImgElement.src = this.imageSourceUrl;
        this.mainImgElement.style.width = `${Math.round(this.naturalWidth * this.zoom)}px`;
        this.mainImgElement.style.height = `${Math.round(this.naturalHeight * this.zoom)}px`;

        this.cropSurface = document.createElement('div');
        this.cropSurface.className = 'fdr-crop-surface';
        this.cropSurface.style.display = 'none';

        this.selectionBox = document.createElement('div');
        this.selectionBox.className = 'fdr-selection-box';

        this.selectionTooltip = document.createElement('div');
        this.selectionTooltip.className = 'fdr-selection-tooltip';
        this.selectionBox.appendChild(this.selectionTooltip);

        this._bindCropEvents();

        this.mainViewport.append(this.mainImgElement, this.cropSurface, this.selectionBox);
        content.appendChild(this.mainViewport);

        this.setCropMode(true);
      }
  setCropMode(enable) {
    this.isCropMode = enable;
    if (this.cropBtn) {
      this.cropBtn.classList.toggle('active', enable);
      this.cropBtn.textContent = enable ? '✕ Cancel Crop' : '✂ Crop Region';
    }
    if (this.cropSurface) this.cropSurface.style.display = enable ? 'block' : 'none';
  }

  toggleCropMode() {
    this.setCropMode(!this.isCropMode);
  }

  _bindCropEvents() {
      if (this._cropCleanup) { this._cropCleanup(); this._cropCleanup = null; }
      let startX = 0, startY = 0;
      let isDrawing = false;
      const getImgBounds = () => this.mainImgElement.getBoundingClientRect();

      const onDown = (e) => {
        if (!this.isCropMode) return;
        const imgRect = getImgBounds();
        startX = Math.max(0, Math.min(imgRect.width, e.clientX - imgRect.left));
        startY = Math.max(0, Math.min(imgRect.height, e.clientY - imgRect.top));
        isDrawing = true;
        this.selectionBox.style.display = 'block';
        this.selectionBox.style.position = 'fixed';
      };

      const onMove = (e) => {
        if (!isDrawing) return;
        const imgRect = getImgBounds();
        const curX = Math.max(0, Math.min(imgRect.width, e.clientX - imgRect.left));
        const curY = Math.max(0, Math.min(imgRect.height, e.clientY - imgRect.top));
        const x = Math.min(startX, curX);
        const y = Math.min(startY, curY);
        const w = Math.abs(curX - startX);
        const h = Math.abs(curY - startY);

        this.selectionBox.style.left = `${imgRect.left + x}px`;
        this.selectionBox.style.top = `${imgRect.top + y}px`;
        this.selectionBox.style.width = `${w}px`;
        this.selectionBox.style.height = `${h}px`;
        this.selectionTooltip.textContent = `${Math.round(w / this.zoom)} × ${Math.round(h / this.zoom)} px`;
      };

      const onUp = (e) => {
        if (!isDrawing) return;
        isDrawing = false;
        this.selectionBox.style.display = 'none';

        const imgRect = getImgBounds();
        const endX = Math.max(0, Math.min(imgRect.width, e.clientX - imgRect.left));
        const endY = Math.max(0, Math.min(imgRect.height, e.clientY - imgRect.top));
        const dispW = Math.abs(endX - startX);
        const dispH = Math.abs(endY - startY);

        if (dispW > 15 && dispH > 15) {
          this.openCropOverlayWindow({
            x: Math.round(Math.min(startX, endX) / this.zoom),
            y: Math.round(Math.min(startY, endY) / this.zoom),
            width: Math.round(dispW / this.zoom),
            height: Math.round(dispH / this.zoom)
          });
          this.setCropMode(false);
        }
      };

      this.cropSurface.addEventListener('mousedown', onDown);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);

      this._cropCleanup = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
    }

  openCropOverlayWindow(cropRect) {
        this.activeCrop = cropRect;
        if (this.overlayDialog) this.overlayDialog.close();

        const dispCropW = Math.round(cropRect.width * this.zoom);
        const dispCropH = Math.round(cropRect.height * this.zoom);

        const leftSafe = (typeof SidePanel !== 'undefined' && SidePanel.getInstances()?.left?.isOpen)
          ? (SidePanel.getInstances().left.width || 300)
          : 0;

        const overlayLeft = leftSafe + 60;

        const dialogMaker = (typeof UITools !== 'undefined' && typeof UITools.makeDialog === 'function')
          ? UITools.makeDialog
          : (opts => new DialogBox(opts));

        this.overlayDialog = dialogMaker({
          title: `Overlay [${cropRect.width}×${cropRect.height}]`,
          size: [Math.max(360, dispCropW + 4), dispCropH + 32 + 52],
          position: [overlayLeft, 80],
          transparent: true,
          noPadding: true,
          onClose: () => {
            this.stopFlashing();
            this.stopStripes();
            if (this._circleCleanup) { this._circleCleanup(); this._circleCleanup = null; }
            this.overlayDialog = null;
          }
        });

        if (this.overlayDialog.element) {
          this.overlayDialog.element.classList.add('fdr-overlay-dialog');
          this.overlayDialog.element.style.background = 'transparent';
          this.overlayDialog.element.style.backgroundColor = 'transparent';
          this.overlayDialog.element.style.boxShadow = '0 10px 30px rgba(0,0,0,0.6)';
          this.overlayDialog.element.style.border = '2px solid #00e676';
        }

        const content = this.overlayDialog.contentElement;
        if (content) {
          content.style.background = 'transparent';
          content.style.backgroundColor = 'transparent';
          content.style.padding = '0';
          content.style.overflow = 'visible';
        }

        this.overlayViewport = document.createElement('div');
        this.overlayViewport.className = 'fdr-overlay-viewport';
        this.overlayViewport.style.width = `${dispCropW}px`;
        this.overlayViewport.style.height = `${dispCropH}px`;
        this.overlayViewport.style.background = 'transparent';

        this.overlayClippedImg = document.createElement('img');
        this.overlayClippedImg.className = 'fdr-overlay-clipped-img';
        this.overlayClippedImg.src = this.imageSourceUrl;
        this.overlayClippedImg.style.opacity = `${this.currentOpacity}`;

        this.overlaySvgLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.overlaySvgLayer.setAttribute('class', 'fdr-diff-svg-layer');

        this.circleDrawSurface = document.createElement('div');
        this.circleDrawSurface.className = 'fdr-circle-draw-surface';

        this.overlayViewport.append(this.overlayClippedImg, this.overlaySvgLayer, this.circleDrawSurface);
        content.appendChild(this.overlayViewport);

        const toolbar = document.createElement('div');
        toolbar.className = 'fdr-overlay-toolbar';

        const stripeToolbar = document.createElement('div');
        stripeToolbar.className = 'fdr-stripe-toolbar';

        const wRange = document.createElement('input');
        wRange.type = 'range'; wRange.min = '12'; wRange.max = '140'; wRange.value = String(this.stripeWidth);
        wRange.style.width = '68px';
        wRange.oninput = (e) => { this.stripeWidth = parseInt(e.target.value, 10) || 50; this._applyStripeMask(); };

        const sRange = document.createElement('input');
        sRange.type = 'range'; sRange.min = '0'; sRange.max = '160'; sRange.value = String(this.stripeSpeed);
        sRange.style.width = '68px';
        sRange.oninput = (e) => { this.stripeSpeed = parseInt(e.target.value, 10) || 0; };

        const revBtn = document.createElement('button');
        revBtn.className = 'fdr-btn fdr-btn-sm';
        revBtn.textContent = '⇄ Dir';
        revBtn.onclick = () => { this.stripeDirection *= -1; };

        stripeToolbar.append('Width', wRange, 'Speed', sRange, revBtn);

        const stripesBtn = document.createElement('button');
        stripesBtn.className = 'fdr-btn fdr-btn-sm';
        stripesBtn.innerHTML = '▤ Stripes';

        const flashBtn = document.createElement('button');
        flashBtn.className = 'fdr-btn fdr-btn-sm';
        flashBtn.innerHTML = '⚡ Flash';

        const opacityGroup = document.createElement('div');
        opacityGroup.className = 'fdr-opacity-group fdr-opacity-active';

        const opacitySlider = document.createElement('input');
        opacitySlider.type = 'range';
        opacitySlider.min = '0';
        opacitySlider.max = '100';
        opacitySlider.value = String(Math.round(this.currentOpacity * 100));

        const opacityLabel = document.createElement('span');
        opacityLabel.className = 'fdr-opacity-lbl';
        opacityLabel.textContent = `${Math.round(this.currentOpacity * 100)}%`;

        opacitySlider.oninput = (e) => {
          this.activateOpacityMode(opacityGroup, stripesBtn, flashBtn, stripeToolbar);
          const val = parseInt(e.target.value, 10);
          opacityLabel.textContent = `${val}%`;
          this.setOverlayOpacity(val / 100);
        };

        opacityGroup.append(opacitySlider, opacityLabel);

        stripesBtn.onclick = () => {
          if (this.isStripesMode) {
            this.activateOpacityMode(opacityGroup, stripesBtn, flashBtn, stripeToolbar);
            return;
          }
          this.stopFlashing();
          flashBtn.classList.remove('active');
          stripesBtn.classList.add('active');
          opacityGroup.classList.remove('fdr-opacity-active');
          opacityGroup.classList.add('fdr-opacity-inactive');
          stripeToolbar.style.display = 'flex';
          this.startStripes();
        };

        flashBtn.onclick = () => {
          this.stopStripes();
          stripesBtn.classList.remove('active');
          stripeToolbar.style.display = 'none';
          if (this.isFlashing) {
            this.stopFlashing();
            flashBtn.classList.remove('active');
            this.activateOpacityMode(opacityGroup, stripesBtn, flashBtn, stripeToolbar);
          } else {
            opacityGroup.classList.remove('fdr-opacity-active');
            opacityGroup.classList.add('fdr-opacity-inactive');
            this.startFlashing(flashBtn);
          }
        };

        const diffCircleBtn = document.createElement('button');
        diffCircleBtn.className = 'fdr-btn fdr-btn-sm fdr-btn-accent';
        diffCircleBtn.innerHTML = '⭕ Circle Diff';
        diffCircleBtn.onclick = () => this.toggleCircleDiffMode();
        this.diffCircleBtn = diffCircleBtn;

        const sendStudioBtn = document.createElement('button');
        sendStudioBtn.className = 'fdr-btn fdr-btn-sm fdr-btn-primary';
        sendStudioBtn.innerHTML = `🎨 Studio (${this.diffCircles.length})`;
        sendStudioBtn.title = 'Send this comparison and marked differences into the Universal Graphic Studio';
        sendStudioBtn.onclick = () => this.sendToGraphicStudio();
        this.sendStudioBtn = sendStudioBtn;

        toolbar.append(stripesBtn, flashBtn, opacityGroup, diffCircleBtn, sendStudioBtn);
        content.append(toolbar, stripeToolbar);

        this.updateOverlayGeometry();
        this._bindCircleDrawEvents();
        this.renderDiffMarkers();
      }
  activateOpacityMode(opacityGroup, stripesBtn, flashBtn, stripeToolbar) {
    this.stopFlashing();
    this.stopStripes();
    stripesBtn?.classList.remove('active');
    flashBtn?.classList.remove('active');
    if (stripeToolbar) stripeToolbar.style.display = 'none';
    opacityGroup.classList.remove('fdr-opacity-inactive');
    opacityGroup.classList.add('fdr-opacity-active');
  }

  updateOverlayGeometry() {
    if (!this.overlayViewport || !this.activeCrop || !this.overlayClippedImg) return;
    const { x, y, width, height } = this.activeCrop;
    this.overlayViewport.style.width = `${Math.round(width * this.zoom)}px`;
    this.overlayViewport.style.height = `${Math.round(height * this.zoom)}px`;
    this.overlayClippedImg.style.width = `${Math.round(this.naturalWidth * this.zoom)}px`;
    this.overlayClippedImg.style.height = `${Math.round(this.naturalHeight * this.zoom)}px`;
    this.overlayClippedImg.style.left = `${Math.round(-x * this.zoom)}px`;
    this.overlayClippedImg.style.top = `${Math.round(-y * this.zoom)}px`;
  }

  setOverlayOpacity(val) {
    this.currentOpacity = Math.max(0, Math.min(1, val));
    if (this.overlayClippedImg) {
      this.overlayClippedImg.style.opacity = `${this.currentOpacity}`;
    }
  }

  startFlashing(btn) {
    this.stopFlashing();
    this.stopStripes();
    this.isFlashing = true;
    if (btn) btn.classList.add('active');

    let state = false;
    this.flashInterval = setInterval(() => {
      state = !state;
      if (this.overlayClippedImg) {
        this.overlayClippedImg.style.opacity = state ? '1.0' : '0.05';
      }
    }, 600);
  }

  stopFlashing() {
    if (this.flashInterval) {
      clearInterval(this.flashInterval);
      this.flashInterval = null;
    }
    this.isFlashing = false;
    if (this.overlayClippedImg) {
      this.overlayClippedImg.style.opacity = `${this.currentOpacity}`;
    }
  }

  startStripes() {
    this.stopFlashing();
    this.stopStripes();
    this.isStripesMode = true;
    this.stripeRunning = true;
    if (this.overlayClippedImg) this.overlayClippedImg.style.opacity = '1.0';

    this._applyStripeMask();

    let lastTime = performance.now();
    const loop = (currentTime) => {
      if (!this.isStripesMode || !this.stripeRunning) return;
      const dt = Math.min(0.1, (currentTime - lastTime) / 1000);
      lastTime = currentTime;

      const cycle = (this.stripeWidth || 50) * 2;
      this.stripeOffset = (this.stripeOffset + dt * this.stripeSpeed * this.stripeDirection) % cycle;
      this._updateStripePosition();
      this.stripeRafId = requestAnimationFrame(loop);
    };
    this.stripeRafId = requestAnimationFrame(loop);
  }

  stopStripes() {
    if (this.stripeRafId) {
      cancelAnimationFrame(this.stripeRafId);
      this.stripeRafId = null;
    }
    this.isStripesMode = false;
    this.stripeRunning = false;
    this._clearStripeMask();
    if (this.overlayClippedImg) this.overlayClippedImg.style.opacity = `${this.currentOpacity}`;
  }

  _applyStripeMask() {
    if (!this.overlayViewport) return;
    const w = this.stripeWidth || 50;
    const cycle = w * 2;
    const grad = `linear-gradient(90deg, #000 0px, #000 ${w}px, transparent ${w}px, transparent ${cycle}px)`;
    this.overlayViewport.style.webkitMaskImage = grad;
    this.overlayViewport.style.maskImage = grad;
    this.overlayViewport.style.webkitMaskSize = `${cycle}px 100%`;
    this.overlayViewport.style.maskSize = `${cycle}px 100%`;
    this.overlayViewport.style.webkitMaskRepeat = 'repeat-x';
    this.overlayViewport.style.maskRepeat = 'repeat-x';
    this._updateStripePosition();
  }

  _updateStripePosition() {
    if (!this.overlayViewport) return;
    this.overlayViewport.style.webkitMaskPosition = `${this.stripeOffset}px 0`;
    this.overlayViewport.style.maskPosition = `${this.stripeOffset}px 0`;
  }

  _clearStripeMask() {
    if (!this.overlayViewport) return;
    this.overlayViewport.style.webkitMaskImage = '';
    this.overlayViewport.style.maskImage = '';
  }

  nudgeOverlay(dx, dy) {
    if (!this.overlayDialog || !this.overlayDialog.element) return;
    const curLeft = parseFloat(this.overlayDialog.element.style.left) || 0;
    const curTop = parseFloat(this.overlayDialog.element.style.top) || 0;
    this.overlayDialog.element.style.left = `${curLeft + dx}px`;
    this.overlayDialog.element.style.top = `${curTop + dy}px`;
    if (this.solutionDialog) this.renderSolutionCanvas();
  }

  setCircleDiffMode(enable) {
    this.isCircleDiffMode = enable;
    if (this.diffCircleBtn) {
      this.diffCircleBtn.classList.toggle('active', enable);
      this.diffCircleBtn.innerHTML = enable ? '✕ Exit Diff' : '⭕ Circle Diff';
    }
    if (this.circleDrawSurface) this.circleDrawSurface.style.display = enable ? 'block' : 'none';
  }

  toggleCircleDiffMode() {
    this.setCircleDiffMode(!this.isCircleDiffMode);
  }

  _bindCircleDrawEvents() {
      if (this._circleCleanup) { this._circleCleanup(); this._circleCleanup = null; }
      let p1 = null;
      let isDrawing = false;
      let previewGroup = null;

      const onDown = (e) => {
        if (!this.isCircleDiffMode) return;
        const rect = this.overlayViewport.getBoundingClientRect();
        p1 = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        isDrawing = true;
        previewGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        this.overlaySvgLayer.appendChild(previewGroup);
        e.preventDefault();
      };

      const onMove = (e) => {
        if (!isDrawing || !p1) return;
        const rect = this.overlayViewport.getBoundingClientRect();
        const p2 = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        const diam = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const radius = diam / 2;
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;

        previewGroup.innerHTML = `
          <circle cx="${midX}" cy="${midY}" r="${radius}" fill="rgba(0, 230, 118, 0.2)" stroke="${this.solutionOutlineColor}" stroke-width="${this.solutionOutlineWidth}" stroke-dasharray="4,3" />
        `;
      };

      const onUp = (e) => {
        if (!isDrawing || !p1) return;
        isDrawing = false;
        const rect = this.overlayViewport.getBoundingClientRect();
        const p2 = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        if (previewGroup) previewGroup.remove();

        const diam = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (diam >= 8) {
          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;
          const diffRecord = {
            id: 'diff_' + Date.now(),
            cropX: midX / this.zoom,
            cropY: midY / this.zoom,
            radius: (diam / 2) / this.zoom,
            dragX: midX / this.zoom,
            dragY: midY / this.zoom,
            color: this.solutionOutlineColor
          };
          this.diffCircles.push(diffRecord);
          this.selectedDiffId = diffRecord.id;
          this.renderDiffMarkers();
          if (this.solutionDialog) this.renderSolutionCanvas();
        }
      };

      this.circleDrawSurface.addEventListener('mousedown', onDown);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);

      this._circleCleanup = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
    }
  undoLastDiff() {
    if (this.diffCircles.length > 0) {
      this.diffCircles.pop();
      this.selectedDiffId = this.diffCircles.length ? this.diffCircles[this.diffCircles.length - 1].id : null;
      this.renderDiffMarkers();
      if (this.solutionDialog) this.renderSolutionCanvas();
    }
  }

  deleteSelectedDiff() {
    if (!this.selectedDiffId) return;
    this.diffCircles = this.diffCircles.filter(d => d.id !== this.selectedDiffId);
    this.selectedDiffId = this.diffCircles.length ? this.diffCircles[this.diffCircles.length - 1].id : null;
    this.renderDiffMarkers();
    if (this.solutionDialog) this.renderSolutionCanvas();
  }

  moveSelectedDiffLayer(delta) {
    if (!this.selectedDiffId) return;
    const idx = this.diffCircles.findIndex(d => d.id === this.selectedDiffId);
    if (idx === -1) return;
    let target = Math.max(0, Math.min(this.diffCircles.length - 1, idx + delta));
    const item = this.diffCircles.splice(idx, 1)[0];
    this.diffCircles.splice(target, 0, item);
    this.renderDiffMarkers();
    if (this.solutionDialog) this.renderSolutionCanvas();
  }

  renderDiffMarkers() {
      if (this.sendStudioBtn) {
        this.sendStudioBtn.innerHTML = `🎨 Studio (${this.diffCircles.length})`;
      }
      if (!this.overlaySvgLayer) return;
      this.overlaySvgLayer.innerHTML = '';
      this.diffCircles.forEach((diff, idx) => {
        const cx = diff.cropX * this.zoom;
        const cy = diff.cropY * this.zoom;
        const r = diff.radius * this.zoom;
        const col = diff.color || this.solutionOutlineColor;
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.innerHTML = `
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="rgba(0, 230, 118, 0.15)" stroke="${col}" stroke-width="${this.solutionOutlineWidth}" />
          <circle cx="${cx}" cy="${cy}" r="2" fill="${col}" />
          <text x="${cx + r + 4}" y="${cy + 4}" font-family="monospace" font-size="11" font-weight="bold" fill="${col}">#${idx + 1}</text>
        `;
        this.overlaySvgLayer.appendChild(g);
      });
    }
  _getCanvasTransform() {
    const crop = this.activeCrop || { x: 0, y: 0, width: this.naturalWidth, height: this.naturalHeight };
    const w = crop.width;
    const h = crop.height;

    let minX = 0, minY = 0, maxX = w, maxY = h;
    const strokePad = (this.solutionOutlineWidth / 2) + 2;

    this.diffCircles.forEach(diff => {
      const r = diff.radius;
      const ang = (Math.hypot(diff.dragX - diff.cropX, diff.dragY - diff.cropY) >= 0.5)
        ? Math.atan2(diff.dragY - diff.cropY, diff.dragX - diff.cropX) + Math.PI / 2
        : 0;

      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const c1x = diff.dragX - r * cosA;
      const c1y = diff.dragY - r * sinA;
      const c2x = diff.dragX + r * cosA;
      const c2y = diff.dragY + r * sinA;

      minX = Math.min(minX, c1x - r - strokePad, c2x - r - strokePad);
      maxX = Math.max(maxX, c1x + r + strokePad, c2x + r + strokePad);
      minY = Math.min(minY, c1y - r - strokePad, c2y - r - strokePad);
      maxY = Math.max(maxY, c1y + r + strokePad, c2y + r + strokePad);
    });

    const margin = 4;
    minX = Math.floor(minX - margin);
    minY = Math.floor(minY - margin);
    maxX = Math.ceil(maxX + margin);
    maxY = Math.ceil(maxY + margin);

    return {
      canvasWidth: Math.round(maxX - minX),
      canvasHeight: Math.round(maxY - minY),
      offsetX: -minX,
      offsetY: -minY,
      cropW: w,
      cropH: h,
      cropX: crop.x,
      cropY: crop.y
    };
  }

  renderSolutionCanvas() {
    if (!this.solutionCanvas || !this.sourceImage) return;

    const tf = this._getCanvasTransform();
    const w = tf.cropW, h = tf.cropH;
    this.solutionCanvas.width = tf.canvasWidth;
    this.solutionCanvas.height = tf.canvasHeight;
    const ctx = this.solutionCanvas.getContext('2d');

    const makeSnap = (sx, sy) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(this.sourceImage, sx, sy, w, h, 0, 0, w, h);
      return c;
    };

    const cropCanvas = makeSnap(tf.cropX, tf.cropY);
    let baseOriginX = tf.cropX, baseOriginY = tf.cropY;
    if (this.overlayDialog && this.overlayViewport && this.mainImgElement) {
      const mainRect = this.mainImgElement.getBoundingClientRect();
      const ovRect = this.overlayViewport.getBoundingClientRect();
      baseOriginX = (ovRect.left - mainRect.left) / this.zoom;
      baseOriginY = (ovRect.top - mainRect.top) / this.zoom;
    }
    const baseCanvas = makeSnap(baseOriginX, baseOriginY);

    ctx.clearRect(0, 0, tf.canvasWidth, tf.canvasHeight);
    if (this.solutionBgMode === 'gradient') {
      const grad = ctx.createLinearGradient(0, 0, tf.canvasWidth, tf.canvasHeight);
      grad.addColorStop(0, '#090d16');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, tf.canvasWidth, tf.canvasHeight);
    } else if (this.solutionBgMode === 'color') {
      ctx.fillStyle = this.solutionBgColor;
      ctx.fillRect(0, 0, tf.canvasWidth, tf.canvasHeight);
    }

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#000000';
    ctx.fillRect(tf.offsetX, tf.offsetY, w, h);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(tf.offsetX, tf.offsetY, w, h);
    ctx.clip();
    if (this.solutionBlur > 0) ctx.filter = `blur(${this.solutionBlur}px)`;
    ctx.drawImage(cropCanvas, tf.offsetX, tf.offsetY);
    if (this.solutionDarken > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${this.solutionDarken})`;
      ctx.fillRect(tf.offsetX, tf.offsetY, w, h);
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tf.offsetX, tf.offsetY, w, h);

    this.diffCircles.forEach(diff => {
      const ox = diff.cropX + tf.offsetX, oy = diff.cropY + tf.offsetY;
      const dx = diff.dragX + tf.offsetX, dy = diff.dragY + tf.offsetY;
      const r = diff.radius;
      const col = diff.color || this.solutionOutlineColor;

      if (this.solutionBlendAnchor) {
        this._drawClippedCircle(ctx, cropCanvas, ox, oy, r, ox - diff.cropX, oy - diff.cropY, 1.0);
        this._drawClippedCircle(ctx, baseCanvas, ox, oy, r, ox - diff.cropX, oy - diff.cropY, 0.5);
      }

      if (Math.hypot(dx - ox, dy - oy) > r * 1.05) {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const ang = Math.hypot(diff.dragX - diff.cropX, diff.dragY - diff.cropY) >= 0.5
        ? Math.atan2(diff.dragY - diff.cropY, diff.dragX - diff.cropX) + Math.PI / 2 : 0;
      const cosA = Math.cos(ang), sinA = Math.sin(ang);
      const c1x = dx - r * cosA, c1y = dy - r * sinA;
      const c2x = dx + r * cosA, c2y = dy + r * sinA;

      this._drawClippedCircle(ctx, cropCanvas, c1x, c1y, r, c1x - diff.cropX, c1y - diff.cropY);
      this._drawClippedCircle(ctx, baseCanvas, c2x, c2y, r, c2x - diff.cropX, c2y - diff.cropY);

      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = this.solutionOutlineWidth;
      [[c1x, c1y], [c2x, c2y]].forEach(([cx, cy]) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();
    });
  }
  openSolutionStudio() {
    if (this.solutionDialog) {
      this.solutionDialog.bringToFront();
      this.renderSolutionCanvas();
      return;
    }

    const dialogMaker = (typeof UITools !== 'undefined' && typeof UITools.makeDialog === 'function')
      ? UITools.makeDialog
      : (opts => new DialogBox(opts));

    this.solutionDialog = dialogMaker({
      title: `Difference Solution Studio (${this.diffCircles.length} Spotted)`,
      size: [880, 620],
      position: [60, 60],
      noPadding: true,
      allowMaximize: true,
      onClose: () => {
        this.solutionDialog = null;
      }
    });

    const root = document.createElement('div');
    root.className = 'fdr-solution-studio';

    const toolbar = document.createElement('div');
    toolbar.className = 'fdr-solution-toolbar';

    const bgToggleBtn = document.createElement('button');
    bgToggleBtn.className = 'fdr-btn fdr-btn-sm';
    bgToggleBtn.innerHTML = `🔲 Bg: ${this.solutionBgMode.toUpperCase()}`;
    bgToggleBtn.title = 'Toggle background: Transparent (default), Dark Gradient, or Solid Color';
    bgToggleBtn.onclick = () => {
      const cycle = { transparent: 'gradient', gradient: 'color', color: 'transparent' };
      this.solutionBgMode = cycle[this.solutionBgMode] || 'transparent';
      bgToggleBtn.innerHTML = `🔲 Bg: ${this.solutionBgMode.toUpperCase()}`;
      this.renderSolutionCanvas();
    };

    const copyBtn = document.createElement('button');
    copyBtn.className = 'fdr-btn fdr-btn-sm fdr-btn-primary';
    copyBtn.innerHTML = '📋 Copy Image';
    copyBtn.onclick = () => {
      this.solutionCanvas.toBlob(blob => {
        if (!blob) return;
        navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => {
          copyBtn.textContent = '✓ Copied PNG!';
          setTimeout(() => { copyBtn.textContent = '📋 Copy Image'; }, 1500);
        });
      });
    };

    toolbar.append(bgToggleBtn, copyBtn);
    root.appendChild(toolbar);

    const vp = document.createElement('div');
    vp.className = 'fdr-solution-viewport';
    this.solutionCanvas = document.createElement('canvas');
    this.solutionCanvas.className = 'fdr-solution-canvas';
    vp.appendChild(this.solutionCanvas);
    root.appendChild(vp);

    this.solutionDialog.contentElement.appendChild(root);
    this.renderSolutionCanvas();
  }

  static launchInSitu() {
    const existingHud = document.getElementById('quoratoys-insitu-hud');
    if (existingHud) {
      existingHud.remove();
      return;
    }

    const hud = document.createElement('div');
    hud.id = 'quoratoys-insitu-hud';
    hud.style.cssText = `
      position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
      z-index: 2147483647; background: rgba(15, 23, 42, 0.94);
      color: #00e676; border: 1.5px solid #00e676; border-radius: 30px;
      padding: 6px 18px; font-family: monospace; font-size: 12px; font-weight: bold;
      box-shadow: 0 10px 30px rgba(0,0,0,0.8), 0 0 18px rgba(0, 230, 118, 0.35);
      display: flex; align-items: center; gap: 12px; backdrop-filter: blur(10px);
      user-select: none;
    `;
    hud.innerHTML = `
      <span>🧩 QuoraToys Active: Click any puzzle image on this page to compare</span>
      <button id="qt-hud-close" style="background:#334155; color:#fff; border:none; border-radius:50%; width:18px; height:18px; cursor:pointer; font-size:10px;">✕</button>
    `;
    document.body.appendChild(hud);

    let activeHoverImg = null;

    const onHover = (e) => {
      const target = e.target;
      if (target && target.tagName === 'IMG' && target.offsetWidth > 60 && target.offsetHeight > 60) {
        if (activeHoverImg && activeHoverImg !== target) {
          activeHoverImg.style.outline = activeHoverImg._origOutline || '';
        }
        activeHoverImg = target;
        activeHoverImg._origOutline = activeHoverImg.style.outline;
        activeHoverImg.style.outline = '3px solid #00e676';
        activeHoverImg.style.cursor = 'crosshair';
      } else if (activeHoverImg && (!target || target.tagName !== 'IMG')) {
        activeHoverImg.style.outline = activeHoverImg._origOutline || '';
        activeHoverImg = null;
      }
    };

    const onClick = (e) => {
      const target = e.target;
      if (target && target.tagName === 'IMG' && target.offsetWidth > 60 && target.offsetHeight > 60) {
        e.preventDefault();
        e.stopPropagation();
        cleanup();

        const host = document.createElement('div');
        host.id = 'quoratoys-insitu-host';
        host.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 2147483640;';
        document.body.appendChild(host);

        const app = new QuoraToys();
        window.quoraToysInstance = app;
        app.run({ container: host }).then(() => {
          app.loadImageFromUrl(target.src, target.alt || 'Quora Puzzle');
        });
      }
    };

    const cleanup = () => {
      document.removeEventListener('mousemove', onHover, true);
      document.removeEventListener('click', onClick, true);
      if (activeHoverImg) activeHoverImg.style.outline = activeHoverImg._origOutline || '';
      hud.remove();
    };

    document.addEventListener('mousemove', onHover, true);
    document.addEventListener('click', onClick, true);
    document.getElementById('qt-hud-close').onclick = cleanup;
  }

  sendToGraphicStudio() {
        if (!this.sourceImage || !this.activeCrop) return;

        let baseOrigin = { x: this.activeCrop.x, y: this.activeCrop.y };
        if (this.overlayDialog && this.overlayViewport && this.mainImgElement) {
          const mainRect = this.mainImgElement.getBoundingClientRect();
          const ovRect = this.overlayViewport.getBoundingClientRect();
          baseOrigin = {
            x: Math.round((ovRect.left - mainRect.left) / this.zoom),
            y: Math.round((ovRect.top - mainRect.top) / this.zoom)
          };
        }

        const payload = {
          sourceImage: this.sourceImage,
          activeCrop: this.activeCrop,
          baseOrigin,
          diffCircles: this.diffCircles
        };

        if (typeof this.env?.onSendToStudio === 'function') {
          if (this.overlayDialog) this.overlayDialog.close();
          if (this.mainDialog) this.mainDialog.close();
          if (this.solutionDialog) this.solutionDialog.close();
          this.env.onSendToStudio(payload);
          return;
        }

        if (typeof QuoraMinimalStudio !== 'undefined' && QuoraMinimalStudio.activeInstance?.rootEl?.isConnected) {
          document.getElementById('qms-spotdiff-modal')?.remove();
          document.getElementById('qms-spotdiff-close-btn')?.remove();
          QuoraMinimalStudio.activeInstance.importSpotDiffDataset(payload);
          return;
        }

        if (globalThis._quoraToysAppInstance?.openAppView) {
          globalThis._quoraToysAppInstance.openAppView();
          setTimeout(() => QuoraMinimalStudio.activeInstance?.importSpotDiffDataset(payload), 120);
        }
      }
  _drawClippedCircle(ctx, img, cx, cy, r, drawX, drawY, alpha = 1.0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    if (alpha !== 1.0) ctx.globalAlpha = alpha;
    ctx.drawImage(img, drawX, drawY);
    ctx.restore();
  }

  _ensureStyles() {
      if (typeof applyCss !== 'function') return;
      applyCss(`
        .fdr-welcome-screen { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:18px; padding:28px 20px; overflow-y:auto; color:#f8fafc; font-family:system-ui,-apple-system,sans-serif; }
        .fdr-brand-banner { display:flex; align-items:center; gap:10px; }
        .fdr-brand-icon { font-size:26px; }
        .fdr-brand-title { font-size:22px; font-weight:800; color:#f8fafc; display:flex; align-items:center; gap:8px; }
        .fdr-brand-badge { font-size:11px; font-weight:700; color:#00e676; background:rgba(0,230,118,0.14); border:1px solid rgba(0,230,118,0.4); border-radius:12px; padding:2px 9px; }
        .fdr-dropzone { max-width:600px; width:100%; background:rgba(15,23,42,0.85); border:2px dashed rgba(0,242,254,0.4); border-radius:16px; padding:26px 22px; text-align:center; cursor:pointer; transition:border-color 0.16s ease, box-shadow 0.16s ease; }
        .fdr-dropzone:hover, .fdr-dropzone.drag-active { border-color:#00e676; box-shadow:0 0 28px rgba(0,230,118,0.22); }
        .fdr-dropzone-icon { font-size:38px; margin-bottom:8px; }
        .fdr-dropzone-title { font-size:17px; font-weight:800; color:#f8fafc; margin-bottom:6px; }
        .fdr-dropzone-subtitle { font-size:12.5px; color:#94a3b8; line-height:1.55; margin-bottom:16px; }
        .fdr-dropzone-actions { display:flex; gap:8px; justify-content:center; flex-wrap:wrap; }
        .fdr-docs-card { max-width:600px; width:100%; background:rgba(15,23,42,0.72); border:1px solid rgba(255,255,255,0.1); border-radius:12px; padding:14px 16px; font-size:12px; color:#cbd5e1; line-height:1.55; }
        .fdr-docs-header { font-weight:800; color:#00f2fe; margin-bottom:6px; }
        .fdr-btn { background:rgba(255,255,255,0.06); color:#e2e8f0; border:1px solid rgba(255,255,255,0.16); border-radius:8px; padding:6px 12px; font-size:12px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px; transition:all 0.14s ease; }
        .fdr-btn:hover { background:rgba(0,242,254,0.16); border-color:#00f2fe; color:#fff; }
        .fdr-btn.active { background:rgba(0,230,118,0.22); border-color:#00e676; color:#00e676; }
        .fdr-btn-sm { padding:4px 9px; font-size:11px; border-radius:7px; }
        .fdr-btn-primary { background:#238636; border-color:#2ea043; color:#fff; }
        .fdr-btn-primary:hover { background:#2ea043; }
        .fdr-btn-accent { background:rgba(0,230,118,0.14); border-color:rgba(0,230,118,0.5); color:#00e676; }
        .fdr-window-toolbar { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 10px; background:rgba(15,23,42,0.96); border-bottom:1px solid rgba(255,255,255,0.1); flex-shrink:0; }
        .fdr-toolbar-group { display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap; }
        .fdr-image-viewport { position:relative; flex:1; overflow:auto; background:#070a13; display:flex; align-items:flex-start; justify-content:flex-start; user-select:none; }
        .fdr-main-image { display:block; pointer-events:none; user-select:none; }
        .fdr-crop-surface { position:absolute; inset:0; cursor:crosshair; z-index:10; }
        .fdr-selection-box { display:none; position:fixed; border:2px dashed #00e676; background:rgba(0,230,118,0.16); pointer-events:none; z-index:2147483640; box-sizing:border-box; }
        .fdr-selection-tooltip { position:absolute; top:-24px; left:0; background:rgba(7,10,19,0.94); color:#00e676; border:1px solid #00e676; border-radius:6px; padding:1px 7px; font-family:monospace; font-size:11px; font-weight:700; white-space:nowrap; }
        .fdr-overlay-viewport { position:relative; overflow:hidden; user-select:none; }
        .fdr-overlay-clipped-img { position:absolute; top:0; left:0; pointer-events:none; user-select:none; }
        .fdr-diff-svg-layer { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:12; overflow:visible; }
        .fdr-circle-draw-surface { position:absolute; inset:0; display:none; cursor:crosshair; z-index:20; }
        .fdr-overlay-toolbar { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; padding:6px 8px; background:rgba(11,17,32,0.95); border-top:1px solid rgba(255,255,255,0.12); }
        .fdr-stripe-toolbar { display:none; align-items:center; gap:8px; flex-wrap:wrap; padding:5px 8px; background:rgba(7,10,19,0.96); border-top:1px solid rgba(0,242,254,0.22); font-family:monospace; font-size:10.5px; color:#94a3b8; }
        .fdr-opacity-group { display:inline-flex; align-items:center; gap:5px; }
        .fdr-opacity-inactive { opacity:0.45; }
        .fdr-opacity-lbl { font-family:monospace; font-size:10.5px; color:#00f2fe; min-width:30px; }
        .fdr-solution-studio { display:flex; flex-direction:column; width:100%; height:100%; background:#070a13; }
        .fdr-solution-toolbar { display:flex; align-items:center; gap:8px; padding:7px 10px; background:rgba(15,23,42,0.95); border-bottom:1px solid rgba(255,255,255,0.1); }
        .fdr-solution-viewport { flex:1; overflow:auto; display:flex; align-items:center; justify-content:center; padding:16px; }
        .fdr-solution-canvas { max-width:100%; height:auto; display:block; }
      `, 'QuoraToysSpotDiffStyles');
    }

  destroy() {
      this.stopFlashing();
      this.stopStripes();
      if (this._cropCleanup) { this._cropCleanup(); this._cropCleanup = null; }
      if (this._circleCleanup) { this._circleCleanup(); this._circleCleanup = null; }
      (this._cleanups || []).forEach(fn => { try { fn(); } catch (e) {} });
      this._cleanups = [];
      [this.overlayDialog, this.solutionDialog, this.helpDialog, this.mainDialog].forEach(dlg => {
        try { dlg?.close?.(); } catch (e) {}
      });
      this.overlayDialog = this.solutionDialog = this.helpDialog = this.mainDialog = null;
    }
}

globalThis.QuoraToys = QuoraToys;
if (typeof module !== 'undefined' && module.exports) module.exports = QuoraToys;