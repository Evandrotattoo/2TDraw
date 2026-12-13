/**
 * 2T Draw — Canvas & Artboard Engine
 * Responsividade 1:1 estilo CorelDRAW X7:
 * - Zoom natural e fluido pelo Scroll do Mouse apontando para o cursor (sem necessidade de segurar Ctrl)
 * - Pan com botão do meio (Scroll pressionado) ou barra de espaço
 * - Matriz de coordenadas precisa com CTM (Current Transformation Matrix) do SVG
 * - Réguas dinâmicas milimétricas sincronizadas com a posição real da tela
 */

class DrawCanvas {
  constructor() {
    this.viewport = document.getElementById('canvas-viewport');
    this.workspaceArea = document.getElementById('canvas-workspace');
    this.pageWrapper = document.getElementById('page-wrapper');
    this.svg = document.getElementById('vector-canvas');
    this.objectsLayer = document.getElementById('drawing-objects-layer');
    this.guidelinesLayer = document.getElementById('guidelines-layer');
    this.transformLayer = document.getElementById('transform-overlay-layer');
    this.previewLayer = document.getElementById('drawing-preview-layer');
    this.measureLayer = document.getElementById('measure-overlay-layer');
    
    this.rulerHCanvas = document.getElementById('ruler-horizontal');
    this.rulerVCanvas = document.getElementById('ruler-vertical');
    this.rulerH = this.rulerHCanvas ? this.rulerHCanvas.getContext('2d') : null;
    this.rulerV = this.rulerVCanvas ? this.rulerVCanvas.getContext('2d') : null;
    
    // Dimensões da Página (Padrão A4: 210 x 297 mm)
    this.unit = 'mm';
    this.pageWidthMM = 210;
    this.pageHeightMM = 297;
    this.orientation = 'portrait';
    
    // 1 mm = ~3.779528 px (96 DPI)
    this.MM_TO_PX = 3.779528;
    this.zoom = 1.0; // 100%
    
    this.isPanning = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.spacebarDown = false;
    
    this.initCanvasSize();
    this.initRulers();
    this.bindEvents();
    setTimeout(() => this.zoomFit(), 50);
  }

  toPx(val, unit = this.unit) {
    if (unit === 'mm') return val * this.MM_TO_PX;
    if (unit === 'cm') return val * 10 * this.MM_TO_PX;
    if (unit === 'in') return val * 25.4 * this.MM_TO_PX;
    return val;
  }

  fromPx(px, unit = this.unit) {
    if (unit === 'mm') return px / this.MM_TO_PX;
    if (unit === 'cm') return (px / this.MM_TO_PX) / 10;
    if (unit === 'in') return (px / this.MM_TO_PX) / 25.4;
    return px;
  }

  updateWorkspaceSize() {
    if (!this.workspaceArea) return;
    const widthPx = Math.round(this.toPx(this.pageWidthMM, 'mm'));
    const heightPx = Math.round(this.toPx(this.pageHeightMM, 'mm'));

    const scaledW = widthPx * this.zoom;
    const scaledH = heightPx * this.zoom;

    const vpW = this.viewport.clientWidth || 1000;
    const vpH = this.viewport.clientHeight || 800;

    // Buffer livre de espaço de trabalho (pasteboard estilo CorelDRAW):
    // Garante que o usuário possa rolar para além de qualquer borda (superior, inferior, esquerda, direita)
    const bufferW = Math.max(vpW * 0.9, 1500);
    const bufferH = Math.max(vpH * 0.9, 1500);

    const totalW = Math.round(scaledW + bufferW * 2);
    const totalH = Math.round(scaledH + bufferH * 2);

    this.workspaceArea.style.width = `${totalW}px`;
    this.workspaceArea.style.height = `${totalH}px`;
  }

  initCanvasSize() {
    const widthPx = Math.round(this.toPx(this.pageWidthMM, 'mm'));
    const heightPx = Math.round(this.toPx(this.pageHeightMM, 'mm'));
    
    // A prancheta tem as dimensões nativas em px
    this.pageWrapper.style.width = `${widthPx}px`;
    this.pageWrapper.style.height = `${heightPx}px`;
    
    // Zoom aplicado de forma limpa via CSS transform (sem distorcer o SVG)
    this.pageWrapper.style.transformOrigin = 'center center';
    this.pageWrapper.style.transform = `scale(${this.zoom})`;
    
    this.svg.setAttribute('viewBox', `0 0 ${widthPx} ${heightPx}`);
    this.svg.setAttribute('width', `${widthPx}`);
    this.svg.setAttribute('height', `${heightPx}`);
    
    this.updateWorkspaceSize();
    this.updateZoomLabel();
    this.drawRulers();
    this.onZoomChange();
  }

  setPagePreset(preset) {
    if (preset === 'a4') {
      this.pageWidthMM = 210;
      this.pageHeightMM = 297;
    } else if (preset === 'a3') {
      this.pageWidthMM = 297;
      this.pageHeightMM = 420;
    } else if (preset === 'letter') {
      this.pageWidthMM = 216;
      this.pageHeightMM = 279;
    } else if (preset === 'tattoo') {
      this.pageWidthMM = 210;
      this.pageHeightMM = 300;
    } else if (preset === 'instagram') {
      this.pageWidthMM = 1080 / this.MM_TO_PX;
      this.pageHeightMM = 1080 / this.MM_TO_PX;
    }

    if (this.orientation === 'landscape' && this.pageWidthMM < this.pageHeightMM) {
      const tmp = this.pageWidthMM;
      this.pageWidthMM = this.pageHeightMM;
      this.pageHeightMM = tmp;
    }
    
    this.updateInputs();
    this.initCanvasSize();
    this.zoomFit();
  }

  setOrientation(orient) {
    this.orientation = orient;
    if ((orient === 'landscape' && this.pageWidthMM < this.pageHeightMM) ||
        (orient === 'portrait' && this.pageWidthMM > this.pageHeightMM)) {
      const tmp = this.pageWidthMM;
      this.pageWidthMM = this.pageHeightMM;
      this.pageHeightMM = tmp;
    }
    this.updateInputs();
    this.initCanvasSize();
    this.zoomFit();
  }

  updateInputs() {
    const wInp = document.getElementById('page-width-input');
    const hInp = document.getElementById('page-height-input');
    if (wInp) wInp.value = Math.round(this.fromPx(this.toPx(this.pageWidthMM, 'mm')));
    if (hInp) hInp.value = Math.round(this.fromPx(this.toPx(this.pageHeightMM, 'mm')));
    
    const btnPort = document.getElementById('btn-orient-portrait');
    const btnLand = document.getElementById('btn-orient-landscape');
    if (btnPort && btnLand) {
      btnPort.classList.toggle('active', this.orientation === 'portrait');
      btnLand.classList.toggle('active', this.orientation === 'landscape');
    }
  }

  /**
   * Notifica a ferramenta ativa sobre a mudança de zoom para redimensionar nós e alças
   */
  onZoomChange() {
    if (window.app && window.app.tools) {
      if (window.app.tools.currentTool === 'shape') {
        window.app.tools.renderNodeOverlay();
      } else if (window.app.tools.selectedElements && window.app.tools.selectedElements.length > 0) {
        window.app.tools.updateTransformOverlay();
      }
    }
  }

  /**
   * Zoom responsivo estilo Corel:
   * Mantém o ponto sob o cursor do mouse parado enquanto aumenta ou diminui o zoom!
   */
  setZoomAtPoint(newZoom, clientX, clientY) {
    const clampedZoom = Math.min(Math.max(newZoom, 0.15), 10.0);
    if (clampedZoom === this.zoom) return;

    // 1. Ponto exato da prancheta SVG que está sob o cursor antes do zoom
    const pt = this.clientToSvg(clientX, clientY);

    this.zoom = clampedZoom;
    this.pageWrapper.style.transform = `scale(${this.zoom})`;
    this.updateWorkspaceSize();
    this.updateZoomLabel();

    // 2. Ajusta o scroll de modo que o mesmo ponto continue sob o cursor
    if (pt) {
      const svgRect = this.svg.getBoundingClientRect();
      const currentScreenX = svgRect.left + (pt.x * this.zoom);
      const currentScreenY = svgRect.top + (pt.y * this.zoom);

      this.viewport.scrollLeft += (currentScreenX - clientX);
      this.viewport.scrollTop += (currentScreenY - clientY);
    }

    this.drawRulers();
    this.onZoomChange();
  }

  setZoom(newZoom) {
    const vRect = this.viewport.getBoundingClientRect();
    this.setZoomAtPoint(newZoom, vRect.left + vRect.width / 2, vRect.top + vRect.height / 2);
  }

  zoomIn() {
    this.setZoom(this.zoom * 1.25);
  }

  zoomOut() {
    this.setZoom(this.zoom * 0.8);
  }

  zoomFit() {
    const vRect = this.viewport.getBoundingClientRect();
    const margin = 80;
    const availW = Math.max(100, vRect.width - margin);
    const availH = Math.max(100, vRect.height - margin);
    const pageWPx = this.toPx(this.pageWidthMM, 'mm');
    const pageHPx = this.toPx(this.pageHeightMM, 'mm');
    
    const scale = Math.min(availW / pageWPx, availH / pageHPx, 2.0);
    this.zoom = Math.max(0.2, scale);
    this.initCanvasSize();
    
    setTimeout(() => {
      this.centerPageInViewport();
    }, 20);
  }

  centerPageInViewport() {
    this.viewport.scrollLeft = (this.viewport.scrollWidth - this.viewport.clientWidth) / 2;
    this.viewport.scrollTop = (this.viewport.scrollHeight - this.viewport.clientHeight) / 2;
    this.drawRulers();
  }

  updateZoomLabel() {
    const lbl = document.getElementById('zoom-level-label');
    if (lbl) lbl.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  // Converte coordenadas da tela para as coordenadas internas do SVG com precisão milimétrica
  clientToSvg(clientX, clientY) {
    const pt = this.svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = this.svg.getScreenCTM();
    if (ctm) {
      return pt.matrixTransform(ctm.inverse());
    }
    // Fallback defensivo
    const rect = this.svg.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / this.zoom,
      y: (clientY - rect.top) / this.zoom
    };
  }

  // ============================================================
  // RÉGUAS DINÂMICAS COREL
  // ============================================================
  initRulers() {
    this.resizeRulers();
    window.addEventListener('resize', () => {
      this.resizeRulers();
      this.updateWorkspaceSize();
      this.drawRulers();
    });
  }

  resizeRulers() {
    const hContainer = document.querySelector('.ruler-horizontal-container');
    const vContainer = document.querySelector('.ruler-vertical-container');
    if (!hContainer || !vContainer || !this.rulerHCanvas || !this.rulerVCanvas) return;
    
    this.rulerHCanvas.width = hContainer.clientWidth;
    this.rulerHCanvas.height = hContainer.clientHeight;
    this.rulerVCanvas.width = vContainer.clientWidth;
    this.rulerVCanvas.height = vContainer.clientHeight;
  }

  drawRulers() {
    if (!this.rulerH || !this.rulerV) return;
    this.resizeRulers();
    
    const ctxH = this.rulerH;
    const ctxV = this.rulerV;
    const wH = this.rulerHCanvas.width;
    const hH = this.rulerHCanvas.height;
    const wV = this.rulerVCanvas.width;
    const hV = this.rulerVCanvas.height;
    
    if (wH === 0 || hV === 0) return;

    ctxH.fillStyle = '#e2e7ee';
    ctxH.fillRect(0, 0, wH, hH);
    ctxV.fillStyle = '#e2e7ee';
    ctxV.fillRect(0, 0, wV, hV);

    const svgRect = this.svg.getBoundingClientRect();
    const hRect = this.rulerHCanvas.getBoundingClientRect();
    const vRect = this.rulerVCanvas.getBoundingClientRect();

    const zeroX = svgRect.left - hRect.left;
    const zeroY = svgRect.top - vRect.top;

    let stepMM = 10;
    if (this.zoom < 0.4) stepMM = 50;
    else if (this.zoom > 2.5) stepMM = 5;
    
    const stepPx = this.toPx(stepMM, 'mm') * this.zoom;

    ctxH.font = '9px Montserrat, sans-serif';
    ctxH.fillStyle = '#334155';
    ctxH.strokeStyle = '#94a3b8';
    ctxH.lineWidth = 1;

    const startX = zeroX % stepPx;
    for (let x = startX - stepPx; x < wH + stepPx; x += stepPx) {
      const mmVal = Math.round((x - zeroX) / (this.MM_TO_PX * this.zoom));
      if (Math.abs(mmVal % (stepMM * 5)) < 1) {
        ctxH.beginPath();
        ctxH.moveTo(x + 0.5, 0);
        ctxH.lineTo(x + 0.5, hH);
        ctxH.stroke();
        ctxH.fillText(`${mmVal}`, x + 3, hH - 4);
      } else {
        ctxH.beginPath();
        ctxH.moveTo(x + 0.5, hH - 6);
        ctxH.lineTo(x + 0.5, hH);
        ctxH.stroke();
      }
    }

    ctxV.font = '9px Montserrat, sans-serif';
    ctxV.fillStyle = '#334155';
    ctxV.strokeStyle = '#94a3b8';
    ctxV.lineWidth = 1;

    const startY = zeroY % stepPx;
    for (let y = startY - stepPx; y < hV + stepPx; y += stepPx) {
      const mmVal = Math.round((y - zeroY) / (this.MM_TO_PX * this.zoom));
      if (Math.abs(mmVal % (stepMM * 5)) < 1) {
        ctxV.beginPath();
        ctxV.moveTo(0, y + 0.5);
        ctxV.lineTo(wV, y + 0.5);
        ctxV.stroke();
        
        ctxV.save();
        ctxV.translate(wV - 4, y - 3);
        ctxV.rotate(-Math.PI / 2);
        ctxV.fillText(`${mmVal}`, 0, 0);
        ctxV.restore();
      } else {
        ctxV.beginPath();
        ctxV.moveTo(wV - 6, y + 0.5);
        ctxV.lineTo(wV, y + 0.5);
        ctxV.stroke();
      }
    }
  }

  // ============================================================
  // EVENTOS (Scroll do Mouse Natural do Corel, Pan e Linhas-Guia)
  // ============================================================
  bindEvents() {
    /**
     * Rolar o Scroll do Mouse dá ZOOM IMEDIATO focado no ponteiro (EXATAMENTE como no CorelDRAW!)
     * Não precisa segurar Ctrl nem nada: apenas rolar o scroll para cima (Zoom In) ou para baixo (Zoom Out).
     */
    this.viewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      
      const factor = e.deltaY < 0 ? 1.15 : 0.85;
      this.setZoomAtPoint(this.zoom * factor, e.clientX, e.clientY);
    }, { passive: false });

    this.viewport.addEventListener('scroll', () => {
      this.drawRulers();
    });

    // Barra de Espaço ou Botão do Meio = Panning / Mão Livre
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        this.spacebarDown = true;
        this.viewport.classList.add('panning');
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.spacebarDown = false;
        this.viewport.classList.remove('panning');
      }
    });

    this.viewport.addEventListener('mousedown', (e) => {
      if (e.button === 1 || this.spacebarDown) { // Botão do meio (Scroll) ou Espaço + Clique
        this.isPanning = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        e.preventDefault();
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (this.isPanning) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.viewport.scrollLeft -= dx;
        this.viewport.scrollTop -= dy;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.drawRulers();
      }
      
      // Coordenadas na barra de status inferior em mm
      const pt = this.clientToSvg(e.clientX, e.clientY);
      const coordX = document.getElementById('coord-x');
      const coordY = document.getElementById('coord-y');
      if (coordX && coordY && pt) {
        const xMM = (pt.x / this.MM_TO_PX).toFixed(1);
        const yMM = (pt.y / this.MM_TO_PX).toFixed(1);
        coordX.textContent = `${xMM} mm`;
        coordY.textContent = `${yMM} mm`;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (this.isPanning) {
        this.isPanning = false;
      }
    });

    // Puxar linhas-guia das réguas
    this.rulerHCanvas?.addEventListener('mousedown', (e) => {
      this.createGuideline('h', e.clientY);
    });

    this.rulerVCanvas?.addEventListener('mousedown', (e) => {
      this.createGuideline('v', e.clientX);
    });
  }

  createGuideline(type, startPos) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', `guideline-${type}`);
    
    const maxW = 50000;
    const maxH = 50000;
    
    const onMove = (e) => {
      const pt = this.clientToSvg(e.clientX, e.clientY);
      if (type === 'h') {
        line.setAttribute('x1', -maxW);
        line.setAttribute('y1', pt.y);
        line.setAttribute('x2', maxW);
        line.setAttribute('y2', pt.y);
      } else {
        line.setAttribute('x1', pt.x);
        line.setAttribute('y1', -maxH);
        line.setAttribute('x2', pt.x);
        line.setAttribute('y2', maxH);
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    this.guidelinesLayer.appendChild(line);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  clearGuidelines() {
    this.guidelinesLayer.innerHTML = '';
  }
}
