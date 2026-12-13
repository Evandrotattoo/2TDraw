/**
 * 2T Draw — Vector Tools Engine (CorelDRAW X7)
 * - Seleção e Redimensionamento com 8 Alças Responsivas
 * - Suporte completo a tags <image>, <rect>, <ellipse>, <path>, <text>
 * - Ferramenta Cortar / Crop: Conclusão instantânea sem travar
 * - Menu de Contexto Completo no Clique com o Botão Direito sobre imagens/objetos
 * - Ferramenta Conta-gotas (Eyedropper) que captura cor real do SVG e das Imagens
 * - Controle de Transparência / Opacidade (0% a 100%) em tempo real
 * - Remoção Inteligente de Fundo de Imagem (Tornar Transparente para Decalque)
 * - Atalhos: P (Centro), Del, Ctrl+D, Ctrl+G, Ctrl+U, Ctrl+Z, Ctrl+Y, F6, F7, F8, F5, Y
 */

class DrawTools {
  constructor(canvasEngine) {
    this.canvas = canvasEngine;
    this.palette = null;
    this.currentTool = 'pick';
    
    this.selectedElements = [];
    this.isTransforming = false;
    this.activeHandle = null;
    this.startPointer = { x: 0, y: 0 };
    this.initialBBox = null;
    this.elementsInitialData = [];

    // Marquee Selection State (Seleção Elástica / Caixa de Seleção por Arrasto)
    this.isMarqueeSelecting = false;
    this.marqueeElement = null;
    this.marqueeStartPt = null;
    this.marqueeInitialSelected = null;

    // Crop Tool State
    this.isCropping = false;
    this.cropRect = null;
    this.cropTargetElement = null;

    // History (Undo / Redo)
    this.history = [];
    this.historyIndex = -1;
    this.maxHistory = 50;

    // Drawing state
    this.isDrawing = false;
    this.drawStartPt = { x: 0, y: 0 };
    this.currentDrawElement = null;
    this.freehandPoints = [];

    // Pen Tool State (Caneta Bézier Interativa com Linha Elástica / Rubberband)
    this.penState = {
      isDrawing: false,
      pathElement: null,
      commands: [],
      startNodePoint: null,
      isDraggingCurve: false,
      dragStartPt: null,
      activeControlPoint: null,
      isHoveringStartNode: false
    };

    // Inline Text Editor State (Edição Direta na Tela com Cursor Piscando WYSIWYG)
    this.inlineTextEditor = null;
    this.editingTextElement = null;

    // Node Tool State (CorelDRAW F10 Shape Tool)
    this.nodeState = {
      targetElement: null,
      imageTarget: null,
      commands: [],
      selectedNodeIndex: -1,
      selectedNodeIndices: [],
      selectedSegmentIndex: -1,
      activeControlPoint: null, // { nodeIndex, cp: 1 | 2 }
      isDraggingNode: false,
      isDraggingCp: false,
      isDraggingSegment: false,
      nodeInitialPos: { x: 0, y: 0 },
      initialCp1: { x: 0, y: 0 },
      initialCp2: { x: 0, y: 0 },
      initialNextCp1: { x: 0, y: 0 }
    };

    // Tamanho configurável dos nós (auto-responsivo e discreto no zoom)
    this.nodeDisplaySize = localStorage.getItem('2tdraw_node_size_pref') || 'small';

    // Ferramenta Régua / Medição Real (Tamanho em Centímetros)
    this.measureState = {
      isActive: false,
      isMeasuring: false,
      startPt: null,
      endPt: null,
      activeHandle: null,
      isDraggingHandle: false
    };

    // Clipboard State (Pilar 1: Ctrl+C, Ctrl+X, Ctrl+V)
    this.internalClipboard = [];
    this.lastMouseSvgPos = { x: 100, y: 100 };

    // Smart Snapping State (Pilar 5: Linhas Magnéticas Inteligentes)
    this.smartSnapActive = true;
    this.activeSnapGuides = [];

    this.bindToolbox();
    this.bindPropertyBar();
    this.bindShapeToolPropertyBar();
    this.bindMeasurePropertyBar();
    this.bindKeyboardShortcuts();
    this.bindCanvasInteractions();
    this.bindContextMenu();
    this.bindRemoveBgModal();
    this.bindStencilModal();
    this.bindClipboardEvents();
    this.bindSmartSnapping();
    this.initDockerTabs();
    
    this.saveState();
  }

  setPalette(palette) {
    this.palette = palette;
  }

  setTool(toolName) {
    if (this.inlineTextEditor && toolName !== 'text') {
      this.commitInlineTextEdit();
    }
    if (this.currentTool === 'bezier' && toolName !== 'bezier' && this.penState && this.penState.isDrawing) {
      this.finishPenDrawing(false);
    }
    if (this.currentTool === 'crop' && toolName !== 'crop') {
      this.cancelCrop();
    }
    if (this.currentTool === 'measure' && toolName !== 'measure') {
      this.clearMeasure();
    }

    this.currentTool = toolName;
    document.querySelectorAll('.tool-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tool === toolName);
    });

    if (toolName === 'crop') {
      this.startCropMode();
    } else if (toolName === 'shape') {
      if (this.selectedElements.length > 1) {
        this.combineSelectedCurves();
      } else if (this.selectedElements.length === 1) {
        const topObj = this.selectedElements[0];
        if (topObj.tagName.toLowerCase() !== 'image') {
          if (topObj.tagName.toLowerCase() !== 'path') {
            this.convertElementToCurves(topObj);
          } else {
            this.setupNodeEditing(topObj);
          }
        }
      }
      this.updateTransformOverlay();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) {
        if (this.nodeState.targetElement) {
          statusTxt.textContent = 'Ferramenta Forma / Nós (F10) — Arraste nós e alças. Clique na prancheta ou sobre a imagem para estender a linha de nós.';
        } else {
          statusTxt.textContent = 'Ferramenta Forma / Nós (F10) — Clique na imagem ou prancheta para criar nós e desenhar linhas (traço puro sem preenchimento).';
        }
      }
    } else if (toolName === 'magic-brush') {
      if (this.selectedElements.length > 0 && this.selectedElements[0].tagName.toLowerCase() === 'image') {
        this.initBackgroundRemoverStudio();
        const m = document.getElementById('remove-bg-modal');
        if (m) m.style.display = 'flex';
      } else {
        const statusTxt = document.getElementById('status-selection-text');
        if (statusTxt) statusTxt.textContent = 'Pincel Mágico Ativo (W) — Clique sobre uma imagem para abrir o estúdio de remoção de fundo';
      }
    } else if (toolName === 'eraser') {
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'Borracha Ativa (X) — Arraste sobre uma imagem para apagar pixels';
    } else if (toolName === 'bezier') {
      this.clearSelection();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'Caneta Bézier Ativa — Clique na imagem para fixar nós e contornar a arte. Arraste para curva suave. Clique no 1º nó para fechar o desenho.';
    } else if (toolName === 'text') {
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'Ferramenta Texto (F8) — Clique em qualquer lugar na prancheta para digitar diretamente na tela (cursor piscando). Duplo clique em texto para editar.';
    } else if (toolName === 'measure') {
      this.clearSelection();
      this.canvas.svg.style.cursor = 'crosshair';
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'Ferramenta Régua (M) — 1º Toque: Clique onde a medição começa (ou arraste até o ponto final).';
    } else if (toolName !== 'pick' && toolName !== 'shape' && toolName !== 'eyedropper') {
      this.clearSelection();
      this.clearMeasure();
      this.canvas.svg.style.cursor = '';
    } else {
      this.clearMeasure();
      this.canvas.svg.style.cursor = '';
    }
    
    this.updatePropertyBar();
    this.updateStatusBar();
  }

  // ============================================================
  // SELEÇÃO E CAIXA DELIMITADORA COM 8 ALÇAS (COREL X7)
  // ============================================================
  selectElement(el, addToSelection = false) {
    if (!addToSelection) {
      this.selectedElements = [el];
    } else {
      if (!this.selectedElements.includes(el)) {
        this.selectedElements.push(el);
      }
    }
    this.updateTransformOverlay();
    this.updatePropertyBar();
    this.updateStatusBar();
    this.updateObjectsTree();
  }

  clearSelection() {
    this.selectedElements = [];
    this.canvas.transformLayer.innerHTML = '';
    this.removeMarqueeBox();
    this.nodeState.targetElement = null;
    this.nodeState.imageTarget = null;
    this.nodeState.commands = [];
    this.nodeState.selectedNodeIndex = -1;
    this.nodeState.selectedNodeIndices = [];
    this.nodeState.selectedSegmentIndex = -1;
    this.updatePropertyBar();
    this.updateStatusBar();
    this.updateObjectsTree();
  }

  deselectElement(el) {
    this.selectedElements = this.selectedElements.filter(item => item !== el);
    if (this.selectedElements.length > 0) {
      this.updateTransformOverlay();
      this.updatePropertyBar();
      this.updateStatusBar();
      this.updateObjectsTree();
    } else {
      this.clearSelection();
    }
  }

  selectMultipleElements(elements, addToSelection = false) {
    if (!addToSelection) {
      this.selectedElements = [...elements];
    } else {
      elements.forEach(el => {
        if (!this.selectedElements.includes(el)) {
          this.selectedElements.push(el);
        }
      });
    }
    this.updateTransformOverlay();
    this.updatePropertyBar();
    this.updateStatusBar();
    this.updateObjectsTree();
  }

  selectAll() {
    if (!this.canvas.objectsLayer) return;
    const children = Array.from(this.canvas.objectsLayer.children).filter(el => {
      return el.getAttribute('data-locked') !== 'true' && el.style.display !== 'none' && el.getAttribute('visibility') !== 'hidden';
    });
    if (children.length > 0) {
      this.selectedElements = children;
      this.updateTransformOverlay();
      this.updatePropertyBar();
      this.updateStatusBar();
      this.updateObjectsTree();
    }
  }

  // ============================================================
  // CAIXA DE SELEÇÃO ELÁSTICA (MARQUEE SELECTION / ARRASTAR)
  // ============================================================
  updateMarqueeBox(x, y, w, h) {
    const ns = 'http://www.w3.org/2000/svg';
    if (!this.marqueeElement) {
      this.marqueeElement = document.createElementNS(ns, 'rect');
      this.marqueeElement.setAttribute('class', 'corel-marquee-box');
      this.canvas.transformLayer.appendChild(this.marqueeElement);
    }
    this.marqueeElement.setAttribute('x', x);
    this.marqueeElement.setAttribute('y', y);
    this.marqueeElement.setAttribute('width', Math.max(0, w));
    this.marqueeElement.setAttribute('height', Math.max(0, h));
    this.marqueeElement.style.display = (w > 1 || h > 1) ? 'block' : 'none';
  }

  removeMarqueeBox() {
    if (this.marqueeElement) {
      this.marqueeElement.remove();
      this.marqueeElement = null;
    }
  }

  evaluateMarqueeSelection(mx, my, mw, mh, shiftKey = false) {
    if (!this.canvas.objectsLayer) return;
    const children = Array.from(this.canvas.objectsLayer.children);
    const hitElements = [];

    for (const el of children) {
      if (el.getAttribute('data-locked') === 'true') continue;
      if (el.style.display === 'none' || el.getAttribute('visibility') === 'hidden') continue;

      const b = this.getElementBBox(el);
      if (!b || b.width <= 0 || b.height <= 0) continue;

      // Colisão / Interseção entre caixa elástica e o objeto
      const intersects = !(
        b.x > mx + mw ||
        b.x + b.width < mx ||
        b.y > my + mh ||
        b.y + b.height < my
      );

      if (intersects) {
        hitElements.push(el);
      }
    }

    if (shiftKey && this.marqueeInitialSelected) {
      this.selectedElements = Array.from(new Set([...this.marqueeInitialSelected, ...hitElements]));
    } else {
      this.selectedElements = hitElements;
    }

    this.updateStatusBar();
  }

  updateTransformOverlay() {
    this.canvas.transformLayer.innerHTML = '';
    if (this.isCropping) {
      this.renderCropOverlay();
      return;
    }
    if (this.currentTool === 'shape') {
      this.renderNodeOverlay();
      return;
    }
    if (this.selectedElements.length === 0) return;

    this.selectedElements.forEach(el => {
      if (el.tagName && el.tagName.toLowerCase() === 'image') {
        el.setAttribute('preserveAspectRatio', 'none');
      }
    });

    const bbox = this.getSelectionBBox();
    if (!bbox || bbox.width <= 0 || bbox.height <= 0) return;

    const ns = 'http://www.w3.org/2000/svg';
    const zoom = Math.max(0.1, this.canvas.zoom || 1.0);

    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('class', 'corel-handle corel-selection-box');
    rect.dataset.handle = 'move';
    rect.setAttribute('x', bbox.x);
    rect.setAttribute('y', bbox.y);
    rect.setAttribute('width', bbox.width);
    rect.setAttribute('height', bbox.height);
    this.canvas.transformLayer.appendChild(rect);

    const screenPx = Math.max(5.0, 8.5 - Math.log2(zoom) * 0.8);
    const handleSize = screenPx / zoom;
    const halfH = handleSize / 2;
    const rotR = (screenPx * 0.55) / zoom;
    const rotOffset = 18 / zoom;

    const handles = [
      { id: 'nw', x: bbox.x, y: bbox.y, cursor: 'nwse-resize' },
      { id: 'n',  x: bbox.x + bbox.width / 2, y: bbox.y, cursor: 'ns-resize' },
      { id: 'ne', x: bbox.x + bbox.width, y: bbox.y, cursor: 'nesw-resize' },
      { id: 'e',  x: bbox.x + bbox.width, y: bbox.y + bbox.height / 2, cursor: 'ew-resize' },
      { id: 'se', x: bbox.x + bbox.width, y: bbox.y + bbox.height, cursor: 'nwse-resize' },
      { id: 's',  x: bbox.x + bbox.width / 2, y: bbox.y + bbox.height, cursor: 'ns-resize' },
      { id: 'sw', x: bbox.x, y: bbox.y + bbox.height, cursor: 'nesw-resize' },
      { id: 'w',  x: bbox.x, y: bbox.y + bbox.height / 2, cursor: 'ew-resize' },
      { id: 'rot', x: bbox.x + bbox.width / 2, y: bbox.y - rotOffset, cursor: 'grab' }
    ];

    handles.forEach(h => {
      const hEl = document.createElementNS(ns, h.id === 'rot' ? 'circle' : 'rect');
      hEl.setAttribute('class', `corel-handle handle-${h.id}`);
      
      if (h.id === 'rot') {
        hEl.setAttribute('cx', h.x);
        hEl.setAttribute('cy', h.y);
        hEl.setAttribute('r', rotR);
        hEl.setAttribute('fill', '#ff2a6d');
      } else {
        hEl.setAttribute('x', h.x - halfH);
        hEl.setAttribute('y', h.y - halfH);
        hEl.setAttribute('width', handleSize);
        hEl.setAttribute('height', handleSize);
      }
      
      hEl.dataset.handle = h.id;
      this.canvas.transformLayer.appendChild(hEl);
    });
  }

  getElementBBox(el) {
    if (!el) return null;
    try {
      // 1. Tenta obter o bounding box visual exato projetado no espaço SVG (suporta rotação, espelhamento e grupos)
      if (this.canvas && typeof this.canvas.clientToSvg === 'function' && typeof el.getBoundingClientRect === 'function') {
        const r = el.getBoundingClientRect();
        if (r && (r.width > 0 || r.height > 0)) {
          const p1 = this.canvas.clientToSvg(r.left, r.top);
          const p2 = this.canvas.clientToSvg(r.right, r.bottom);
          if (p1 && p2 && Number.isFinite(p1.x) && Number.isFinite(p2.x)) {
            return {
              x: Math.min(p1.x, p2.x),
              y: Math.min(p1.y, p2.y),
              width: Math.max(1, Math.abs(p2.x - p1.x)),
              height: Math.max(1, Math.abs(p2.y - p1.y))
            };
          }
        }
      }

      let b;
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      if (tag === 'image' || tag === 'rect') {
        const x = parseFloat(el.getAttribute('x') || 0);
        const y = parseFloat(el.getAttribute('y') || 0);
        const w = parseFloat(el.getAttribute('width') || 0);
        const h = parseFloat(el.getAttribute('height') || 0);
        b = { x, y, width: w, height: h };
      } else if (tag === 'circle' || tag === 'ellipse') {
        const cx = parseFloat(el.getAttribute('cx') || 0);
        const cy = parseFloat(el.getAttribute('cy') || 0);
        const rx = parseFloat(el.getAttribute('rx') || el.getAttribute('r') || 0);
        const ry = parseFloat(el.getAttribute('ry') || el.getAttribute('r') || 0);
        b = { x: cx - rx, y: cy - ry, width: rx * 2, height: ry * 2 };
      } else {
        const rawB = el.getBBox();
        b = { x: rawB.x, y: rawB.y, width: rawB.width, height: rawB.height };
      }

      // Se houver translate no transform e não tiver sido medido por getBoundingClientRect
      const tr = el.getAttribute('transform');
      if (tr) {
        const match = /^\s*translate\(\s*([-\d.]+)[,\s]+([-\d.]+)\s*\)/.exec(tr);
        if (match) {
          b.x += parseFloat(match[1]);
          b.y += parseFloat(match[2]);
        }
      }
      return b;
    } catch (err) {
      return null;
    }
  }

  getSelectionBBox() {
    if (this.selectedElements.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    this.selectedElements.forEach(el => {
      const b = this.getElementBBox(el);
      if (b) {
        if (b.x < minX) minX = b.x;
        if (b.y < minY) minY = b.y;
        if (b.x + b.width > maxX) maxX = b.x + b.width;
        if (b.y + b.height > maxY) maxY = b.y + b.height;
      }
    });

    if (minX === Infinity) return null;
    return {
      x: minX,
      y: minY,
      width: Math.max(2, maxX - minX),
      height: Math.max(2, maxY - minY)
    };
  }

  // ============================================================
  // FERRAMENTA DE CORTE (CROP TOOL - CORREÇÃO DE DESTRAVAMENTO)
  // ============================================================
  startCropMode() {
    if (this.selectedElements.length > 0) {
      this.cropTargetElement = this.selectedElements[0];
      const b = this.getSelectionBBox();
      this.cropRect = { x: b.x + 5, y: b.y + 5, width: Math.max(20, b.width - 10), height: Math.max(20, b.height - 10) };
    } else {
      const pw = this.canvas.toPx(this.canvas.pageWidthMM, 'mm');
      const ph = this.canvas.toPx(this.canvas.pageHeightMM, 'mm');
      this.cropRect = { x: 20, y: 20, width: pw - 40, height: ph - 40 };
      this.cropTargetElement = null;
    }
    this.isCropping = true;
    this.renderCropOverlay();
    this.updatePropertyBar();
    this.updateStatusBar();
  }

  renderCropOverlay() {
    this.canvas.transformLayer.innerHTML = '';
    if (!this.cropRect) return;

    const ns = 'http://www.w3.org/2000/svg';
    const c = this.cropRect;

    const overlay = document.createElementNS(ns, 'rect');
    overlay.setAttribute('x', c.x);
    overlay.setAttribute('y', c.y);
    overlay.setAttribute('width', c.width);
    overlay.setAttribute('height', c.height);
    overlay.setAttribute('fill', 'rgba(0, 229, 255, 0.08)');
    overlay.setAttribute('stroke', '#00e5ff');
    overlay.setAttribute('stroke-width', '2');
    overlay.setAttribute('stroke-dasharray', '6 3');
    this.canvas.transformLayer.appendChild(overlay);

    const handleSize = 12;
    const handles = [
      { id: 'crop-nw', x: c.x, y: c.y, cursor: 'nwse-resize' },
      { id: 'crop-ne', x: c.x + c.width, y: c.y, cursor: 'nesw-resize' },
      { id: 'crop-se', x: c.x + c.width, y: c.y + c.height, cursor: 'nwse-resize' },
      { id: 'crop-sw', x: c.x, y: c.y + c.height, cursor: 'nesw-resize' }
    ];

    handles.forEach(h => {
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('class', 'corel-handle');
      rect.setAttribute('x', h.x - handleSize / 2);
      rect.setAttribute('y', h.y - handleSize / 2);
      rect.setAttribute('width', handleSize);
      rect.setAttribute('height', handleSize);
      rect.setAttribute('fill', '#ff2a6d');
      rect.setAttribute('stroke', '#ffffff');
      rect.setAttribute('stroke-width', '1.5');
      rect.style.cursor = h.cursor;
      rect.dataset.cropHandle = h.id;
      this.canvas.transformLayer.appendChild(rect);
    });
  }

  confirmCrop() {
    if (!this.isCropping || !this.cropRect) return;
    const c = { ...this.cropRect };
    const target = this.cropTargetElement;

    // Reseta o estado do corte PRIMEIRO para evitar travamentos
    this.isCropping = false;
    this.cropRect = null;
    this.cropTargetElement = null;
    this.currentTool = 'pick';
    document.querySelectorAll('.tool-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tool === 'pick');
    });

    if (target && target.tagName.toLowerCase() === 'image') {
      const imgEl = target;
      const origX = parseFloat(imgEl.getAttribute('x') || 0);
      const origY = parseFloat(imgEl.getAttribute('y') || 0);
      const origW = parseFloat(imgEl.getAttribute('width') || 1);
      const origH = parseFloat(imgEl.getAttribute('height') || 1);
      const href = imgEl.getAttribute('href');

      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(10, c.width);
          canvas.height = Math.max(10, c.height);
          const ctx = canvas.getContext('2d');

          const scaleX = img.naturalWidth / origW;
          const scaleY = img.naturalHeight / origH;
          const sx = Math.max(0, (c.x - origX) * scaleX);
          const sy = Math.max(0, (c.y - origY) * scaleY);
          const sw = Math.min(img.naturalWidth - sx, c.width * scaleX);
          const sh = Math.min(img.naturalHeight - sy, c.height * scaleY);

          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
          
          imgEl.setAttribute('href', canvas.toDataURL());
          imgEl.setAttribute('x', c.x);
          imgEl.setAttribute('y', c.y);
          imgEl.setAttribute('width', c.width);
          imgEl.setAttribute('height', c.height);

          this.selectElement(imgEl);
          this.saveState();
        } catch (err) {
          console.error("Erro no corte:", err);
          this.selectElement(imgEl);
        }
      };
      img.onerror = () => {
        this.selectElement(imgEl);
      };
      img.src = href;
    } else {
      // Vetor: aplica clipPath
      const ns = 'http://www.w3.org/2000/svg';
      const clipId = `clip_${Date.now()}`;
      const clipPath = document.createElementNS(ns, 'clipPath');
      clipPath.setAttribute('id', clipId);
      
      const clipRect = document.createElementNS(ns, 'rect');
      clipRect.setAttribute('x', c.x);
      clipRect.setAttribute('y', c.y);
      clipRect.setAttribute('width', c.width);
      clipRect.setAttribute('height', c.height);
      clipPath.appendChild(clipRect);

      this.canvas.svg.querySelector('defs')?.appendChild(clipPath);

      if (target) {
        target.setAttribute('clip-path', `url(#${clipId})`);
        this.selectElement(target);
      }
      this.saveState();
    }

    this.updatePropertyBar();
    this.updateStatusBar();
  }

  cancelCrop() {
    this.isCropping = false;
    this.cropRect = null;
    this.cropTargetElement = null;
    this.canvas.transformLayer.innerHTML = '';
    this.currentTool = 'pick';
    document.querySelectorAll('.tool-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tool === 'pick');
    });
    this.updatePropertyBar();
    this.updateStatusBar();
  }

  // ============================================================
  // MENU DE CONTEXTO COM BOTÃO DIREITO DO MOUSE
  // ============================================================
  bindContextMenu() {
    const ctxMenu = document.getElementById('canvas-context-menu');
    const nodeCtxMenu = document.getElementById('node-context-menu');
    if (!ctxMenu) return;

    // Abrir menu com o botão direito
    this.canvas.svg.addEventListener('contextmenu', (e) => {
      e.preventDefault();

      const isNodeHandle = e.target.classList.contains('corel-node-handle') || e.target.classList.contains('corel-node-hit');
      const isSegment = e.target.classList.contains('corel-segment-line') || e.target.classList.contains('corel-segment-hit');

      // 1. MENU DE CONTEXTO DE NÓS (F10 - COREL X7)
      if (this.currentTool === 'shape' || isNodeHandle || isSegment) {
        if (ctxMenu) ctxMenu.style.display = 'none';

        const pt = this.canvas.clientToSvg(e.clientX, e.clientY);
        this.nodeState.contextMenuClickPt = pt;

        const segActions = document.getElementById('ctx-node-segment-actions');
        const handleActions = document.getElementById('ctx-node-handle-actions');
        const titleEl = document.getElementById('ctx-node-header-title');
        const resetCropBtn = document.getElementById('ctx-node-reset-crop');

        if (isNodeHandle) {
          const nodeIdx = parseInt(e.target.dataset.nodeIndex, 10);
          this.selectNode(nodeIdx);
          this.renderNodeOverlay();
          if (titleEl) titleEl.textContent = `Nó ${nodeIdx + 1} (F10)`;
          if (segActions) segActions.style.display = 'none';
          if (handleActions) handleActions.style.display = 'block';
        } else if (isSegment) {
          const segIdx = parseInt(e.target.dataset.segmentIndex, 10);
          this.nodeState.selectedSegmentIndex = segIdx;
          this.nodeState.selectedNodeIndex = segIdx;
          this.renderNodeOverlay();
          if (titleEl) titleEl.textContent = `Linha entre Nós ${segIdx} (F10)`;
          if (segActions) segActions.style.display = 'block';
          if (handleActions) handleActions.style.display = 'none';
        } else {
          if (titleEl) titleEl.textContent = 'Edição de Nós (F10)';
          if (segActions) segActions.style.display = 'block';
          if (handleActions) handleActions.style.display = 'block';
        }

        if (resetCropBtn) {
          resetCropBtn.style.display = this.nodeState.imageTarget ? 'flex' : 'none';
        }

        if (nodeCtxMenu) {
          nodeCtxMenu.style.left = `${Math.min(window.innerWidth - 230, e.clientX)}px`;
          nodeCtxMenu.style.top = `${Math.min(window.innerHeight - 340, e.clientY)}px`;
          nodeCtxMenu.style.display = 'flex';
        }
        return;
      }

      // 2. MENU DE CONTEXTO DE OBJETO PADRÃO (FERRAMENTA SELEÇÃO)
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      
      const targetObj = this.findTopDrawingObject(e.target);
      if (targetObj) {
        this.selectElement(targetObj);
      }

      if (this.selectedElements.length === 0) {
        ctxMenu.style.display = 'none';
        return;
      }

      const isImage = this.selectedElements[0].tagName.toLowerCase() === 'image';
      document.getElementById('ctx-remove-bg').style.display = isImage ? 'flex' : 'none';
      const ctxTrace = document.getElementById('ctx-trace-stencil');
      if (ctxTrace) ctxTrace.style.display = isImage ? 'flex' : 'none';

      // Sincroniza o slider de opacidade no menu de contexto
      const curOp = parseFloat(this.selectedElements[0].getAttribute('opacity') || '1');
      const pct = Math.round(curOp * 100);
      const ctxSlider = document.getElementById('ctx-opacity-slider');
      const ctxVal = document.getElementById('ctx-opacity-val');
      if (ctxSlider && ctxVal) {
        ctxSlider.value = pct;
        ctxVal.textContent = `${pct}%`;
      }

      // Posiciona o menu no cursor
      ctxMenu.style.left = `${Math.min(window.innerWidth - 220, e.clientX)}px`;
      ctxMenu.style.top = `${Math.min(window.innerHeight - 300, e.clientY)}px`;
      ctxMenu.style.display = 'flex';
    });

    // Slider de Opacidade dentro do Menu de Contexto
    const ctxOpSlider = document.getElementById('ctx-opacity-slider');
    const ctxOpVal = document.getElementById('ctx-opacity-val');
    if (ctxOpSlider && ctxOpVal) {
      ctxOpSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        ctxOpVal.textContent = `${val}%`;
        const alpha = val / 100;
        this.selectedElements.forEach(el => {
          el.setAttribute('opacity', alpha);
        });
        const topSlider = document.getElementById('obj-opacity-slider');
        const topLabel = document.getElementById('obj-opacity-label');
        if (topSlider && topLabel) {
          topSlider.value = val;
          topLabel.textContent = `${val}%`;
        }
      });

      ctxOpSlider.addEventListener('change', () => {
        this.saveState();
      });
    }

    // Fechar menus ao clicar fora
    window.addEventListener('click', (e) => {
      if (ctxMenu && !ctxMenu.contains(e.target)) {
        ctxMenu.style.display = 'none';
      }
      if (nodeCtxMenu && !nodeCtxMenu.contains(e.target)) {
        nodeCtxMenu.style.display = 'none';
      }
    });

    // Ações do Menu de Contexto de Nós (F10)
    document.getElementById('ctx-node-add-here')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      const pt = this.nodeState.contextMenuClickPt;
      const segIdx = this.nodeState.selectedSegmentIndex;
      if (pt && segIdx >= 1) {
        this.insertNodeAtSegment(segIdx, pt);
      } else if (pt) {
        this.insertNodeAtPoint(pt);
      }
    });

    document.getElementById('ctx-node-to-curve')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.convertSelectedSegmentToCurve();
    });

    document.getElementById('ctx-node-to-line')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.convertSelectedSegmentToLine();
    });

    document.getElementById('ctx-node-smooth-curve')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.smoothSelectedNode();
    });

    document.getElementById('ctx-node-add')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.addNodeAfterSelected();
    });

    document.getElementById('ctx-node-delete')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      if (this.nodeState.selectedNodeIndex >= 0) {
        this.deleteNode(this.nodeState.selectedNodeIndex);
      }
    });

    document.getElementById('ctx-node-join')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.joinSelectedNodes();
    });

    document.getElementById('ctx-node-smooth')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.smoothSelectedNode();
    });

    document.getElementById('ctx-node-cusp')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.cuspSelectedNode();
    });

    document.getElementById('ctx-node-symm')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.symmetricalSelectedNode();
    });

    document.getElementById('ctx-node-all-curves')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.convertSelectedToCurves();
    });

    document.getElementById('ctx-node-close-curve')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.closeSelectedCurve();
    });

    document.getElementById('ctx-node-break')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.breakSelectedCurveOrNode();
    });

    document.getElementById('ctx-node-combine')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.combineSelectedCurves();
    });

    document.getElementById('ctx-node-reset-crop')?.addEventListener('click', () => {
      if (nodeCtxMenu) nodeCtxMenu.style.display = 'none';
      this.resetImageCrop();
    });

    // Ações do Menu de Contexto
    document.getElementById('ctx-join-nodes-general')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.joinSelectedNodes();
    });

    document.getElementById('ctx-close-curve-general')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.closeSelectedCurve();
    });

    document.getElementById('ctx-combine-objects')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.combineSelectedCurves();
    });

    document.getElementById('ctx-trace-stencil')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.openStencilStudio();
    });

    document.getElementById('ctx-convert-curves')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.convertSelectedToCurves();
    });

    document.getElementById('ctx-edit-nodes')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.setTool('shape');
    });

    document.getElementById('ctx-crop')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.setTool('crop');
    });

    document.getElementById('ctx-remove-bg')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.setTool('magic-brush');
    });

    document.getElementById('ctx-eraser')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.setTool('eraser');
    });

    document.getElementById('ctx-group')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.groupSelected();
    });

    document.getElementById('ctx-ungroup')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.ungroupSelected();
    });

    document.getElementById('ctx-center-p')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.centerPage();
    });

    document.getElementById('ctx-mirror-h')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.flipSelected('horizontal');
    });

    document.getElementById('ctx-mirror-v')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.flipSelected('vertical');
    });

    document.getElementById('ctx-duplicate')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.duplicateSelected();
    });

    document.getElementById('ctx-order-front')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.selectedElements.forEach(el => this.canvas.objectsLayer.appendChild(el));
      this.updateTransformOverlay();
      this.saveState();
    });

    document.getElementById('ctx-order-back')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.selectedElements.forEach(el => {
        if (this.canvas.objectsLayer.firstChild) {
          this.canvas.objectsLayer.insertBefore(el, this.canvas.objectsLayer.firstChild);
        }
      });
      this.updateTransformOverlay();
      this.saveState();
    });

    document.getElementById('ctx-delete')?.addEventListener('click', () => {
      ctxMenu.style.display = 'none';
      this.deleteSelected();
    });
  }

  // ============================================================
  // ESTÚDIO DO PINCEL MÁGICO — APAGADOR INTELIGENTE DE FUNDO
  // ============================================================
  bindRemoveBgModal() {
    const modal = document.getElementById('remove-bg-modal');
    const btnOpen = document.getElementById('btn-remove-bg');
    const btnClose = document.getElementById('btn-close-remove-bg');
    const btnCancel = document.getElementById('btn-cancel-remove-bg');
    const btnConfirm = document.getElementById('btn-confirm-remove-bg');

    const tabBrush = document.getElementById('tab-mode-brush');
    const tabMagic = document.getElementById('tab-mode-magic');
    const tabManual = document.getElementById('tab-mode-manual');
    const paneBrush = document.getElementById('pane-brush-controls');
    const paneColor = document.getElementById('pane-color-controls');
    const paneManual = document.getElementById('pane-manual-controls');

    const previewCanvas = document.getElementById('remover-preview-canvas');
    const canvasWrap = document.getElementById('remover-canvas-wrap');
    const selRenderMode = document.getElementById('sel-preview-render-mode');

    // Estado do Estúdio
    this.removerState = {
      image: null,
      originalImageData: null,
      workingImageData: null,
      undoStack: [],
      redoStack: [],
      mode: 'magic-brush',       // 'magic-brush', 'magic-wand', 'manual-eraser', 'manual-restore'
      sampleMode: 'continuous',  // 'continuous' ou 'once'
      sampledColor: null,
      brushSize: 28,
      magicTolerance: 25,
      feather: 70,
      manualTool: 'eraser',
      manualSize: 25,
      zoom: 1.0,
      isPainting: false,
      lastPt: null,
      pickedR: 255,
      pickedG: 255,
      pickedB: 255,
      wandTolerance: 25
    };

    if (btnOpen) {
      btnOpen.addEventListener('click', () => {
        if (this.selectedElements.length > 0 && this.selectedElements[0].tagName.toLowerCase() === 'image') {
          this.initBackgroundRemoverStudio();
          modal.style.display = 'flex';
        }
      });
    }

    if (btnClose) btnClose.addEventListener('click', () => modal.style.display = 'none');
    if (btnCancel) btnCancel.addEventListener('click', () => modal.style.display = 'none');

    // Alternância de Abas
    tabBrush?.addEventListener('click', () => {
      tabBrush.classList.add('active');
      tabMagic?.classList.remove('active');
      tabManual?.classList.remove('active');
      if (paneBrush) paneBrush.style.display = 'block';
      if (paneColor) paneColor.style.display = 'none';
      if (paneManual) paneManual.style.display = 'none';
      this.removerState.mode = 'magic-brush';
      const tag = document.getElementById('remover-instruction-tag');
      if (tag) tag.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Pressione e passe o Pincel Mágico sobre o fundo. A cor sob a mira é apagada, protegendo o desenho!';
    });

    tabMagic?.addEventListener('click', () => {
      tabMagic.classList.add('active');
      tabBrush?.classList.remove('active');
      tabManual?.classList.remove('active');
      if (paneBrush) paneBrush.style.display = 'none';
      if (paneColor) paneColor.style.display = 'block';
      if (paneManual) paneManual.style.display = 'none';
      this.removerState.mode = 'magic-wand';
      const tag = document.getElementById('remover-instruction-tag');
      if (tag) tag.innerHTML = '<i class="fa-solid fa-hand-pointer"></i> Clique em qualquer ponto do fundo para apagar toda a área contínua ou selecione uma cor abaixo.';
    });

    tabManual?.addEventListener('click', () => {
      tabManual.classList.add('active');
      tabBrush?.classList.remove('active');
      tabMagic?.classList.remove('active');
      if (paneBrush) paneBrush.style.display = 'none';
      if (paneColor) paneColor.style.display = 'none';
      if (paneManual) paneManual.style.display = 'block';
      this.removerState.mode = this.removerState.manualTool === 'restore' ? 'manual-restore' : 'manual-eraser';
      const tag = document.getElementById('remover-instruction-tag');
      if (tag) tag.innerHTML = '<i class="fa-solid fa-eraser"></i> Use a Borracha para apagar livremente ou o Pincel de Recuperação para restaurar traços.';
    });

    // Pincel Mágico: Tamanho
    const rngBrushSize = document.getElementById('rng-brush-size');
    const lblBrushSize = document.getElementById('lbl-brush-size');
    rngBrushSize?.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (lblBrushSize) lblBrushSize.textContent = `${v} px`;
      this.removerState.brushSize = v;
    });

    // Pincel Mágico: Tolerância
    const rngMagicTol = document.getElementById('rng-magic-tolerance');
    const lblMagicTol = document.getElementById('lbl-magic-tolerance');
    rngMagicTol?.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (lblMagicTol) lblMagicTol.textContent = `${v}%`;
      this.removerState.magicTolerance = v;
    });

    // Amostragem: Contínua vs Ao Clicar
    const btnSampleCont = document.getElementById('btn-sample-continuous');
    const btnSampleOnce = document.getElementById('btn-sample-once');
    btnSampleCont?.addEventListener('click', () => {
      btnSampleCont.classList.add('active');
      btnSampleOnce?.classList.remove('active');
      this.removerState.sampleMode = 'continuous';
    });
    btnSampleOnce?.addEventListener('click', () => {
      btnSampleOnce.classList.add('active');
      btnSampleCont?.classList.remove('active');
      this.removerState.sampleMode = 'once';
    });

    // Suavização (Feather)
    const rngHardness = document.getElementById('rng-brush-hardness');
    const lblHardness = document.getElementById('lbl-brush-hardness');
    rngHardness?.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (lblHardness) lblHardness.textContent = v < 30 ? 'Duro' : (v < 70 ? 'Médio' : 'Suave');
      this.removerState.feather = v;
    });

    // Varinha: Tolerância
    const rngBgTol = document.getElementById('rng-bg-tolerance');
    const lblBgTol = document.getElementById('lbl-bg-tolerance');
    rngBgTol?.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (lblBgTol) lblBgTol.textContent = `${v}%`;
      this.removerState.wandTolerance = v;
    });

    // Apagar cor selecionada
    document.getElementById('btn-erase-picked-color')?.addEventListener('click', () => {
      this.eraseGlobalColor(this.removerState.pickedR, this.removerState.pickedG, this.removerState.pickedB, this.removerState.wandTolerance);
    });

    // Ferramentas Manuais: Borracha vs Restaurar
    const btnManualErase = document.getElementById('btn-manual-eraser');
    const btnManualRestore = document.getElementById('btn-manual-restore');
    btnManualErase?.addEventListener('click', () => {
      btnManualErase.classList.add('active');
      btnManualRestore?.classList.remove('active');
      this.removerState.manualTool = 'eraser';
      if (this.removerState.mode === 'manual-restore') this.removerState.mode = 'manual-eraser';
    });
    btnManualRestore?.addEventListener('click', () => {
      btnManualRestore.classList.add('active');
      btnManualErase?.classList.remove('active');
      this.removerState.manualTool = 'restore';
      if (this.removerState.mode === 'manual-eraser') this.removerState.mode = 'manual-restore';
    });

    // Tamanho da ferramenta manual
    const rngManualSize = document.getElementById('rng-manual-size');
    const lblManualSize = document.getElementById('lbl-manual-size');
    rngManualSize?.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (lblManualSize) lblManualSize.textContent = `${v} px`;
      this.removerState.manualSize = v;
    });

    // Restaurar Imagem Original
    document.getElementById('btn-reset-original-img')?.addEventListener('click', () => {
      if (!this.removerState.originalImageData) return;
      this.pushRemoverUndo();
      const w = previewCanvas.width;
      const h = previewCanvas.height;
      const ctx = previewCanvas.getContext('2d');
      const clone = ctx.createImageData(w, h);
      clone.data.set(this.removerState.originalImageData.data);
      this.removerState.workingImageData = clone;
      ctx.putImageData(clone, 0, 0);
    });

    // Auto-Limpar Decalque (Fundo Branco)
    document.getElementById('btn-auto-clean-stencil')?.addEventListener('click', () => {
      this.autoCleanStencilBackground();
    });

    // Desfazer & Refazer no estúdio
    document.getElementById('btn-remover-undo')?.addEventListener('click', () => this.removerUndo());
    document.getElementById('btn-remover-redo')?.addEventListener('click', () => this.removerRedo());

    // Fundo de Inspeção
    selRenderMode?.addEventListener('change', (e) => {
      const val = e.target.value;
      if (!canvasWrap) return;
      canvasWrap.classList.remove('bg-black', 'bg-white', 'bg-green');
      if (val === 'bg-black') canvasWrap.classList.add('bg-black');
      else if (val === 'bg-white') canvasWrap.classList.add('bg-white');
      else if (val === 'bg-green') canvasWrap.classList.add('bg-green');
    });

    // Zoom no estúdio
    const updateStudioZoom = () => {
      if (!previewCanvas) return;
      previewCanvas.style.transform = `scale(${this.removerState.zoom})`;
      const lbl = document.getElementById('remover-zoom-lbl');
      if (lbl) lbl.innerHTML = `<i class="fa-solid fa-magnifying-glass"></i> Zoom: ${Math.round(this.removerState.zoom * 100)}%`;
    };

    document.getElementById('btn-remover-zoom-in')?.addEventListener('click', () => {
      this.removerState.zoom = Math.min(4.0, this.removerState.zoom * 1.25);
      updateStudioZoom();
    });
    document.getElementById('btn-remover-zoom-out')?.addEventListener('click', () => {
      this.removerState.zoom = Math.max(0.2, this.removerState.zoom * 0.8);
      updateStudioZoom();
    });
    document.getElementById('btn-remover-zoom-fit')?.addEventListener('click', () => {
      this.removerState.zoom = 1.0;
      updateStudioZoom();
    });

    canvasWrap?.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.85;
      this.removerState.zoom = Math.min(4.0, Math.max(0.2, this.removerState.zoom * factor));
      updateStudioZoom();
    }, { passive: false });

    // Interações de Mouse no Canvas de Pré-visualização
    if (previewCanvas) {
      const getImgCoords = (e) => {
        const rect = previewCanvas.getBoundingClientRect();
        const scaleX = previewCanvas.width / rect.width;
        const scaleY = previewCanvas.height / rect.height;
        return {
          x: Math.floor((e.clientX - rect.left) * scaleX),
          y: Math.floor((e.clientY - rect.top) * scaleY)
        };
      };

      previewCanvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || !this.removerState.workingImageData) return;
        const pt = getImgCoords(e);
        if (pt.x < 0 || pt.x >= previewCanvas.width || pt.y < 0 || pt.y >= previewCanvas.height) return;

        if (this.removerState.mode === 'magic-wand') {
          this.pushRemoverUndo();
          this.magicWandFloodFill(pt.x, pt.y);
          return;
        }

        this.pushRemoverUndo();
        this.removerState.isPainting = true;
        this.removerState.lastPt = pt;

        // Amostra a cor sob o centro da mira
        this.sampleColorAtPoint(pt.x, pt.y);
        this.applyRemoverStroke(pt.x, pt.y);
      });

      window.addEventListener('mousemove', (e) => {
        if (!this.removerState.isPainting || !this.removerState.workingImageData) return;
        const pt = getImgCoords(e);

        if (this.removerState.sampleMode === 'continuous' && this.removerState.mode === 'magic-brush') {
          this.sampleColorAtPoint(pt.x, pt.y);
        }

        const last = this.removerState.lastPt || pt;
        const dist = Math.hypot(pt.x - last.x, pt.y - last.y);
        const step = Math.max(2, Math.floor(this.removerState.brushSize / 4));
        const steps = Math.max(1, Math.ceil(dist / step));

        for (let s = 1; s <= steps; s++) {
          const ix = Math.round(last.x + (pt.x - last.x) * (s / steps));
          const iy = Math.round(last.y + (pt.y - last.y) * (s / steps));
          this.applyRemoverStroke(ix, iy);
        }

        this.removerState.lastPt = pt;
      });

      window.addEventListener('mouseup', () => {
        if (this.removerState.isPainting) {
          this.removerState.isPainting = false;
          this.removerState.lastPt = null;
        }
      });
    }

    if (btnConfirm) {
      btnConfirm.addEventListener('click', () => {
        modal.style.display = 'none';
        this.applyRemoverResult();
      });
    }
  }

  initBackgroundRemoverStudio() {
    const imgEl = this.selectedElements[0];
    const previewCanvas = document.getElementById('remover-preview-canvas');
    if (!imgEl || !previewCanvas) return;

    const href = imgEl.getAttribute('href');
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      this.removerState.image = img;
      previewCanvas.width = img.naturalWidth;
      previewCanvas.height = img.naturalHeight;

      const ctx = previewCanvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      // Clona estado original
      const orig = ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
      this.removerState.originalImageData = orig;

      // Cria estado de trabalho
      const work = ctx.createImageData(img.naturalWidth, img.naturalHeight);
      work.data.set(orig.data);
      this.removerState.workingImageData = work;

      this.removerState.undoStack = [];
      this.removerState.redoStack = [];
      this.removerState.zoom = 1.0;
      previewCanvas.style.transform = 'scale(1)';
      const zoomLbl = document.getElementById('remover-zoom-lbl');
      if (zoomLbl) zoomLbl.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Zoom: 100%';

      this.extractDominantColorScale();
      ctx.putImageData(this.removerState.workingImageData, 0, 0);
    };

    img.src = href;
  }

  sampleColorAtPoint(x, y) {
    const orig = this.removerState.originalImageData;
    const work = this.removerState.workingImageData;
    if (!orig || !work) return;

    const w = orig.width;
    const h = orig.height;
    if (x < 0 || x >= w || y < 0 || y >= h) return;

    const idx = (y * w + x) * 4;
    // Se o ponto em edição ainda tiver cor, usa a cor de trabalho; senão usa original
    if (work.data[idx + 3] > 10) {
      this.removerState.sampledColor = {
        r: work.data[idx],
        g: work.data[idx + 1],
        b: work.data[idx + 2]
      };
    } else {
      this.removerState.sampledColor = {
        r: orig.data[idx],
        g: orig.data[idx + 1],
        b: orig.data[idx + 2]
      };
    }
  }

  applyRemoverStroke(cx, cy) {
    const work = this.removerState.workingImageData;
    const orig = this.removerState.originalImageData;
    const previewCanvas = document.getElementById('remover-preview-canvas');
    if (!work || !previewCanvas) return;

    const w = work.width;
    const h = work.height;
    const data = work.data;
    const mode = this.removerState.mode;

    // 1. PINCEL MÁGICO (APAGADOR INTELIGENTE DE FUNDO)
    if (mode === 'magic-brush') {
      const sample = this.removerState.sampledColor;
      if (!sample) return;

      const r0 = sample.r;
      const g0 = sample.g;
      const b0 = sample.b;
      const radius = Math.max(2, Math.floor(this.removerState.brushSize / 2));
      const radSq = radius * radius;
      const maxDist = 441.67; // Math.sqrt(255^2 * 3)
      const tolDist = (this.removerState.magicTolerance / 100) * maxDist;

      const minX = Math.max(0, cx - radius);
      const maxX = Math.min(w - 1, cx + radius);
      const minY = Math.max(0, cy - radius);
      const maxY = Math.min(h - 1, cy + radius);

      for (let y = minY; y <= maxY; y++) {
        const dy = y - cy;
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          const distSq = dx * dx + dy * dy;
          if (distSq > radSq) continue;

          const idx = (y * w + x) * 4;
          if (data[idx + 3] === 0) continue; // Já transparente

          // Distância de cor em relação à cor de fundo amostrada
          const cDist = Math.hypot(data[idx] - r0, data[idx + 1] - g0, data[idx + 2] - b0);

          if (cDist <= tolDist) {
            // É fundo! Apaga o pixel
            if (this.removerState.feather > 20 && cDist > tolDist * 0.7) {
              const factor = (cDist - tolDist * 0.7) / (tolDist * 0.3);
              data[idx + 3] = Math.min(data[idx + 3], Math.round(data[idx + 3] * factor));
            } else {
              data[idx + 3] = 0;
            }
          }
          // Se cDist > tolDist: é parte do desenho/linhas/tatuagem — fica INTACTO!
        }
      }

      const ctx = previewCanvas.getContext('2d');
      ctx.putImageData(work, 0, 0);
      return;
    }

    // 2. BORRACHA MANUAL (APAGA LIVRE)
    if (mode === 'manual-eraser') {
      const radius = Math.max(1, Math.floor(this.removerState.manualSize / 2));
      const radSq = radius * radius;
      const minX = Math.max(0, cx - radius);
      const maxX = Math.min(w - 1, cx + radius);
      const minY = Math.max(0, cy - radius);
      const maxY = Math.min(h - 1, cy + radius);

      for (let y = minY; y <= maxY; y++) {
        const dy = y - cy;
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          if (dx * dx + dy * dy <= radSq) {
            data[(y * w + x) * 4 + 3] = 0;
          }
        }
      }

      const ctx = previewCanvas.getContext('2d');
      ctx.putImageData(work, 0, 0);
      return;
    }

    // 3. PINCEL RESTAURADOR (RECUPERA IMAGEM ORIGINAL)
    if (mode === 'manual-restore' && orig) {
      const radius = Math.max(1, Math.floor(this.removerState.manualSize / 2));
      const radSq = radius * radius;
      const oData = orig.data;
      const minX = Math.max(0, cx - radius);
      const maxX = Math.min(w - 1, cx + radius);
      const minY = Math.max(0, cy - radius);
      const maxY = Math.min(h - 1, cy + radius);

      for (let y = minY; y <= maxY; y++) {
        const dy = y - cy;
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          if (dx * dx + dy * dy <= radSq) {
            const idx = (y * w + x) * 4;
            data[idx] = oData[idx];
            data[idx + 1] = oData[idx + 1];
            data[idx + 2] = oData[idx + 2];
            data[idx + 3] = oData[idx + 3];
          }
        }
      }

      const ctx = previewCanvas.getContext('2d');
      ctx.putImageData(work, 0, 0);
    }
  }

  // VARINHA MÁGICA: Remoção Contígua Inteligente com Flood Fill
  magicWandFloodFill(startX, startY) {
    const work = this.removerState.workingImageData;
    const previewCanvas = document.getElementById('remover-preview-canvas');
    if (!work || !previewCanvas) return;

    const w = work.width;
    const h = work.height;
    const data = work.data;

    const startIdx = (startY * w + startX) * 4;
    if (data[startIdx + 3] === 0) return; // Já é transparente

    const targetR = data[startIdx];
    const targetG = data[startIdx + 1];
    const targetB = data[startIdx + 2];
    const tolDist = (this.removerState.wandTolerance / 100) * 441.67;

    const visited = new Uint8Array(w * h);
    const queue = [startX, startY];
    visited[startY * w + startX] = 1;

    while (queue.length > 0) {
      const cy = queue.pop();
      const cx = queue.pop();
      const idx = (cy * w + cx) * 4;

      data[idx + 3] = 0; // Torna transparente

      // 4 vizinhos cardeais
      const neighbors = [
        [cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]
      ];

      for (let i = 0; i < neighbors.length; i++) {
        const nx = neighbors[i][0];
        const ny = neighbors[i][1];
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;

        const pos = ny * w + nx;
        if (visited[pos]) continue;

        const nIdx = pos * 4;
        if (data[nIdx + 3] === 0) {
          visited[pos] = 1;
          continue;
        }

        const dist = Math.hypot(data[nIdx] - targetR, data[nIdx + 1] - targetG, data[nIdx + 2] - targetB);
        if (dist <= tolDist) {
          visited[pos] = 1;
          queue.push(nx, ny);
        }
      }
    }

    const ctx = previewCanvas.getContext('2d');
    ctx.putImageData(work, 0, 0);
  }

  // AUTO-LIMPAR FUNDO BRANCO (ESPECIAL PARA DECALQUES & TATUAGEM)
  autoCleanStencilBackground() {
    const work = this.removerState.workingImageData;
    const previewCanvas = document.getElementById('remover-preview-canvas');
    if (!work || !previewCanvas) return;

    this.pushRemoverUndo();
    const data = work.data;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      // Luminosidade perceptual
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;

      // Fundo branco ou papel claro
      if (lum > 220 && sat < 35) {
        data[i + 3] = 0;
      } else if (lum > 175 && sat < 40) {
        // Transição suave nas bordas para decalque sem serrilhado
        const factor = (220 - lum) / 45;
        data[i + 3] = Math.round(data[i + 3] * factor);
      }
    }

    const ctx = previewCanvas.getContext('2d');
    ctx.putImageData(work, 0, 0);
  }

  // Apaga todas as ocorrências de uma cor na imagem inteira
  eraseGlobalColor(tR, tG, tB, tolPct) {
    const work = this.removerState.workingImageData;
    const previewCanvas = document.getElementById('remover-preview-canvas');
    if (!work || !previewCanvas) return;

    this.pushRemoverUndo();
    const data = work.data;
    const tolDist = (tolPct / 100) * 441.67;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      const dist = Math.hypot(data[i] - tR, data[i + 1] - tG, data[i + 2] - tB);
      if (dist <= tolDist) {
        data[i + 3] = 0;
      }
    }

    const ctx = previewCanvas.getContext('2d');
    ctx.putImageData(work, 0, 0);
  }

  // Pilha de Desfazer / Refazer do Estúdio
  pushRemoverUndo() {
    const work = this.removerState.workingImageData;
    if (!work) return;
    const clone = new Uint8ClampedArray(work.data);
    this.removerState.undoStack.push(clone);
    if (this.removerState.undoStack.length > 25) this.removerState.undoStack.shift();
    this.removerState.redoStack = [];
  }

  removerUndo() {
    if (this.removerState.undoStack.length === 0 || !this.removerState.workingImageData) return;
    const previewCanvas = document.getElementById('remover-preview-canvas');
    if (!previewCanvas) return;

    // Salva estado atual para o redo
    const currentClone = new Uint8ClampedArray(this.removerState.workingImageData.data);
    this.removerState.redoStack.push(currentClone);

    const prev = this.removerState.undoStack.pop();
    this.removerState.workingImageData.data.set(prev);
    const ctx = previewCanvas.getContext('2d');
    ctx.putImageData(this.removerState.workingImageData, 0, 0);
  }

  removerRedo() {
    if (this.removerState.redoStack.length === 0 || !this.removerState.workingImageData) return;
    const previewCanvas = document.getElementById('remover-preview-canvas');
    if (!previewCanvas) return;

    const currentClone = new Uint8ClampedArray(this.removerState.workingImageData.data);
    this.removerState.undoStack.push(currentClone);

    const nxt = this.removerState.redoStack.pop();
    this.removerState.workingImageData.data.set(nxt);
    const ctx = previewCanvas.getContext('2d');
    ctx.putImageData(this.removerState.workingImageData, 0, 0);
  }

  applyRemoverResult() {
    if (this.selectedElements.length === 0) return;
    const imgEl = this.selectedElements[0];
    const previewCanvas = document.getElementById('remover-preview-canvas');
    if (!imgEl || !previewCanvas) return;

    imgEl.setAttribute('href', previewCanvas.toDataURL('image/png'));
    this.updateTransformOverlay();
    this.saveState();
  }

  extractDominantColorScale() {
    const paletteGrid = document.getElementById('detected-colors-palette');
    if (!paletteGrid || !this.removerState.originalImageData) return;
    paletteGrid.innerHTML = '';

    const data = this.removerState.originalImageData.data;
    const colorCounts = {};

    const step = Math.max(1, Math.floor(data.length / (4 * 4000)));
    for (let i = 0; i < data.length; i += 4 * step) {
      if (data[i + 3] < 20) continue;
      const r = Math.round(data[i] / 16) * 16;
      const g = Math.round(data[i + 1] / 16) * 16;
      const b = Math.round(data[i + 2] / 16) * 16;
      const key = `${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)}`;
      colorCounts[key] = (colorCounts[key] || 0) + 1;
    }

    const sorted = Object.keys(colorCounts).sort((a, b) => colorCounts[b] - colorCounts[a]).slice(0, 18);
    if (!sorted.includes('255,255,255')) sorted.unshift('255,255,255');
    if (!sorted.includes('0,0,0')) sorted.push('0,0,0');

    sorted.slice(0, 18).forEach(rgbStr => {
      const [r, g, b] = rgbStr.split(',').map(Number);
      const hex = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase()}`;

      const btn = document.createElement('div');
      btn.className = 'swatch-color-btn';
      btn.style.backgroundColor = `rgb(${r},${g},${b})`;
      btn.title = `Marcar cor ${hex} para remoção`;
      btn.dataset.rgb = rgbStr;

      btn.addEventListener('click', () => {
        document.querySelectorAll('.swatch-color-btn').forEach(s => s.classList.remove('active'));
        btn.classList.add('active');
        this.setRemoverTargetColor(r, g, b);
      });

      paletteGrid.appendChild(btn);
    });
  }

  setRemoverTargetColor(r, g, b) {
    this.removerState.pickedR = r;
    this.removerState.pickedG = g;
    this.removerState.pickedB = b;
    const hex = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase()}`;

    const chip = document.getElementById('picked-color-chip');
    const hexLbl = document.getElementById('picked-color-hex');
    if (chip) chip.style.backgroundColor = `rgb(${r},${g},${b})`;
    if (hexLbl) hexLbl.textContent = hex;
  }

  // ============================================================
  // CONTA-GOTAS DE COR (EYEDROPPER TOOL)
  // ============================================================
  pickColorAtPoint(pt, clientX, clientY) {
    // 1. Tenta usar o EyeDropper nativo moderno se disponível
    if (window.EyeDropper) {
      const eyeDropper = new window.EyeDropper();
      eyeDropper.open().then(result => {
        if (result && result.sRGBHex) {
          this.applyPickedColor(result.sRGBHex);
        }
      }).catch(() => {
        this.fallbackSampleSvg(pt, clientX, clientY);
      });
      return;
    }
    this.fallbackSampleSvg(pt, clientX, clientY);
  }

  fallbackSampleSvg(pt, clientX, clientY) {
    // Converte SVG atual para canvas temporário para extrair a cor do pixel exato
    const pageWPx = this.canvas.toPx(this.canvas.pageWidthMM, 'mm');
    const pageHPx = this.canvas.toPx(this.canvas.pageHeightMM, 'mm');
    
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(pageWPx);
    canvas.height = Math.round(pageHPx);
    const ctx = canvas.getContext('2d');
    
    // Fundo branco base
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const cleanSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    cleanSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cleanSvg.setAttribute('viewBox', `0 0 ${pageWPx} ${pageHPx}`);
    cleanSvg.setAttribute('width', `${canvas.width}`);
    cleanSvg.setAttribute('height', `${canvas.height}`);
    cleanSvg.innerHTML = this.canvas.objectsLayer.innerHTML;

    const svgStr = new XMLSerializer().serializeToString(cleanSvg);
    const img = new Image();
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    img.onload = () => {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);

      const px = Math.min(canvas.width - 1, Math.max(0, Math.round(pt.x)));
      const py = Math.min(canvas.height - 1, Math.max(0, Math.round(pt.y)));
      const p = ctx.getImageData(px, py, 1, 1).data;
      
      const hex = `#${((1 << 24) + (p[0] << 16) + (p[1] << 8) + p[2]).toString(16).slice(1)}`;
      this.applyPickedColor(hex);
    };
    img.src = url;
  }

  applyPickedColor(hex) {
    if (this.palette) {
      this.palette.setFill(hex);
    }
    this.setTool('pick');
  }

  // ============================================================
  // INTERAÇÕES DE MOUSE (SELEÇÃO, ARRASTAR, REDIMENSIONAR, CORTAR)
  // ============================================================
  bindCanvasInteractions() {
    const svg = this.canvas.svg;

    svg.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || this.canvas.spacebarDown) return;

      const pt = this.canvas.clientToSvg(e.clientX, e.clientY);
      this.startPointer = pt;

      // Se houver editor de texto ativo na tela e clicou fora, confirma a edição
      if (this.inlineTextEditor && (!e.target || !e.target.closest || !e.target.closest('.canvas-inline-text-editor'))) {
        this.commitInlineTextEdit();
      }

      // 0. Conta-gotas
      if (this.currentTool === 'eyedropper') {
        this.pickColorAtPoint(pt, e.clientX, e.clientY);
        return;
      }

      // 0.1 Pincel Mágico (Atalho W / Ferramenta)
      if (this.currentTool === 'magic-brush') {
        const clickedObj = this.findTopDrawingObject(e.target);
        if (clickedObj && clickedObj.tagName.toLowerCase() === 'image') {
          this.selectElement(clickedObj);
        }
        if (this.selectedElements.length > 0 && this.selectedElements[0].tagName.toLowerCase() === 'image') {
          this.initBackgroundRemoverStudio();
          const modal = document.getElementById('remove-bg-modal');
          if (modal) modal.style.display = 'flex';
        }
        return;
      }

      // 0.2 Ferramenta Borracha (Atalho X)
      if (this.currentTool === 'eraser') {
        let clickedObj = this.findTopDrawingObject(e.target);
        if (!clickedObj && this.selectedElements.length > 0 && this.selectedElements[0].tagName.toLowerCase() === 'image') {
          const imgBBox = this.getElementBBox(this.selectedElements[0]);
          if (imgBBox && pt.x >= imgBBox.x && pt.x <= imgBBox.x + imgBBox.width && pt.y >= imgBBox.y && pt.y <= imgBBox.y + imgBBox.height) {
            clickedObj = this.selectedElements[0];
          }
        }
        if (clickedObj) {
          if (!this.selectedElements.includes(clickedObj)) {
            this.selectElement(clickedObj);
          }
          if (clickedObj.tagName.toLowerCase() === 'image') {
            this.startCanvasEraser(clickedObj, pt);
          }
        }
        return;
      }

      // 0.25 Ferramenta Régua / Medição Real (M)
      if (this.currentTool === 'measure') {
        this.handleMeasureMouseDown(pt, e);
        return;
      }

      // 0.3 Ferramenta Forma / Edição de Nós (F10)
      if (this.currentTool === 'shape') {
        // Clicou em uma alça Bézier de controle
        if (e.target.classList.contains('corel-node-cp') || e.target.classList.contains('corel-cp-hit')) {
          const nodeIdx = parseInt(e.target.dataset.nodeIndex, 10);
          const cp = parseInt(e.target.dataset.cp, 10);
          this.nodeState.activeControlPoint = { nodeIndex: nodeIdx, cp };
          this.nodeState.isDraggingCp = true;
          this.startPointer = pt;
          e.stopPropagation();
          return;
        }

        // Clicou na linha entre os nós (segmento de contorno)
        if (e.target.classList.contains('corel-segment-line') || e.target.classList.contains('corel-segment-hit')) {
          const segIdx = parseInt(e.target.dataset.segmentIndex, 10);
          this.nodeState.selectedSegmentIndex = segIdx;
          this.nodeState.selectedNodeIndex = segIdx;
          this.nodeState.isDraggingSegment = true;
          this.startPointer = pt;

          const cmd = this.nodeState.commands[segIdx];
          const prev = this.nodeState.commands[segIdx - 1] || { x: cmd.x - 20, y: cmd.y };

          if (cmd.type === 'L') {
            cmd.type = 'C';
            cmd.cp1x = prev.x + (cmd.x - prev.x) / 3;
            cmd.cp1y = prev.y + (cmd.y - prev.y) / 3;
            cmd.cp2x = prev.x + (cmd.x - prev.x) * 2 / 3;
            cmd.cp2y = prev.y + (cmd.y - prev.y) * 2 / 3;
          }

          if (cmd.type === 'C') {
            this.nodeState.initialCp1 = { x: cmd.cp1x, y: cmd.cp1y };
            this.nodeState.initialCp2 = { x: cmd.cp2x, y: cmd.cp2y };
          }

          this.renderNodeOverlay();
          e.stopPropagation();
          return;
        }

        // Clicou em um nó quadrado (handle visual ou hit-area ampla)
        if (e.target.classList.contains('corel-node-handle') || e.target.classList.contains('corel-node-hit')) {
          const nodeIdx = parseInt(e.target.dataset.nodeIndex, 10);
          this.selectNode(nodeIdx, e.shiftKey);
          this.nodeState.selectedSegmentIndex = nodeIdx;
          this.nodeState.isDraggingNode = true;
          this.startPointer = pt;
          const cmd = this.nodeState.commands[nodeIdx];
          this.nodeState.nodeInitialPos = { x: cmd.x, y: cmd.y };
          if (cmd.type === 'C') {
            this.nodeState.initialCp1 = { x: cmd.cp1x, y: cmd.cp1y };
            this.nodeState.initialCp2 = { x: cmd.cp2x, y: cmd.cp2y };
          }
          if (nodeIdx + 1 < this.nodeState.commands.length && this.nodeState.commands[nodeIdx + 1].type === 'C') {
            const nextCmd = this.nodeState.commands[nodeIdx + 1];
            this.nodeState.initialNextCp1 = { x: nextCmd.cp1x, y: nextCmd.cp1y };
          }
          this.renderNodeOverlay();
          e.stopPropagation();
          return;
        }

        // Clicou em um objeto existente que NÃO seja uma imagem (vetor existente)
        const clickedObj = this.findTopDrawingObject(e.target);
        if (clickedObj && clickedObj.tagName.toLowerCase() !== 'image') {
          if (e.shiftKey && this.nodeState.targetElement && this.nodeState.targetElement !== clickedObj) {
            // Shift+clique em outro objeto no modo Forma: combina os dois e mostra os nós de ambos!
            if (!this.selectedElements.includes(clickedObj)) {
              this.selectedElements.push(clickedObj);
            }
            this.combineSelectedCurves();
            return;
          }
          this.selectElement(clickedObj);
          if (clickedObj.tagName.toLowerCase() !== 'path') {
            this.convertElementToCurves(clickedObj);
          } else {
            this.setupNodeEditing(clickedObj);
          }
          this.renderNodeOverlay();
          return;
        }

        // Clicou sobre a imagem de referência ou na prancheta vazia:
        // Registra início de possível arraste de caixa elástica (Marquee de Nós)
        this.nodeMarqueeStartPt = pt;
        this.isNodeMarqueeSelecting = false;
        this.nodeMarqueeShift = e.shiftKey;
        return;
      }

      // 1. Interação da Ferramenta de Corte (Crop Handle)
      if (this.isCropping && e.target.dataset.cropHandle) {
        this.isTransforming = true;
        this.activeHandle = e.target.dataset.cropHandle;
        this.initialCropRect = { ...this.cropRect };
        e.stopPropagation();
        return;
      }

      // 2. Clicou em uma alça de redimensionamento / rotação / mover (ou na caixa de seleção)
      if (e.target.classList.contains('corel-handle') || e.target.classList.contains('corel-selection-box')) {
        const handle = e.target.dataset.handle || 'move';

        if (handle === 'move') {
          const under = document.elementsFromPoint(e.clientX, e.clientY);
          const hit = under.map(el => this.findTopDrawingObject(el)).find(obj => obj !== null);

          if (e.shiftKey) {
            // Shift + clique na caixa de seleção: toggle do objeto específico clicado por baixo
            if (hit) {
              if (this.selectedElements.includes(hit)) {
                this.deselectElement(hit);
              } else {
                this.selectElement(hit, true);
              }
            }
            return;
          }

          // Clique normal sem Shift:
          // Se clicou sobre um objeto que NÃO fazia parte da seleção atual:
          if (hit && !this.selectedElements.includes(hit)) {
            this.selectElement(hit, false);
          }

          // Inicia o arrasto conjunto de todos os objetos selecionados (múltiplas imagens, formas, etc.)!
          this.isTransforming = true;
          this.activeHandle = 'move';
          this.initialBBox = this.getSelectionBBox();
          this.snapshotElementsTransform();
          e.stopPropagation();
          return;
        }

        this.isTransforming = true;
        this.activeHandle = handle;
        this.initialBBox = this.getSelectionBBox();
        this.snapshotElementsTransform();
        e.stopPropagation();
        return;
      }

      // 3. Ferramenta Seleção (Pick)
      if (this.currentTool === 'pick') {
        const clickedObj = this.findTopDrawingObject(e.target);
        if (clickedObj && !e.altKey) {
          if (e.shiftKey) {
            // Shift + clique: toggle seleção do elemento
            if (this.selectedElements.includes(clickedObj)) {
              this.deselectElement(clickedObj);
              return;
            } else {
              this.selectElement(clickedObj, true);
            }
          } else {
            // Clique sem Shift: se o elemento NÃO está na seleção, seleciona apenas ele
            if (!this.selectedElements.includes(clickedObj)) {
              this.selectElement(clickedObj, false);
            }
            // Se já estava na seleção, mantém todos selecionados para arrastar o conjunto!
          }
          this.isTransforming = true;
          this.activeHandle = 'move';
          this.initialBBox = this.getSelectionBBox();
          this.snapshotElementsTransform();
        } else {
          // Clicou no vazio da prancheta ou segurou Alt: Inicia Seleção Elástica (Marquee Box)
          if (!e.shiftKey) {
            this.clearSelection();
          }
          this.isMarqueeSelecting = true;
          this.marqueeStartPt = pt;
          this.marqueeInitialSelected = e.shiftKey ? [...this.selectedElements] : [];
          this.updateMarqueeBox(pt.x, pt.y, 0, 0);
        }
        return;
      }

      // 3.5 Ferramenta Caneta Bézier Interativa (Linha Elástica / Cliques Contínuos / Redesenho)
      if (this.currentTool === 'bezier') {
        this.handlePenMouseDown(pt, e);
        return;
      }

      // 3.6 Ferramenta Texto Artístico (Edição Direta na Tela com Cursor Piscando WYSIWYG)
      if (this.currentTool === 'text') {
        const clickedObj = this.findTopDrawingObject(e.target);
        if (clickedObj && clickedObj.tagName.toLowerCase() === 'text') {
          this.startInlineTextEdit(clickedObj);
        } else {
          this.startInlineTextEdit(null, pt);
        }
        return;
      }

      // 4. Ferramentas de Criação de Formas (Retângulo, Círculo, Polígono, Mão Livre F5)
      if (['rect', 'ellipse', 'polygon', 'freehand'].includes(this.currentTool)) {
        this.isDrawing = true;
        this.drawStartPt = pt;
        this.startDrawElement(pt);
      }
    });

    window.addEventListener('mousemove', (e) => {
      const pt = this.canvas.clientToSvg(e.clientX, e.clientY);
      this.lastMouseSvgPos = pt;

      // Régua / Medição Real (M)
      if (this.currentTool === 'measure' && (this.measureState.isMeasuring || this.measureState.isDraggingHandle)) {
        this.handleMeasureMouseMove(pt, e);
        return;
      }

      // Caneta Bézier: Atualiza a linha elástica viva ("rubberband") ou curvatura suave
      if (this.currentTool === 'bezier' && this.penState && this.penState.isDrawing) {
        this.handlePenMouseMove(pt, e);
        return;
      }

      // Seleção Elástica com Caixa / Marquee Selection (Arrastar para selecionar múltiplos objetos)
      if (this.isMarqueeSelecting && this.marqueeStartPt) {
        const x = Math.min(this.marqueeStartPt.x, pt.x);
        const y = Math.min(this.marqueeStartPt.y, pt.y);
        const w = Math.abs(pt.x - this.marqueeStartPt.x);
        const h = Math.abs(pt.y - this.marqueeStartPt.y);

        this.updateMarqueeBox(x, y, w, h);

        if (w > 3 || h > 3) {
          this.evaluateMarqueeSelection(x, y, w, h, e.shiftKey);
        }
        return;
      }

      // Borracha no Canvas
      if (this.isErasingCanvas) {
        this.paintCanvasEraser(pt);
        return;
      }

      // Corte Interativo
      if (this.isCropping && this.isTransforming && this.initialCropRect) {
        const dx = pt.x - this.startPointer.x;
        const dy = pt.y - this.startPointer.y;
        const ic = this.initialCropRect;

        if (this.activeHandle === 'crop-se') {
          this.cropRect.width = Math.max(10, ic.width + dx);
          this.cropRect.height = Math.max(10, ic.height + dy);
        } else if (this.activeHandle === 'crop-nw') {
          this.cropRect.width = Math.max(10, ic.width - dx);
          this.cropRect.height = Math.max(10, ic.height - dy);
          this.cropRect.x = ic.x + dx;
          this.cropRect.y = ic.y + dy;
        } else if (this.activeHandle === 'crop-ne') {
          this.cropRect.width = Math.max(10, ic.width + dx);
          this.cropRect.height = Math.max(10, ic.height - dy);
          this.cropRect.y = ic.y + dy;
        } else if (this.activeHandle === 'crop-sw') {
          this.cropRect.width = Math.max(10, ic.width - dx);
          this.cropRect.height = Math.max(10, ic.height + dy);
          this.cropRect.x = ic.x + dx;
        }

        this.renderCropOverlay();
        return;
      }

      // Mover ou Redimensionar Objeto
      if (this.isTransforming && this.initialBBox) {
        const dx = pt.x - this.startPointer.x;
        const dy = pt.y - this.startPointer.y;
        this.applyTransformDelta(dx, dy, e.shiftKey, e.ctrlKey);
        this.updateTransformOverlay();
        this.updatePropertyBar();
        return;
      }

      // Arrastar Nó, Ponto de Controle Bézier ou Segmento de Linha (Ferramenta Forma F10)
      if (this.currentTool === 'shape') {
        if (this.nodeMarqueeStartPt) {
          const dist = Math.hypot(pt.x - this.nodeMarqueeStartPt.x, pt.y - this.nodeMarqueeStartPt.y);
          if (dist > 5) {
            this.isNodeMarqueeSelecting = true;
            const x = Math.min(this.nodeMarqueeStartPt.x, pt.x);
            const y = Math.min(this.nodeMarqueeStartPt.y, pt.y);
            const w = Math.abs(pt.x - this.nodeMarqueeStartPt.x);
            const h = Math.abs(pt.y - this.nodeMarqueeStartPt.y);
            this.updateMarqueeBox(x, y, w, h);
            this.selectNodesInBox(x, y, w, h, this.nodeMarqueeShift);
            return;
          }
        }

        if (this.nodeState.isDraggingSegment && this.nodeState.selectedSegmentIndex >= 0) {
          const dx = pt.x - this.startPointer.x;
          const dy = pt.y - this.startPointer.y;
          const cmd = this.nodeState.commands[this.nodeState.selectedSegmentIndex];
          if (cmd && cmd.type === 'C' && this.nodeState.initialCp1 && this.nodeState.initialCp2) {
            cmd.cp1x = this.nodeState.initialCp1.x + dx;
            cmd.cp1y = this.nodeState.initialCp1.y + dy;
            cmd.cp2x = this.nodeState.initialCp2.x + dx;
            cmd.cp2y = this.nodeState.initialCp2.y + dy;
            if (this.nodeState.targetElement) {
              this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(this.nodeState.commands));
            }
            this.renderNodeOverlay();
            return;
          }
        }

        if (this.nodeState.isDraggingNode && this.nodeState.selectedNodeIndex >= 0) {
          const dx = pt.x - this.startPointer.x;
          const dy = pt.y - this.startPointer.y;
          const cmd = this.nodeState.commands[this.nodeState.selectedNodeIndex];
          cmd.x = this.nodeState.nodeInitialPos.x + dx;
          cmd.y = this.nodeState.nodeInitialPos.y + dy;

          if (cmd.type === 'C' && this.nodeState.initialCp2) {
            cmd.cp2x = this.nodeState.initialCp2.x + dx;
            cmd.cp2y = this.nodeState.initialCp2.y + dy;
          }
          if (this.nodeState.selectedNodeIndex + 1 < this.nodeState.commands.length && this.nodeState.commands[this.nodeState.selectedNodeIndex + 1].type === 'C' && this.nodeState.initialNextCp1) {
            const nextCmd = this.nodeState.commands[this.nodeState.selectedNodeIndex + 1];
            nextCmd.cp1x = this.nodeState.initialNextCp1.x + dx;
            nextCmd.cp1y = this.nodeState.initialNextCp1.y + dy;
          }

          if (this.nodeState.targetElement) {
            this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(this.nodeState.commands));
          }
          this.renderNodeOverlay();
          return;
        }

        if (this.nodeState.isDraggingCp && this.nodeState.activeControlPoint) {
          const { nodeIndex, cp } = this.nodeState.activeControlPoint;
          const cmd = this.nodeState.commands[nodeIndex];
          if (cmd) {
            if (cp === 1) {
              cmd.cp1x = pt.x;
              cmd.cp1y = pt.y;
            } else {
              cmd.cp2x = pt.x;
              cmd.cp2y = pt.y;
            }
            if (this.nodeState.targetElement) {
              this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(this.nodeState.commands));
            }
            this.renderNodeOverlay();
          }
          return;
        }
      }

      // Desenho de Formas
      if (this.isDrawing && this.currentDrawElement) {
        this.updateDrawElement(pt, e.shiftKey, e.ctrlKey);
      }
    });

    window.addEventListener('mouseup', (e) => {
      const pt = (e && e.clientX !== undefined) ? this.canvas.clientToSvg(e.clientX, e.clientY) : null;

      // Régua / Medição Real (M)
      if (this.currentTool === 'measure' && (this.measureState.isMeasuring || this.measureState.isDraggingHandle)) {
        this.handleMeasureMouseUp(pt, e);
      }

      // Caneta Bézier: Soltar clique de curvatura suave
      if (this.currentTool === 'bezier' && this.penState && this.penState.isDrawing) {
        this.handlePenMouseUp(pt, e);
      }

      // Conclusão da Seleção Elástica (Marquee Box)
      if (this.isMarqueeSelecting) {
        this.isMarqueeSelecting = false;
        this.removeMarqueeBox();
        this.marqueeStartPt = null;
        this.marqueeInitialSelected = null;

        if (this.selectedElements.length > 0) {
          this.updateTransformOverlay();
          this.updatePropertyBar();
          this.updateStatusBar();
          this.updateObjectsTree();
        } else {
          this.clearSelection();
        }
      }

      if (this.isErasingCanvas) {
        this.finishCanvasEraser();
      }

      if (this.currentTool === 'shape') {
        if (this.isNodeMarqueeSelecting) {
          this.isNodeMarqueeSelecting = false;
          this.removeMarqueeBox();
          this.nodeMarqueeStartPt = null;
          this.renderNodeOverlay();
        } else if (this.nodeMarqueeStartPt) {
          const clickPt = this.nodeMarqueeStartPt;
          this.nodeMarqueeStartPt = null;
          this.handleShapeDrawingClick(clickPt, e);
        }
      }

      if (this.nodeState.isDraggingNode || this.nodeState.isDraggingCp || this.nodeState.isDraggingSegment) {
        this.nodeState.isDraggingNode = false;
        this.nodeState.isDraggingCp = false;
        this.nodeState.isDraggingSegment = false;
        this.saveState();
      }

      if (this.isTransforming) {
        // Se foi apenas um clique sem deslocamento (< 3px) no vazio entre os objetos:
        if (this.activeHandle === 'move' && this.startPointer && pt) {
          const moveDist = Math.hypot(pt.x - this.startPointer.x, pt.y - this.startPointer.y);
          if (moveDist < 3 && e && e.clientX !== undefined) {
            const under = document.elementsFromPoint(e.clientX, e.clientY);
            const hit = under.map(el => this.findTopDrawingObject(el)).find(obj => obj !== null);
            if (!hit) {
              this.isTransforming = false;
              this.activeHandle = null;
              this.initialBBox = null;
              this.clearSmartSnapGuides();
              this.clearSelection();
              return;
            }
          }
        }

        this.isTransforming = false;
        this.activeHandle = null;
        this.initialBBox = null;
        this.clearSmartSnapGuides();
        this.saveState();
      }

      if (this.isDrawing) {
        this.isDrawing = false;
        this.finishDrawElement();
      }
    });

    svg.addEventListener('dblclick', (e) => {
      // Caneta Bézier: Duplo clique encerra a linha aberta
      if (this.currentTool === 'bezier' && this.penState && this.penState.isDrawing) {
        this.finishPenDrawing(false);
        return;
      }

      // Duplo clique em texto artístico: abre imediatamente para edição inline na tela!
      const clickedText = this.findTopDrawingObject(e.target);
      if (clickedText && clickedText.tagName.toLowerCase() === 'text') {
        this.startInlineTextEdit(clickedText);
        return;
      }

      if (this.currentTool === 'shape') {
        const pt = this.canvas.clientToSvg(e.clientX, e.clientY);
        if (e.target.classList.contains('corel-node-handle') || e.target.classList.contains('corel-node-hit')) {
          const nodeIdx = parseInt(e.target.dataset.nodeIndex, 10);
          this.deleteNode(nodeIdx);
          return;
        }
        if (e.target.classList.contains('corel-segment-line') || e.target.classList.contains('corel-segment-hit')) {
          const segIdx = parseInt(e.target.dataset.segmentIndex, 10);
          this.insertNodeAtSegment(segIdx, pt);
          return;
        }
        if (this.nodeState.targetElement) {
          this.insertNodeAtPoint(pt);
          return;
        }
      }
    });
  }

  // ============================================================
  // BORRACHA NO CANVAS PRINCIPAL (DIRETO NA IMAGEM)
  // ============================================================
  startCanvasEraser(imgEl, pt) {
    this.isErasingCanvas = true;
    this.canvasEraserTarget = imgEl;
    this.lastEraserImgPt = null;

    // Se já tivermos o offscreen canvas pronto para a mesma imagem, inicia instantaneamente
    if (this.canvasEraserOffscreen && this.canvasEraserLoadedTarget === imgEl) {
      this.paintCanvasEraser(pt);
      return;
    }

    const href = imgEl.getAttribute('href');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const offscreen = document.createElement('canvas');
      offscreen.width = img.naturalWidth;
      offscreen.height = img.naturalHeight;
      const ctx = offscreen.getContext('2d');
      ctx.drawImage(img, 0, 0);
      this.canvasEraserOffscreen = offscreen;
      this.canvasEraserCtx = ctx;
      this.canvasEraserLoadedTarget = imgEl;
      this.lastEraserImgPt = null;
      this.paintCanvasEraser(pt);
    };
    img.src = href;
  }

  paintCanvasEraser(pt) {
    if (!this.isErasingCanvas || !this.canvasEraserOffscreen || !this.canvasEraserTarget) return;
    const imgEl = this.canvasEraserTarget;
    const x = parseFloat(imgEl.getAttribute('x') || 0);
    const y = parseFloat(imgEl.getAttribute('y') || 0);
    const w = parseFloat(imgEl.getAttribute('width') || (imgEl.getBBox ? imgEl.getBBox().width : 100));
    const h = parseFloat(imgEl.getAttribute('height') || (imgEl.getBBox ? imgEl.getBBox().height : 100));

    const relX = (pt.x - x) / w;
    const relY = (pt.y - y) / h;
    if (relX < 0 || relX > 1 || relY < 0 || relY > 1) {
      this.lastEraserImgPt = null;
      return;
    }

    const natW = this.canvasEraserOffscreen.width;
    const natH = this.canvasEraserOffscreen.height;
    const imgX = relX * natW;
    const imgY = relY * natH;

    const slider = document.getElementById('eraser-size-slider');
    const eSize = slider ? parseInt(slider.value, 10) : 25;
    const scaleFactor = natW / w;
    const radius = Math.max(2, (eSize / 2) * scaleFactor);

    const ctx = this.canvasEraserCtx;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = radius * 2;

    if (this.lastEraserImgPt) {
      // Traço contínuo perfeito: interpola uma linha com pontas redondas entre o ponto anterior e o atual
      ctx.beginPath();
      ctx.moveTo(this.lastEraserImgPt.x, this.lastEraserImgPt.y);
      ctx.lineTo(imgX, imgY);
      ctx.stroke();
    } else {
      // Ponto inicial ou clique único
      ctx.beginPath();
      ctx.arc(imgX, imgY, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    this.lastEraserImgPt = { x: imgX, y: imgY };

    // Renderização em tempo real suave (60 FPS) usando requestAnimationFrame para não travar os eventos do mouse
    if (!this.eraserRafPending) {
      this.eraserRafPending = true;
      requestAnimationFrame(() => {
        if (this.canvasEraserOffscreen && this.canvasEraserTarget) {
          const dataUrl = this.canvasEraserOffscreen.toDataURL('image/png');
          this.canvasEraserTarget.setAttribute('href', dataUrl);
          this.canvasEraserTarget.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', dataUrl);
        }
        this.eraserRafPending = false;
      });
    }
  }

  finishCanvasEraser() {
    if (this.isErasingCanvas) {
      this.isErasingCanvas = false;
      this.lastEraserImgPt = null;
      if (this.canvasEraserOffscreen && this.canvasEraserTarget) {
        const dataUrl = this.canvasEraserOffscreen.toDataURL('image/png');
        this.canvasEraserTarget.setAttribute('href', dataUrl);
        this.canvasEraserTarget.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', dataUrl);
      }
      this.saveState();
    }
  }

  findTopDrawingObject(target) {
    let node = target;
    while (node && node !== this.canvas.svg) {
      if (node.parentNode === this.canvas.objectsLayer) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  snapshotElementsTransform() {
    this.elementsInitialData = this.selectedElements.map(el => {
      const tag = el.tagName.toLowerCase();
      if (tag === 'image') {
        el.setAttribute('preserveAspectRatio', 'none');
      }
      let tx = 0, ty = 0;
      const tr = el.getAttribute('transform') || '';
      const match = /^\s*translate\(\s*([-\d.]+)[,\s]+([-\d.]+)\s*\)/.exec(tr);
      if (match) {
        tx = parseFloat(match[1]);
        ty = parseFloat(match[2]);
      }

      const data = {
        el,
        tag,
        x: parseFloat(el.getAttribute('x') || 0),
        y: parseFloat(el.getAttribute('y') || 0),
        cx: parseFloat(el.getAttribute('cx') || 0),
        cy: parseFloat(el.getAttribute('cy') || 0),
        width: parseFloat(el.getAttribute('width') || 0),
        height: parseFloat(el.getAttribute('height') || 0),
        r: parseFloat(el.getAttribute('r') || 0),
        rx: parseFloat(el.getAttribute('rx') || 0),
        ry: parseFloat(el.getAttribute('ry') || 0),
        fontSize: parseFloat(el.getAttribute('font-size') || 36),
        transform: tr,
        tx,
        ty
      };

      if (tag === 'path') {
        const d = el.getAttribute('d') || '';
        data.initialD = d;
        data.initialCommands = this.parsePathD(d);
      } else if (tag === 'polygon') {
        const ptsAttr = el.getAttribute('points') || '';
        data.initialPointsStr = ptsAttr;
        data.initialPoints = ptsAttr.trim().split(/\s+/).map(p => {
          const parts = p.split(',');
          return { x: parseFloat(parts[0]) || 0, y: parseFloat(parts[1]) || 0 };
        });
      } else if (tag === 'text') {
        data.origX = parseFloat(el.dataset.origX || el.getAttribute('x') || 0);
        data.origY = parseFloat(el.dataset.origY || el.getAttribute('y') || 0);
        if (el.dataset.pathId) {
          const pathEl = document.getElementById(el.dataset.pathId);
          if (pathEl) {
            const pd = pathEl.getAttribute('d') || '';
            data.pathEl = pathEl;
            data.initialPathCommands = this.parsePathD(pd);
          }
        }
      }

      return data;
    });
  }

  applyTransformDelta(dx, dy, shiftKey = false, ctrlKey = false) {
    const handle = this.activeHandle;
    const b = this.initialBBox;
    if (!b || !this.elementsInitialData || this.elementsInitialData.length === 0) return;

    if (handle === 'move') {
      let finalDx = dx;
      let finalDy = dy;

      if (this.smartSnapActive && !shiftKey) {
        const snap = this.calculateSmartSnap(b, dx, dy);
        finalDx = snap.dx;
        finalDy = snap.dy;
        this.renderSmartSnapGuides(snap.guides);
      } else {
        this.clearSmartSnapGuides();
      }

      this.elementsInitialData.forEach(d => {
        // Se o elemento possui atributo transform (ex: rotacionado, agrupado ou com escala),
        // o deslocamento DEVE ser aplicado no espaço pai através do transform externo
        // para NUNCA inverter os eixos do mouse!
        if (d.transform && d.transform.trim() !== '') {
          if (/^\s*translate\(\s*[-\d.]+[,\s]+[-\d.]+\s*\)/.test(d.transform)) {
            const newTx = d.tx + finalDx;
            const newTy = d.ty + finalDy;
            d.el.setAttribute('transform', d.transform.replace(/^\s*translate\(\s*[-\d.]+[,\s]+[-\d.]+\s*\)/, `translate(${newTx}, ${newTy})`));
          } else {
            d.el.setAttribute('transform', `translate(${finalDx}, ${finalDy}) ${d.transform}`.trim());
          }
          return;
        }

        if (d.tag === 'rect' || d.tag === 'image' || d.tag === 'text') {
          const newX = d.x + finalDx;
          const newY = d.y + finalDy;
          d.el.setAttribute('x', newX);
          d.el.setAttribute('y', newY);
          if (d.tag === 'text') {
            d.el.querySelectorAll('tspan').forEach(ts => {
              if (ts.hasAttribute('x')) ts.setAttribute('x', newX);
            });
            if (d.el.dataset.origX !== undefined) {
              d.el.dataset.origX = d.origX + finalDx;
              d.el.dataset.origY = d.origY + finalDy;
            }
            if (d.pathEl && d.initialPathCommands && d.initialPathCommands.length > 0) {
              const movedCmds = d.initialPathCommands.map(c => {
                const mc = { ...c };
                if (mc.x !== undefined) mc.x = c.x + finalDx;
                if (mc.y !== undefined) mc.y = c.y + finalDy;
                if (mc.cp1x !== undefined) mc.cp1x = c.cp1x + finalDx;
                if (mc.cp1y !== undefined) mc.cp1y = c.cp1y + finalDy;
                if (mc.cp2x !== undefined) mc.cp2x = c.cp2x + finalDx;
                if (mc.cp2y !== undefined) mc.cp2y = c.cp2y + finalDy;
                return mc;
              });
              d.pathEl.setAttribute('d', this.commandsToPathD(movedCmds));
            }
          }
        } else if (d.tag === 'circle' || d.tag === 'ellipse') {
          d.el.setAttribute('cx', d.cx + finalDx);
          d.el.setAttribute('cy', d.cy + finalDy);
        } else if (d.tag === 'polygon' && d.initialPoints && d.initialPoints.length > 0) {
          const moved = d.initialPoints.map(p => `${(p.x + finalDx).toFixed(1)},${(p.y + finalDy).toFixed(1)}`).join(' ');
          d.el.setAttribute('points', moved);
        } else if (d.tag === 'path' && d.initialCommands && d.initialCommands.length > 0) {
          const movedCmds = d.initialCommands.map(c => {
            const mc = { ...c };
            if (mc.x !== undefined) mc.x = c.x + finalDx;
            if (mc.y !== undefined) mc.y = c.y + finalDy;
            if (mc.cp1x !== undefined) mc.cp1x = c.cp1x + finalDx;
            if (mc.cp1y !== undefined) mc.cp1y = c.cp1y + finalDy;
            if (mc.cp2x !== undefined) mc.cp2x = c.cp2x + finalDx;
            if (mc.cp2y !== undefined) mc.cp2y = c.cp2y + finalDy;
            return mc;
          });
          d.el.setAttribute('d', this.commandsToPathD(movedCmds));
        } else {
          const newTx = d.tx + finalDx;
          const newTy = d.ty + finalDy;
          d.el.setAttribute('transform', `translate(${newTx}, ${newTy})`);
        }
      });
      return;
    }

    if (handle === 'rot') {
      const centerX = b.x + b.width / 2;
      const centerY = b.y + b.height / 2;
      const angleRad = Math.atan2(this.startPointer.y + dy - centerY, this.startPointer.x + dx - centerX);
      let deg = Math.round(angleRad * (180 / Math.PI)) + 90;
      if (ctrlKey) deg = Math.round(deg / 15) * 15;

      this.selectedElements.forEach(el => {
        el.setAttribute('transform', `rotate(${deg}, ${centerX}, ${centerY})`);
      });
      return;
    }

    let newX = b.x;
    let newY = b.y;
    let newW = b.width;
    let newH = b.height;

    if (handle === 'se') {
      newW = Math.max(5, b.width + dx);
      newH = Math.max(5, b.height + dy);
    } else if (handle === 'sw') {
      newW = Math.max(5, b.width - dx);
      newH = Math.max(5, b.height + dy);
    } else if (handle === 'ne') {
      newW = Math.max(5, b.width + dx);
      newH = Math.max(5, b.height - dy);
    } else if (handle === 'nw') {
      newW = Math.max(5, b.width - dx);
      newH = Math.max(5, b.height - dy);
    } else if (handle === 'e') {
      newW = Math.max(5, b.width + dx);
    } else if (handle === 'w') {
      newW = Math.max(5, b.width - dx);
    } else if (handle === 's') {
      newH = Math.max(5, b.height + dy);
    } else if (handle === 'n') {
      newH = Math.max(5, b.height - dy);
    }

    const isCorner = ['se', 'sw', 'ne', 'nw'].includes(handle);
    const lockAspect = this.lockAspect !== undefined ? this.lockAspect : true;
    if (isCorner && (lockAspect ? !shiftKey : ctrlKey)) {
      const origAspect = b.width / b.height;
      if (newW / origAspect < newH) {
        newH = newW / origAspect;
      } else {
        newW = newH * origAspect;
      }
    }

    // Recalcula newX e newY baseado em newW e newH finais garantindo ancoragem precisa
    if (handle === 'nw' || handle === 'w' || handle === 'sw') {
      newX = b.x + (b.width - newW);
    }
    if (handle === 'nw' || handle === 'n' || handle === 'ne') {
      newY = b.y + (b.height - newH);
    }

    const scaleX = newW / b.width;
    const scaleY = newH / b.height;

    this.elementsInitialData.forEach(d => {
      if (d.tag === 'rect' || d.tag === 'image') {
        d.el.setAttribute('x', newX + (d.x - b.x) * scaleX);
        d.el.setAttribute('y', newY + (d.y - b.y) * scaleY);
        d.el.setAttribute('width', Math.max(1, d.width * scaleX));
        d.el.setAttribute('height', Math.max(1, d.height * scaleY));
        if (d.tag === 'image') {
          d.el.setAttribute('preserveAspectRatio', 'none');
        }
      } else if (d.tag === 'circle') {
        const newCx = newX + (d.cx - b.x) * scaleX;
        const newCy = newY + (d.cy - b.y) * scaleY;
        d.el.setAttribute('cx', newCx);
        d.el.setAttribute('cy', newCy);
        d.el.setAttribute('r', Math.max(1, d.r * Math.max(scaleX, scaleY)));
      } else if (d.tag === 'ellipse') {
        const newCx = newX + (d.cx - b.x) * scaleX;
        const newCy = newY + (d.cy - b.y) * scaleY;
        d.el.setAttribute('cx', newCx);
        d.el.setAttribute('cy', newCy);
        d.el.setAttribute('rx', Math.max(1, d.rx * scaleX));
        d.el.setAttribute('ry', Math.max(1, d.ry * scaleY));
      } else if (d.tag === 'text') {
        const textTargetX = newX + (d.x - b.x) * scaleX;
        const textTargetY = newY + (d.y - b.y) * scaleY;
        const newFontSize = Math.max(6, Math.round(d.fontSize * scaleY));
        d.el.setAttribute('x', textTargetX);
        d.el.setAttribute('y', textTargetY);
        d.el.setAttribute('font-size', newFontSize);
        d.el.querySelectorAll('tspan').forEach(ts => {
          if (ts.hasAttribute('x')) ts.setAttribute('x', textTargetX);
        });
      } else if (d.tag === 'polygon' && d.initialPoints && d.initialPoints.length > 0) {
        const scaledPts = d.initialPoints.map(p => {
          const px = newX + (p.x - b.x) * scaleX;
          const py = newY + (p.y - b.y) * scaleY;
          return `${px.toFixed(1)},${py.toFixed(1)}`;
        }).join(' ');
        d.el.setAttribute('points', scaledPts);
      } else if (d.tag === 'path' && d.initialCommands && d.initialCommands.length > 0) {
        const scaledCmds = d.initialCommands.map(c => {
          const sc = { ...c };
          if (sc.x !== undefined) sc.x = newX + (c.x - b.x) * scaleX;
          if (sc.y !== undefined) sc.y = newY + (c.y - b.y) * scaleY;
          if (sc.cp1x !== undefined) sc.cp1x = newX + (c.cp1x - b.x) * scaleX;
          if (sc.cp1y !== undefined) sc.cp1y = newY + (c.cp1y - b.y) * scaleY;
          if (sc.cp2x !== undefined) sc.cp2x = newX + (c.cp2x - b.x) * scaleX;
          if (sc.cp2y !== undefined) sc.cp2y = newY + (c.cp2y - b.y) * scaleY;
          return sc;
        });
        d.el.setAttribute('d', this.commandsToPathD(scaledCmds));
      }
    });
  }

  // ============================================================
  // CRIAÇÃO DE FORMAS (RETÂNGULO, CÍRCULO, POLÍGONO/ESTRELA, ETC.)
  // ============================================================
  startDrawElement(pt) {
    const ns = 'http://www.w3.org/2000/svg';
    const fill = this.palette ? this.palette.currentFill : '#00e5ff';
    const stroke = this.palette ? this.palette.currentStroke : '#000000';
    const strokeWidth = document.getElementById('sel-stroke-width')?.value || '2';

    if (this.currentTool === 'rect') {
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', pt.x);
      rect.setAttribute('y', pt.y);
      rect.setAttribute('width', '1');
      rect.setAttribute('height', '1');
      rect.setAttribute('fill', fill);
      rect.setAttribute('stroke', stroke);
      rect.setAttribute('stroke-width', strokeWidth);
      this.canvas.objectsLayer.appendChild(rect);
      this.currentDrawElement = rect;
    } else if (this.currentTool === 'ellipse') {
      const ell = document.createElementNS(ns, 'ellipse');
      ell.setAttribute('cx', pt.x);
      ell.setAttribute('cy', pt.y);
      ell.setAttribute('rx', '1');
      ell.setAttribute('ry', '1');
      ell.setAttribute('fill', fill);
      ell.setAttribute('stroke', stroke);
      ell.setAttribute('stroke-width', strokeWidth);
      this.canvas.objectsLayer.appendChild(ell);
      this.currentDrawElement = ell;
    } else if (this.currentTool === 'polygon') {
      const star = document.createElementNS(ns, 'polygon');
      star.setAttribute('fill', fill);
      star.setAttribute('stroke', stroke);
      star.setAttribute('stroke-width', strokeWidth);
      this.canvas.objectsLayer.appendChild(star);
      this.currentDrawElement = star;
    } else if (this.currentTool === 'freehand') {
      const path = document.createElementNS(ns, 'path');
      this.freehandPoints = [pt];
      const strokeColor = (stroke && stroke !== 'none') ? stroke : '#000000';
      const sWidth = (strokeWidth && strokeWidth !== '0') ? strokeWidth : '2';

      path.setAttribute('d', `M ${pt.x} ${pt.y} L ${pt.x + 0.1} ${pt.y + 0.1}`);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', strokeColor);
      path.setAttribute('stroke-width', sWidth);
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      this.canvas.objectsLayer.appendChild(path);
      this.currentDrawElement = path;
    }
  }

  updateDrawElement(pt, shiftKey, ctrlKey) {
    if (!this.currentDrawElement) return;

    if (this.currentTool === 'rect') {
      let x = Math.min(this.drawStartPt.x, pt.x);
      let y = Math.min(this.drawStartPt.y, pt.y);
      let w = Math.abs(pt.x - this.drawStartPt.x);
      let h = Math.abs(pt.y - this.drawStartPt.y);

      if (ctrlKey) {
        const side = Math.max(w, h);
        w = side;
        h = side;
      }

      this.currentDrawElement.setAttribute('x', x);
      this.currentDrawElement.setAttribute('y', y);
      this.currentDrawElement.setAttribute('width', Math.max(1, w));
      this.currentDrawElement.setAttribute('height', Math.max(1, h));
    } else if (this.currentTool === 'ellipse') {
      let rx = Math.abs(pt.x - this.drawStartPt.x);
      let ry = Math.abs(pt.y - this.drawStartPt.y);

      if (ctrlKey) {
        const r = Math.max(rx, ry);
        rx = r;
        ry = r;
      }

      this.currentDrawElement.setAttribute('rx', Math.max(1, rx));
      this.currentDrawElement.setAttribute('ry', Math.max(1, ry));
    } else if (this.currentTool === 'polygon') {
      const cx = this.drawStartPt.x;
      const cy = this.drawStartPt.y;
      const rOuter = Math.sqrt((pt.x - cx)**2 + (pt.y - cy)**2);
      const rInner = rOuter * 0.45;
      const points = [];
      const spikes = 5;

      for (let i = 0; i < spikes * 2; i++) {
        const angle = (i * Math.PI) / spikes - Math.PI / 2;
        const r = (i % 2 === 0) ? rOuter : rInner;
        points.push(`${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)}`);
      }
      this.currentDrawElement.setAttribute('points', points.join(' '));
    } else if (this.currentTool === 'freehand') {
      const last = this.freehandPoints[this.freehandPoints.length - 1];
      const dist = Math.hypot(pt.x - last.x, pt.y - last.y);
      if (dist >= 1.5) {
        this.freehandPoints.push(pt);
        let d = `M ${this.freehandPoints[0].x} ${this.freehandPoints[0].y}`;
        for (let i = 1; i < this.freehandPoints.length; i++) {
          d += ` L ${this.freehandPoints[i].x} ${this.freehandPoints[i].y}`;
        }
        this.currentDrawElement.setAttribute('d', d);
      }
    }
  }

  finishDrawElement() {
    if (this.currentDrawElement) {
      if (this.currentTool === 'freehand') {
        if (this.freehandPoints && this.freehandPoints.length >= 3) {
          // Suavização inteligente de traço (Ramer-Douglas-Peucker) para traço limpo estilo CorelDRAW
          const simplified = this.simplifyPolyline(this.freehandPoints, 1.2);
          if (simplified.length >= 2) {
            let d = `M ${simplified[0].x.toFixed(1)} ${simplified[0].y.toFixed(1)}`;
            for (let i = 1; i < simplified.length; i++) {
              d += ` L ${simplified[i].x.toFixed(1)} ${simplified[i].y.toFixed(1)}`;
            }
            this.currentDrawElement.setAttribute('d', d);
          }
        }
        const created = this.currentDrawElement;
        this.selectElement(created);
        this.saveState();
        this.currentDrawElement = null;
        this.freehandPoints = [];
        // MANTÉM a ferramenta ativa para permitir desenhar múltiplos traços sem voltar para seleção!
        return;
      }

      this.selectElement(this.currentDrawElement);
      this.saveState();
      this.currentDrawElement = null;
      this.setTool('pick');
    }
  }

  // ============================================================
  // CANETA BÉZIER INTERATIVA COM LINHA ELÁSTICA (RUBBERBAND PEN)
  // ============================================================
  handlePenMouseDown(pt, e) {
    const ns = 'http://www.w3.org/2000/svg';
    const stroke = this.palette ? this.palette.currentStroke : '#000000';
    const strokeWidth = document.getElementById('sel-stroke-width')?.value || '2';
    const strokeColor = (stroke && stroke !== 'none') ? stroke : '#000000';
    const sWidth = (strokeWidth && strokeWidth !== '0') ? strokeWidth : '2';

    // Se a caneta AINDA NÃO começou um traço:
    if (!this.penState.isDrawing) {
      this.clearSelection();
      this.penState.isDrawing = true;
      this.penState.startNodePoint = { x: pt.x, y: pt.y };
      this.penState.commands = [{ type: 'M', x: pt.x, y: pt.y }];
      this.penState.lastClickTime = Date.now();
      this.penState.lastClickPt = { x: pt.x, y: pt.y };

      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', `M ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', strokeColor);
      path.setAttribute('stroke-width', sWidth);
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      this.canvas.objectsLayer.appendChild(path);

      this.penState.pathElement = path;
      this.penState.isDraggingCurve = true;
      this.penState.dragStartPt = { x: pt.x, y: pt.y };
      this.renderPenOverlay(pt);
      return;
    }

    // Se JÁ ESTÁ desenhando:
    const now = Date.now();
    const lastClickTime = this.penState.lastClickTime || 0;
    const lastClickPt = this.penState.lastClickPt;
    const timeDiff = now - lastClickTime;
    const distToLastClick = lastClickPt ? Math.hypot(pt.x - lastClickPt.x, pt.y - lastClickPt.y) : 999;

    const cmds = this.penState.commands;
    const lastCmd = cmds[cmds.length - 1];
    const distToLastNode = (lastCmd && lastCmd.x !== undefined) ? Math.hypot(pt.x - lastCmd.x, pt.y - lastCmd.y) : 999;

    // 1. DUPLO CLIQUE NO MESMO LUGAR (DOIS CLIQUES RÁPIDOS NO MESMO PONTO):
    // Finaliza o traço imediatamente: solta a linha elástica e deixa o traço preso na prancheta!
    if (timeDiff < 450 && (distToLastClick < 15 || distToLastNode < 15)) {
      this.finishPenDrawing(false);
      return;
    }

    // 2. CLIQUE NO NÓ INICIAL (FECHA O DESENHO):
    if (cmds.length >= 2 && this.penState.startNodePoint) {
      const distToStart = Math.hypot(pt.x - this.penState.startNodePoint.x, pt.y - this.penState.startNodePoint.y);
      if (distToStart <= 15) {
        cmds.push({ type: 'Z', x: this.penState.startNodePoint.x, y: this.penState.startNodePoint.y });
        this.finishPenDrawing(true);
        return;
      }
    }

    // 3. CLIQUE NORMAL: Adiciona novo nó e a linha elástica continua seguindo o mouse
    this.penState.lastClickTime = now;
    this.penState.lastClickPt = { x: pt.x, y: pt.y };
    this.penState.isDraggingCurve = true;
    this.penState.dragStartPt = { x: pt.x, y: pt.y };
    this.penState.activeControlPoint = null;

    cmds.push({ type: 'L', x: pt.x, y: pt.y });
    this.penState.pathElement.setAttribute('d', this.commandsToPathD(cmds));
    this.renderPenOverlay(pt);
  }

  handlePenMouseMove(pt, e) {
    if (!this.penState.isDrawing) return;

    if (this.penState.isDraggingCurve && this.penState.dragStartPt) {
      // Usuário está clicando e arrastando para criar uma curva suave no nó atual
      const dx = pt.x - this.penState.dragStartPt.x;
      const dy = pt.y - this.penState.dragStartPt.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 3) {
        const cmds = this.penState.commands;
        const lastIdx = cmds.length - 1;
        const nodePt = this.penState.dragStartPt;

        // Se for o primeiro nó (M): cria uma alça de saída cp2 oposta ao arraste
        if (lastIdx === 0) {
          cmds[0].outCp = { x: nodePt.x - dx, y: nodePt.y - dy };
          this.penState.activeControlPoint = {
            cp1: { x: nodePt.x + dx, y: nodePt.y + dy },
            cp2: { x: nodePt.x - dx, y: nodePt.y - dy }
          };
        } else {
          // Nó subsequente: converte para Curva Bézier 'C'
          const prevCmd = cmds[lastIdx - 1];
          const prevPt = { x: prevCmd.x, y: prevCmd.y };
          const prevOutCp = prevCmd.outCp || {
            x: prevPt.x + (nodePt.x - prevPt.x) / 3,
            y: prevPt.y + (nodePt.y - prevPt.y) / 3
          };

          cmds[lastIdx] = {
            type: 'C',
            cp1x: prevOutCp.x,
            cp1y: prevOutCp.y,
            cp2x: nodePt.x - dx,
            cp2y: nodePt.y - dy,
            x: nodePt.x,
            y: nodePt.y,
            outCp: { x: nodePt.x + dx, y: nodePt.y + dy }
          };

          this.penState.activeControlPoint = {
            cp1: { x: nodePt.x - dx, y: nodePt.y - dy },
            cp2: { x: nodePt.x + dx, y: nodePt.y + dy }
          };

          this.penState.pathElement.setAttribute('d', this.commandsToPathD(cmds));
        }
      }
    }

    this.renderPenOverlay(pt);
  }

  handlePenMouseUp(pt, e) {
    if (!this.penState.isDrawing) return;

    this.penState.isDraggingCurve = false;
    this.penState.activeControlPoint = null;
    if (pt) {
      this.renderPenOverlay(pt);
    }
  }

  renderPenOverlay(currentMousePt) {
    this.canvas.previewLayer.innerHTML = '';
    if (!this.penState.isDrawing || !this.penState.commands || this.penState.commands.length === 0) return;

    const ns = 'http://www.w3.org/2000/svg';
    const cmds = this.penState.commands;
    const startPt = this.penState.startNodePoint;

    // 1. LINHA ELÁSTICA ("RUBBERBAND")
    const lastCmd = cmds[cmds.length - 1];
    let endPt = currentMousePt;
    let isSnappedToStart = false;

    // Snap no primeiro nó se estiver a menos de 15px
    if (cmds.length >= 2 && startPt && currentMousePt) {
      const distToStart = Math.hypot(currentMousePt.x - startPt.x, currentMousePt.y - startPt.y);
      if (distToStart <= 15) {
        endPt = startPt;
        isSnappedToStart = true;
      }
    }

    if (lastCmd && endPt && !this.penState.isDraggingCurve) {
      let rubberD = '';
      if (lastCmd.outCp) {
        // Pré-visualização com curva suave partindo da alça Bézier anterior
        const cp1x = lastCmd.outCp.x;
        const cp1y = lastCmd.outCp.y;
        const cp2x = endPt.x - (endPt.x - lastCmd.x) / 3;
        const cp2y = endPt.y - (endPt.y - lastCmd.y) / 3;
        rubberD = `M ${lastCmd.x.toFixed(2)} ${lastCmd.y.toFixed(2)} C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)} ${cp2x.toFixed(2)} ${cp2y.toFixed(2)} ${endPt.x.toFixed(2)} ${endPt.y.toFixed(2)}`;
      } else {
        rubberD = `M ${lastCmd.x.toFixed(2)} ${lastCmd.y.toFixed(2)} L ${endPt.x.toFixed(2)} ${endPt.y.toFixed(2)}`;
      }

      const rubberPath = document.createElementNS(ns, 'path');
      rubberPath.setAttribute('d', rubberD);
      rubberPath.setAttribute('class', 'corel-pen-rubberband');
      this.canvas.previewLayer.appendChild(rubberPath);
    }

    // 2. ALÇAS BÉZIER SENDO ARRASTADAS
    if (this.penState.isDraggingCurve && this.penState.activeControlPoint && this.penState.dragStartPt) {
      const origin = this.penState.dragStartPt;
      const { cp1, cp2 } = this.penState.activeControlPoint;

      // Linha alça 1
      const line1 = document.createElementNS(ns, 'line');
      line1.setAttribute('x1', origin.x); line1.setAttribute('y1', origin.y);
      line1.setAttribute('x2', cp1.x); line1.setAttribute('y2', cp1.y);
      line1.setAttribute('class', 'corel-pen-cp-line');
      this.canvas.previewLayer.appendChild(line1);

      const handle1 = document.createElementNS(ns, 'circle');
      handle1.setAttribute('cx', cp1.x); handle1.setAttribute('cy', cp1.y);
      handle1.setAttribute('r', '4');
      handle1.setAttribute('class', 'corel-pen-cp-handle');
      this.canvas.previewLayer.appendChild(handle1);

      // Linha alça 2
      const line2 = document.createElementNS(ns, 'line');
      line2.setAttribute('x1', origin.x); line2.setAttribute('y1', origin.y);
      line2.setAttribute('x2', cp2.x); line2.setAttribute('y2', cp2.y);
      line2.setAttribute('class', 'corel-pen-cp-line');
      this.canvas.previewLayer.appendChild(line2);

      const handle2 = document.createElementNS(ns, 'circle');
      handle2.setAttribute('cx', cp2.x); handle2.setAttribute('cy', cp2.y);
      handle2.setAttribute('r', '4');
      handle2.setAttribute('class', 'corel-pen-cp-handle');
      this.canvas.previewLayer.appendChild(handle2);
    }

    // 3. NÓS FIXADOS
    cmds.forEach((c, idx) => {
      if (c.type === 'Z' || c.x === undefined || c.y === undefined) return;
      const rect = document.createElementNS(ns, 'rect');
      const size = (idx === 0) ? 10 : 7;
      rect.setAttribute('x', c.x - size / 2);
      rect.setAttribute('y', c.y - size / 2);
      rect.setAttribute('width', size);
      rect.setAttribute('height', size);
      rect.setAttribute('class', (idx === 0) ? 'corel-pen-start-node' : 'corel-pen-node');
      this.canvas.previewLayer.appendChild(rect);
    });

    // 4. ANEL DE SNAP DE FECHAMENTO
    if (isSnappedToStart && startPt) {
      const ring = document.createElementNS(ns, 'circle');
      ring.setAttribute('cx', startPt.x);
      ring.setAttribute('cy', startPt.y);
      ring.setAttribute('r', '12');
      ring.setAttribute('class', 'corel-pen-snap-ring');
      this.canvas.previewLayer.appendChild(ring);
    }

    // 5. ATUALIZAR STATUS BAR
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      if (isSnappedToStart) {
        statusTxt.textContent = '🎯 Clique agora no nó inicial para FECHAR O DESENHO!';
      } else {
        statusTxt.textContent = `Caneta Bézier: ${cmds.length} nós criados. Clique para fixar | Arraste para curva suave | Enter para finalizar | Clique no 1º nó para fechar.`;
      }
    }
  }

  finishPenDrawing(closed = false) {
    if (!this.penState.isDrawing) return;

    this.canvas.previewLayer.innerHTML = '';
    this.canvas.transformLayer.innerHTML = '';
    const path = this.penState.pathElement;
    const cmds = this.penState.commands;

    if (path && cmds && cmds.length >= 2) {
      // Se o último nó foi adicionado pelo primeiro clique de um duplo clique rápido, descarta duplicata idêntica
      if (cmds.length >= 3) {
        const last = cmds[cmds.length - 1];
        const prev = cmds[cmds.length - 2];
        if (last && prev && Math.hypot((last.x || 0) - (prev.x || 0), (last.y || 0) - (prev.y || 0)) < 15) {
          cmds.pop();
        }
      }

      cmds.forEach(c => delete c.outCp);
      path.setAttribute('d', this.commandsToPathD(cmds));
      path.setAttribute('fill', 'none');

      // Limpa seleção e caixa delimitadora para que a linha fique 100% limpa e visível
      this.clearSelection();
      this.saveState();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) {
        statusTxt.textContent = 'Traço finalizado e fixado! Dê um clique para iniciar um novo traço, ou use F10 para editar os nós.';
      }
    } else if (path) {
      path.remove();
    }

    this.penState = {
      isDrawing: false,
      pathElement: null,
      commands: [],
      startNodePoint: null,
      isDraggingCurve: false,
      dragStartPt: null,
      activeControlPoint: null,
      isHoveringStartNode: false,
      lastClickTime: 0,
      lastClickPt: null
    };
  }

  // ============================================================
  // EDIÇÃO DE TEXTO ARTÍSTICO DIRETO NA TELA (INLINE TEXT WYSIWYG)
  // ============================================================
  startInlineTextEdit(textEl, pt = null) {
    if (this.inlineTextEditor) {
      this.commitInlineTextEdit();
    }

    const isNew = !textEl;
    const ns = 'http://www.w3.org/2000/svg';

    const font = document.getElementById('sel-text-font')?.value || 'Montserrat';
    const size = parseFloat(document.getElementById('text-size-input')?.value || '36');
    const isBold = document.getElementById('btn-text-bold')?.classList.contains('active');
    const isItalic = document.getElementById('btn-text-italic')?.classList.contains('active');
    const isUnderline = document.getElementById('btn-text-underline')?.classList.contains('active');
    const spacing = parseFloat(document.getElementById('text-letter-spacing-input')?.value || '0');

    const fill = this.palette ? this.palette.currentFill : '#00e5ff';
    const stroke = this.palette ? this.palette.currentStroke : 'none';
    const fillColor = (fill && fill !== 'none') ? fill : '#00e5ff';
    const strokeColor = (stroke && stroke !== 'none') ? stroke : 'none';

    let currentText = '';
    let posX = pt ? pt.x : 100;
    let posY = pt ? pt.y : 100;
    let textAnchor = 'start';
    let letterSpacing = spacing;

    if (isNew) {
      textEl = document.createElementNS(ns, 'text');
      textEl.setAttribute('x', posX);
      textEl.setAttribute('y', posY);
      textEl.setAttribute('font-family', font);
      textEl.setAttribute('font-size', size);
      textEl.setAttribute('font-weight', isBold ? '700' : '400');
      if (isItalic) textEl.setAttribute('font-style', 'italic');
      if (isUnderline) textEl.setAttribute('text-decoration', 'underline');
      textEl.setAttribute('fill', fillColor);
      textEl.setAttribute('stroke', strokeColor);
      textEl.setAttribute('text-anchor', 'start');
      if (letterSpacing) {
        textEl.style.letterSpacing = `${letterSpacing}px`;
        textEl.setAttribute('letter-spacing', letterSpacing);
      }
      textEl.textContent = '';
      textEl.dataset.isNew = 'true';
      this.canvas.objectsLayer.appendChild(textEl);
    } else {
      currentText = this.getSvgTextContent(textEl);
      posX = parseFloat(textEl.getAttribute('x') || 0);
      posY = parseFloat(textEl.getAttribute('y') || 0);
      textAnchor = textEl.getAttribute('text-anchor') || 'start';
      letterSpacing = parseFloat(textEl.style.letterSpacing || textEl.getAttribute('letter-spacing') || 0);
      this.syncTextPropertyBar(textEl);
    }

    this.editingTextElement = textEl;
    this.clearSelection();

    // Cria o textarea overlay dentro do artboard-page-wrapper (zoom nativo)
    const pageWrapper = this.canvas.pageWrapper;
    const textarea = document.createElement('textarea');
    textarea.className = 'canvas-inline-text-editor';
    textarea.value = currentText;
    textarea.placeholder = 'Digite aqui...';

    const curFont = textEl.getAttribute('font-family') || font;
    const curSize = parseFloat(textEl.getAttribute('font-size') || size);
    const curWeight = textEl.getAttribute('font-weight') || (isBold ? '700' : '400');
    const curStyle = textEl.getAttribute('font-style') || (isItalic ? 'italic' : 'normal');
    const curUnderline = textEl.getAttribute('text-decoration') === 'underline' ? 'underline' : 'none';
    const curFill = textEl.getAttribute('fill') || fillColor;

    const topPos = Math.max(0, posY - curSize * 0.9);
    textarea.style.left = `${posX}px`;
    textarea.style.top = `${topPos}px`;
    textarea.style.fontFamily = `"${curFont}", sans-serif`;
    textarea.style.fontSize = `${curSize}px`;
    textarea.style.fontWeight = curWeight;
    textarea.style.fontStyle = curStyle;
    textarea.style.textDecoration = curUnderline;
    textarea.style.color = curFill;
    textarea.style.caretColor = '#00e5ff';
    textarea.style.textAlign = textAnchor === 'middle' ? 'center' : (textAnchor === 'end' ? 'right' : 'left');
    if (textAnchor === 'middle') {
      textarea.style.transform = 'translateX(-50%)';
    } else if (textAnchor === 'end') {
      textarea.style.transform = 'translateX(-100%)';
    } else {
      textarea.style.transform = 'none';
    }
    if (letterSpacing) textarea.style.letterSpacing = `${letterSpacing}px`;

    // Oculta elemento SVG enquanto digita para evitar duplicidade visual
    textEl.style.visibility = 'hidden';

    pageWrapper.appendChild(textarea);
    this.inlineTextEditor = textarea;

    const autoResize = () => {
      textarea.style.height = 'auto';
      textarea.style.width = 'auto';
      const lines = textarea.value.split('\n');
      const maxLineLen = Math.max(1, ...lines.map(l => l.length));
      const estW = Math.max(160, maxLineLen * curSize * 0.75 + 40);
      const estH = Math.max(curSize * 1.5, lines.length * curSize * 1.35 + 20);
      textarea.style.width = `${estW}px`;
      textarea.style.height = `${estH}px`;
    };

    autoResize();

    // Eventos do mouse no textarea não propagam para a tela SVG para evitar cancelamentos
    textarea.addEventListener('mousedown', (e) => {
      e.stopPropagation();
    });
    textarea.addEventListener('mouseup', (e) => {
      e.stopPropagation();
    });
    textarea.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    textarea.addEventListener('input', () => {
      autoResize();
      this.setSvgTextContent(textEl, textarea.value, posX, curSize);
    });

    textarea.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        this.commitInlineTextEdit();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.shiftKey)) {
        e.preventDefault();
        this.commitInlineTextEdit();
      }
    });

    textarea.addEventListener('keyup', (e) => {
      e.stopPropagation();
    });
    textarea.addEventListener('keypress', (e) => {
      e.stopPropagation();
    });

    // Foco garantido com pequeno delay assíncrono para garantir que mousedown já encerrou
    setTimeout(() => {
      textarea.focus();
      if (!isNew && currentText) {
        textarea.select();
      }
    }, 40);

    this.updatePropertyBar();
  }

  commitInlineTextEdit() {
    if (!this.inlineTextEditor || !this.editingTextElement) return;

    const textarea = this.inlineTextEditor;
    const textEl = this.editingTextElement;
    const val = textarea.value.trim();

    textEl.style.visibility = 'visible';
    textarea.remove();
    this.inlineTextEditor = null;
    this.editingTextElement = null;

    if (!val) {
      textEl.remove();
      this.setTool('pick');
      this.updatePropertyBar();
      this.updateStatusBar();
      return;
    }

    const posX = parseFloat(textEl.getAttribute('x') || textEl.dataset.origX || 0);
    const curSize = parseFloat(textEl.getAttribute('font-size') || 36);

    if (textEl.dataset.textWarp && textEl.dataset.textWarp !== 'none') {
      textEl.dataset.rawText = textarea.value;
      this.applyTextWarp(textEl, textEl.dataset.textWarp, parseFloat(textEl.dataset.warpAmount || 50));
    } else {
      this.setSvgTextContent(textEl, textarea.value, posX, curSize);
    }
    delete textEl.dataset.isNew;

    this.selectElement(textEl);
    this.setTool('pick'); // CorelDRAW: finaliza edição e seleciona objeto para arrastar imediatamente
    this.saveState();
    this.updatePropertyBar();
    this.updateStatusBar();
  }

  getSvgTextContent(textEl) {
    if (!textEl) return '';
    const textPath = textEl.querySelector('textPath');
    if (textPath) return textPath.textContent || '';
    const tspans = textEl.querySelectorAll('tspan');
    if (tspans.length > 0) {
      return Array.from(tspans).map(t => t.textContent).join('\n');
    }
    return textEl.textContent || '';
  }

  setSvgTextContent(textEl, str, startX, fontSize) {
    if (!textEl) return;
    const lines = str.split('\n');
    textEl.innerHTML = '';
    if (lines.length <= 1) {
      textEl.textContent = str;
    } else {
      lines.forEach((line, idx) => {
        const tspan = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
        tspan.setAttribute('x', startX);
        if (idx > 0) {
          tspan.setAttribute('dy', `${(fontSize * 1.25).toFixed(1)}px`);
        } else {
          tspan.setAttribute('dy', '0');
        }
        tspan.textContent = line.length > 0 ? line : ' ';
        textEl.appendChild(tspan);
      });
    }
  }

  syncTextPropertyBar(textEl) {
    if (!textEl || textEl.tagName.toLowerCase() !== 'text') return;

    const fontSel = document.getElementById('sel-text-font');
    const sizeInp = document.getElementById('text-size-input');
    const btnBold = document.getElementById('btn-text-bold');
    const btnItalic = document.getElementById('btn-text-italic');
    const btnUnderline = document.getElementById('btn-text-underline');
    const btnAlignLeft = document.getElementById('btn-text-align-left');
    const btnAlignCenter = document.getElementById('btn-text-align-center');
    const btnAlignRight = document.getElementById('btn-text-align-right');
    const spacingInp = document.getElementById('text-letter-spacing-input');

    const curFont = textEl.getAttribute('font-family') || 'Montserrat';
    const curSize = parseFloat(textEl.getAttribute('font-size') || 36);
    const curWeight = textEl.getAttribute('font-weight') || '400';
    const curStyle = textEl.getAttribute('font-style') || 'normal';
    const curDecor = textEl.getAttribute('text-decoration') || 'none';
    const curAnchor = textEl.getAttribute('text-anchor') || 'start';
    const curSpacing = parseFloat(textEl.style.letterSpacing || textEl.getAttribute('letter-spacing') || 0);

    if (fontSel) {
      const opts = Array.from(fontSel.options);
      const match = opts.find(o => o.value.toLowerCase() === curFont.toLowerCase());
      if (match) fontSel.value = match.value;
    }
    if (sizeInp) sizeInp.value = Math.round(curSize);
    if (btnBold) btnBold.classList.toggle('active', curWeight === 'bold' || curWeight === '700');
    if (btnItalic) btnItalic.classList.toggle('active', curStyle === 'italic');
    if (btnUnderline) btnUnderline.classList.toggle('active', curDecor === 'underline');

    if (btnAlignLeft) btnAlignLeft.classList.toggle('active', curAnchor === 'start');
    if (btnAlignCenter) btnAlignCenter.classList.toggle('active', curAnchor === 'middle');
    if (btnAlignRight) btnAlignRight.classList.toggle('active', curAnchor === 'end');

    if (spacingInp) spacingInp.value = curSpacing || 0;

    const warpSel = document.getElementById('sel-text-warp');
    const warpGroup = document.getElementById('warp-amount-group');
    const warpSlider = document.getElementById('text-warp-slider');
    const warpAmountInp = document.getElementById('text-warp-amount');
    const btnDetach = document.getElementById('btn-detach-text-path');

    const currentWarp = textEl.dataset.textWarp || (textEl.dataset.customPathId ? 'custom' : 'none');
    const currentAmount = parseFloat(textEl.dataset.warpAmount || 50);

    if (warpSel) {
      if (currentWarp === 'custom') {
        warpSel.value = 'wave';
      } else {
        warpSel.value = currentWarp;
      }
    }
    if (warpGroup) warpGroup.style.display = (currentWarp !== 'none' && currentWarp !== 'custom') ? 'flex' : 'none';
    if (warpSlider) warpSlider.value = currentAmount;
    if (warpAmountInp) warpAmountInp.value = currentAmount;
    if (btnDetach) btnDetach.style.display = (currentWarp !== 'none') ? 'inline-flex' : 'none';
  }

  setTextFont(fontFamily) {
    if (this.inlineTextEditor) {
      this.inlineTextEditor.style.fontFamily = `"${fontFamily}", sans-serif`;
      if (this.editingTextElement) {
        this.editingTextElement.setAttribute('font-family', fontFamily);
      }
    }
    this.selectedElements.forEach(el => {
      if (el.tagName.toLowerCase() === 'text') {
        el.setAttribute('font-family', fontFamily);
        if (el.dataset.textWarp && el.dataset.textWarp !== 'none') {
          this.applyTextWarp(el, el.dataset.textWarp, el.dataset.warpAmount);
        }
      }
    });
    this.updateTransformOverlay();
    this.saveState();
  }

  setTextSize(sizePt) {
    const size = Math.max(6, Math.min(500, parseFloat(sizePt) || 36));
    if (this.inlineTextEditor) {
      this.inlineTextEditor.style.fontSize = `${size}px`;
      if (this.editingTextElement) {
        this.editingTextElement.setAttribute('font-size', size);
        const posX = parseFloat(this.editingTextElement.getAttribute('x') || 0);
        this.setSvgTextContent(this.editingTextElement, this.inlineTextEditor.value, posX, size);
      }
    }
    this.selectedElements.forEach(el => {
      if (el.tagName.toLowerCase() === 'text') {
        el.setAttribute('font-size', size);
        if (el.dataset.textWarp && el.dataset.textWarp !== 'none') {
          this.applyTextWarp(el, el.dataset.textWarp, el.dataset.warpAmount);
        } else {
          const str = this.getSvgTextContent(el);
          const posX = parseFloat(el.getAttribute('x') || 0);
          this.setSvgTextContent(el, str, posX, size);
        }
      }
    });
    this.updateTransformOverlay();
    this.saveState();
  }

  toggleTextStyle(styleType) {
    let newState = false;
    if (styleType === 'bold') {
      const btn = document.getElementById('btn-text-bold');
      newState = !btn?.classList.contains('active');
      btn?.classList.toggle('active', newState);
      const weight = newState ? '700' : '400';
      if (this.inlineTextEditor) this.inlineTextEditor.style.fontWeight = weight;
      if (this.editingTextElement) this.editingTextElement.setAttribute('font-weight', weight);
      this.selectedElements.forEach(el => {
        if (el.tagName.toLowerCase() === 'text') el.setAttribute('font-weight', weight);
      });
    } else if (styleType === 'italic') {
      const btn = document.getElementById('btn-text-italic');
      newState = !btn?.classList.contains('active');
      btn?.classList.toggle('active', newState);
      const style = newState ? 'italic' : 'normal';
      if (this.inlineTextEditor) this.inlineTextEditor.style.fontStyle = style;
      if (this.editingTextElement) this.editingTextElement.setAttribute('font-style', style);
      this.selectedElements.forEach(el => {
        if (el.tagName.toLowerCase() === 'text') el.setAttribute('font-style', style);
      });
    } else if (styleType === 'underline') {
      const btn = document.getElementById('btn-text-underline');
      newState = !btn?.classList.contains('active');
      btn?.classList.toggle('active', newState);
      const decor = newState ? 'underline' : 'none';
      if (this.inlineTextEditor) this.inlineTextEditor.style.textDecoration = decor;
      if (this.editingTextElement) this.editingTextElement.setAttribute('text-decoration', decor);
      this.selectedElements.forEach(el => {
        if (el.tagName.toLowerCase() === 'text') el.setAttribute('text-decoration', decor);
      });
    }
    this.updateTransformOverlay();
    this.saveState();
  }

  setTextAlignment(anchor) {
    document.getElementById('btn-text-align-left')?.classList.toggle('active', anchor === 'start');
    document.getElementById('btn-text-align-center')?.classList.toggle('active', anchor === 'middle');
    document.getElementById('btn-text-align-right')?.classList.toggle('active', anchor === 'end');

    const alignCss = anchor === 'middle' ? 'center' : (anchor === 'end' ? 'right' : 'left');
    if (this.inlineTextEditor) {
      this.inlineTextEditor.style.textAlign = alignCss;
      if (anchor === 'middle') {
        this.inlineTextEditor.style.transform = 'translateX(-50%)';
      } else if (anchor === 'end') {
        this.inlineTextEditor.style.transform = 'translateX(-100%)';
      } else {
        this.inlineTextEditor.style.transform = 'none';
      }
    }
    if (this.editingTextElement) this.editingTextElement.setAttribute('text-anchor', anchor);

    this.selectedElements.forEach(el => {
      if (el.tagName.toLowerCase() === 'text') {
        el.setAttribute('text-anchor', anchor);
        const tp = el.querySelector('textPath');
        if (tp) {
          tp.setAttribute('text-anchor', anchor);
          if (anchor === 'start') tp.setAttribute('startOffset', '10%');
          else if (anchor === 'middle') tp.setAttribute('startOffset', '50%');
          else if (anchor === 'end') tp.setAttribute('startOffset', '90%');
        }
      }
    });
    this.updateTransformOverlay();
    this.saveState();
  }

  setTextLetterSpacing(spacingVal) {
    const sp = parseFloat(spacingVal) || 0;
    if (this.inlineTextEditor) this.inlineTextEditor.style.letterSpacing = `${sp}px`;
    if (this.editingTextElement) {
      this.editingTextElement.style.letterSpacing = `${sp}px`;
      this.editingTextElement.setAttribute('letter-spacing', sp);
    }
    this.selectedElements.forEach(el => {
      if (el.tagName.toLowerCase() === 'text') {
        el.style.letterSpacing = sp !== 0 ? `${sp}px` : '';
        if (sp !== 0) el.setAttribute('letter-spacing', sp);
        else el.removeAttribute('letter-spacing');
        if (el.dataset.textWarp && el.dataset.textWarp !== 'none') {
          this.applyTextWarp(el, el.dataset.textWarp, el.dataset.warpAmount);
        }
      }
    });
    this.updateTransformOverlay();
    this.saveState();
  }

  // ============================================================
  // MODELAGEM DE TEXTO ARTÍSTICO (ARCO, ONDA, CÍRCULO & FIT TO PATH)
  // ============================================================
  applyTextWarp(textEl, warpType, amount = 50) {
    if (!textEl || textEl.tagName.toLowerCase() !== 'text') return;

    if (warpType === 'none') {
      this.removeTextWarp(textEl);
      return;
    }

    // 1. Armazena o texto puro original
    let rawText = textEl.dataset.rawText;
    if (!rawText) {
      rawText = this.getSvgTextContent(textEl);
      textEl.dataset.rawText = rawText;
    }
    if (!rawText || !rawText.trim()) return;

    // 2. Coordenadas de origem
    let posX = parseFloat(textEl.dataset.origX || textEl.getAttribute('x') || 0);
    let posY = parseFloat(textEl.dataset.origY || textEl.getAttribute('y') || 0);
    if (!textEl.dataset.origX) {
      textEl.dataset.origX = posX;
      textEl.dataset.origY = posY;
    }

    const fontSize = parseFloat(textEl.getAttribute('font-size') || 36);

    let textWidth = 100;
    try {
      if (textEl.getComputedTextLength && textEl.getComputedTextLength() > 10) {
        textWidth = textEl.getComputedTextLength();
      } else {
        textWidth = Math.max(60, rawText.length * fontSize * 0.58);
      }
    } catch (_) {
      textWidth = Math.max(60, rawText.length * fontSize * 0.58);
    }

    const amt = parseFloat(amount !== undefined ? amount : 50);
    const factor = amt / 50; // 1.0 no padrão 50%
    const pad = Math.max(90, textWidth * 0.4);
    const x0 = posX - pad;
    const x1 = posX + textWidth + pad;
    const span = x1 - x0;
    const midX = x0 + span * 0.5;

    let pathD = '';
    let startOffset = '50%';

    if (warpType === 'arc-up') {
      // Arco Superior (Convexo)
      const h = Math.max(10, textWidth * 0.3) * factor;
      const cp1x = x0 + span * 0.25;
      const cp1y = posY - h;
      const cp2x = x1 - span * 0.25;
      const cp2y = posY - h;
      pathD = `M ${x0.toFixed(2)} ${posY.toFixed(2)} C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${x1.toFixed(2)} ${posY.toFixed(2)}`;
      startOffset = '50%';
    } else if (warpType === 'arc-down') {
      // Arco Inferior (Côncavo)
      const h = Math.max(10, textWidth * 0.3) * factor;
      const cp1x = x0 + span * 0.25;
      const cp1y = posY + h;
      const cp2x = x1 - span * 0.25;
      const cp2y = posY + h;
      pathD = `M ${x0.toFixed(2)} ${posY.toFixed(2)} C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${x1.toFixed(2)} ${posY.toFixed(2)}`;
      startOffset = '50%';
    } else if (warpType === 'wave') {
      // Onda Suave (S-Curve)
      const h = Math.max(15, fontSize * 1.35) * factor;
      const cp1x = x0 + span * 0.18;
      const cp1y = posY - h;
      const cp2x = midX - span * 0.18;
      const cp2y = posY - h;
      const cp3x = midX + span * 0.18;
      const cp3y = posY + h;
      const cp4x = x1 - span * 0.18;
      const cp4y = posY + h;
      pathD = `M ${x0.toFixed(2)} ${posY.toFixed(2)} C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${midX.toFixed(2)} ${posY.toFixed(2)} C ${cp3x.toFixed(2)} ${cp3y.toFixed(2)}, ${cp4x.toFixed(2)} ${cp4y.toFixed(2)}, ${x1.toFixed(2)} ${posY.toFixed(2)}`;
      startOffset = '50%';
    } else if (warpType === 'wave-double') {
      // Onda Dupla
      const h = Math.max(12, fontSize * 1.15) * factor;
      const qSpan = span / 4;
      let d = `M ${x0.toFixed(2)} ${posY.toFixed(2)}`;
      d += ` C ${(x0 + qSpan * 0.35).toFixed(2)} ${(posY - h).toFixed(2)}, ${(x0 + qSpan * 0.65).toFixed(2)} ${(posY - h).toFixed(2)}, ${(x0 + qSpan).toFixed(2)} ${posY.toFixed(2)}`;
      d += ` C ${(x0 + qSpan * 1.35).toFixed(2)} ${(posY + h).toFixed(2)}, ${(x0 + qSpan * 1.65).toFixed(2)} ${(posY + h).toFixed(2)}, ${(x0 + qSpan * 2).toFixed(2)} ${posY.toFixed(2)}`;
      d += ` C ${(x0 + qSpan * 2.35).toFixed(2)} ${(posY - h).toFixed(2)}, ${(x0 + qSpan * 2.65).toFixed(2)} ${(posY - h).toFixed(2)}, ${(x0 + qSpan * 3).toFixed(2)} ${posY.toFixed(2)}`;
      d += ` C ${(x0 + qSpan * 3.35).toFixed(2)} ${(posY + h).toFixed(2)}, ${(x0 + qSpan * 3.65).toFixed(2)} ${(posY + h).toFixed(2)}, ${x1.toFixed(2)} ${posY.toFixed(2)}`;
      pathD = d;
      startOffset = '50%';
    } else if (warpType === 'circle') {
      // Circular 360° / Em Volta (Inicia às 6h para que o topo 12h seja 50% exato, sem comer letras)
      const absFactor = Math.max(0.15, Math.abs(factor));
      const naturalRadius = (textWidth / 2.5) / absFactor;
      const minRadius = (textWidth * 1.6) / (2 * Math.PI);
      const r = Math.max(minRadius, naturalRadius, fontSize * 1.6);
      const cx = posX + textWidth / 2;
      const cy = factor >= 0 ? (posY + r) : (posY - r);

      if (factor >= 0) {
        // Arco voltado para cima: Começa na base (6h) e sobe no sentido horário até o topo (12h = 50%)
        pathD = `M ${cx.toFixed(2)} ${(cy + r).toFixed(2)} ` +
                `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${cx.toFixed(2)} ${(cy - r).toFixed(2)} ` +
                `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${cx.toFixed(2)} ${(cy + r).toFixed(2)}`;
        startOffset = '50%';
      } else {
        // Arco voltado para baixo: Começa no topo (12h) e desce no sentido horário até a base (6h = 50%)
        pathD = `M ${cx.toFixed(2)} ${(cy - r).toFixed(2)} ` +
                `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${cx.toFixed(2)} ${(cy + r).toFixed(2)} ` +
                `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${cx.toFixed(2)} ${(cy - r).toFixed(2)}`;
        startOffset = '50%';
      }
    } else if (warpType === 'flag') {
      // Faixa / Bandeira
      const h = Math.max(15, fontSize * 1.25) * factor;
      const cp1x = x0 + span * 0.3;
      const cp1y = posY - h * 1.2;
      const cp2x = x0 + span * 0.7;
      const cp2y = posY + h * 0.4;
      pathD = `M ${x0.toFixed(2)} ${(posY + h * 0.4).toFixed(2)} C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${x1.toFixed(2)} ${(posY - h * 0.6).toFixed(2)}`;
      startOffset = '50%';
    }

    // 3. Localiza ou cria o elemento <path> guia dentro de <defs>
    let defs = this.canvas.svg.querySelector('defs');
    if (!defs) {
      defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      this.canvas.svg.insertBefore(defs, this.canvas.svg.firstChild);
    }

    let pathId = textEl.dataset.pathId;
    let pathEl = pathId ? document.getElementById(pathId) : null;
    if (!pathEl) {
      pathId = `warp-path-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      pathEl.setAttribute('id', pathId);
      pathEl.setAttribute('fill', 'none');
      pathEl.setAttribute('stroke', 'none');
      defs.appendChild(pathEl);
      textEl.dataset.pathId = pathId;
    }
    pathEl.setAttribute('d', pathD);

    // 4. Monta o <textPath> dentro do <text>
    let tp = textEl.querySelector('textPath');
    if (!tp) {
      tp = document.createElementNS('http://www.w3.org/2000/svg', 'textPath');
      textEl.innerHTML = '';
      textEl.appendChild(tp);
    }
    tp.setAttribute('href', `#${pathId}`);
    tp.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', `#${pathId}`);
    tp.setAttribute('startOffset', startOffset);
    tp.setAttribute('text-anchor', 'middle');
    tp.textContent = rawText;

    textEl.removeAttribute('x');
    textEl.removeAttribute('y');

    textEl.dataset.textWarp = warpType;
    textEl.dataset.warpAmount = amt;

    this.updateTransformOverlay();
  }

  removeTextWarp(textEl) {
    if (!textEl || textEl.tagName.toLowerCase() !== 'text') return;
    const rawText = textEl.dataset.rawText || this.getSvgTextContent(textEl);
    const origX = parseFloat(textEl.dataset.origX || 100);
    const origY = parseFloat(textEl.dataset.origY || 100);
    const fontSize = parseFloat(textEl.getAttribute('font-size') || 36);

    if (textEl.dataset.pathId) {
      const p = document.getElementById(textEl.dataset.pathId);
      if (p) p.remove();
      delete textEl.dataset.pathId;
    }
    delete textEl.dataset.textWarp;
    delete textEl.dataset.warpAmount;
    delete textEl.dataset.customPathId;
    delete textEl.dataset.origX;
    delete textEl.dataset.origY;

    textEl.setAttribute('x', origX);
    textEl.setAttribute('y', origY);
    this.setSvgTextContent(textEl, rawText, origX, fontSize);

    this.updateTransformOverlay();
  }

  applySelectedTextWarp(warpType) {
    const warpGroup = document.getElementById('warp-amount-group');
    const btnDetach = document.getElementById('btn-detach-text-path');
    if (warpGroup) warpGroup.style.display = (warpType !== 'none') ? 'flex' : 'none';
    if (btnDetach) btnDetach.style.display = (warpType !== 'none') ? 'inline-flex' : 'none';

    const amt = parseFloat(document.getElementById('text-warp-amount')?.value || 50);

    this.selectedElements.forEach(el => {
      if (el.tagName.toLowerCase() === 'text') {
        if (warpType === 'none') {
          this.removeTextWarp(el);
        } else {
          this.applyTextWarp(el, warpType, amt);
        }
      }
    });

    this.updateTransformOverlay();
    this.saveState();
  }

  updateSelectedTextWarpAmount(amount) {
    const warpType = document.getElementById('sel-text-warp')?.value || 'arc-up';
    if (warpType === 'none') return;

    this.selectedElements.forEach(el => {
      if (el.tagName.toLowerCase() === 'text') {
        this.applyTextWarp(el, warpType, parseFloat(amount));
      }
    });

    this.updateTransformOverlay();
  }

  fitSelectedTextToPath() {
    const textEl = this.selectedElements.find(el => el.tagName.toLowerCase() === 'text');
    let otherEl = this.selectedElements.find(el => el !== textEl);

    if (!textEl) {
      alert('Selecione primeiro um texto para ajustar ao caminho.');
      return;
    }

    if (!otherEl) {
      // Se apenas o texto foi selecionado, aplica Arco Superior padrão
      this.applyTextWarp(textEl, 'arc-up', 50);
      const warpSel = document.getElementById('sel-text-warp');
      if (warpSel) warpSel.value = 'arc-up';
      const warpGroup = document.getElementById('warp-amount-group');
      if (warpGroup) warpGroup.style.display = 'flex';
      const btnDetach = document.getElementById('btn-detach-text-path');
      if (btnDetach) btnDetach.style.display = 'inline-flex';
      this.updateTransformOverlay();
      this.saveState();
      return;
    }

    if (otherEl.tagName.toLowerCase() !== 'path') {
      otherEl = this.convertElementToCurves(otherEl);
    }

    if (!otherEl.id) {
      otherEl.id = `curve-path-${Date.now()}`;
    }

    const rawText = this.getSvgTextContent(textEl);
    textEl.dataset.rawText = rawText;
    textEl.dataset.customPathId = otherEl.id;
    textEl.dataset.textWarp = 'custom';

    let tp = textEl.querySelector('textPath');
    if (!tp) {
      tp = document.createElementNS('http://www.w3.org/2000/svg', 'textPath');
      textEl.innerHTML = '';
      textEl.appendChild(tp);
    }
    tp.setAttribute('href', `#${otherEl.id}`);
    tp.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', `#${otherEl.id}`);
    tp.setAttribute('startOffset', '50%');
    tp.setAttribute('text-anchor', 'middle');
    tp.textContent = rawText;

    textEl.removeAttribute('x');
    textEl.removeAttribute('y');

    this.selectElement(textEl);
    this.updateTransformOverlay();
    this.updatePropertyBar();
    this.saveState();
  }

  detachSelectedTextFromPath() {
    this.selectedElements.forEach(el => {
      if (el.tagName.toLowerCase() === 'text') {
        this.removeTextWarp(el);
      }
    });
    const warpSel = document.getElementById('sel-text-warp');
    if (warpSel) warpSel.value = 'none';
    const warpGroup = document.getElementById('warp-amount-group');
    if (warpGroup) warpGroup.style.display = 'none';
    const btnDetach = document.getElementById('btn-detach-text-path');
    if (btnDetach) btnDetach.style.display = 'none';

    this.updateTransformOverlay();
    this.saveState();
  }

  // ============================================================
  // OPERAÇÕES DO COREL (CENTRALIZAR 'P', DUPLICAR, AGRUPAR)
  // ============================================================
  centerPage() {
    if (this.selectedElements.length === 0) return;
    const b = this.getSelectionBBox();
    if (!b) return;

    const pageWPx = this.canvas.toPx(this.canvas.pageWidthMM, 'mm');
    const pageHPx = this.canvas.toPx(this.canvas.pageHeightMM, 'mm');

    const targetCenterX = pageWPx / 2;
    const targetCenterY = pageHPx / 2;
    const currentCenterX = b.x + b.width / 2;
    const currentCenterY = b.y + b.height / 2;

    const dx = targetCenterX - currentCenterX;
    const dy = targetCenterY - currentCenterY;

    this.translateSelected(dx, dy);
    this.updateTransformOverlay();
    this.updatePropertyBar();
    this.saveState();
  }

  translateSingle(el, dx, dy) {
    const curT = el.getAttribute('transform');
    if (curT && curT.trim() !== '') {
      if (/^\s*translate\(\s*[-\d.]+[,\s]+[-\d.]+\s*\)/.test(curT)) {
        const match = /^\s*translate\(\s*([-\d.]+)[,\s]+([-\d.]+)\s*\)/.exec(curT);
        const tx = parseFloat(match[1]) + dx;
        const ty = parseFloat(match[2]) + dy;
        el.setAttribute('transform', curT.replace(/^\s*translate\(\s*[-\d.]+[,\s]+[-\d.]+\s*\)/, `translate(${tx}, ${ty})`));
      } else {
        el.setAttribute('transform', `translate(${dx}, ${dy}) ${curT}`.trim());
      }
      return;
    }

    const tag = el.tagName.toLowerCase();
    if (tag === 'rect' || tag === 'image' || tag === 'text') {
      const newX = parseFloat(el.getAttribute('x') || 0) + dx;
      const newY = parseFloat(el.getAttribute('y') || 0) + dy;
      el.setAttribute('x', newX);
      el.setAttribute('y', newY);
      if (tag === 'text') {
        el.querySelectorAll('tspan').forEach(ts => {
          if (ts.hasAttribute('x')) ts.setAttribute('x', newX);
        });
        if (el.dataset.origX !== undefined) {
          el.dataset.origX = parseFloat(el.dataset.origX) + dx;
          el.dataset.origY = parseFloat(el.dataset.origY) + dy;
        }
        if (el.dataset.pathId) {
          const pathEl = document.getElementById(el.dataset.pathId);
          if (pathEl) {
            this.translateSingle(pathEl, dx, dy);
          }
        }
      }
    } else if (tag === 'circle' || tag === 'ellipse') {
      el.setAttribute('cx', parseFloat(el.getAttribute('cx') || 0) + dx);
      el.setAttribute('cy', parseFloat(el.getAttribute('cy') || 0) + dy);
    } else if (tag === 'path') {
      const d = el.getAttribute('d') || '';
      const cmds = this.parsePathD(d);
      if (cmds && cmds.length > 0) {
        cmds.forEach(cmd => {
          if (cmd.x !== undefined) cmd.x += dx;
          if (cmd.y !== undefined) cmd.y += dy;
          if (cmd.cp1x !== undefined) cmd.cp1x += dx;
          if (cmd.cp1y !== undefined) cmd.cp1y += dy;
          if (cmd.cp2x !== undefined) cmd.cp2x += dx;
          if (cmd.cp2y !== undefined) cmd.cp2y += dy;
        });
        el.setAttribute('d', this.commandsToPathD(cmds));
      }
    } else if (tag === 'polygon' || tag === 'polyline') {
      const pts = (el.getAttribute('points') || '').trim().split(/[\s,]+/);
      if (pts.length >= 2) {
        const newPts = [];
        for (let i = 0; i < pts.length; i += 2) {
          if (pts[i] !== undefined && pts[i + 1] !== undefined) {
            newPts.push(`${(parseFloat(pts[i]) + dx).toFixed(2)},${(parseFloat(pts[i + 1]) + dy).toFixed(2)}`);
          }
        }
        el.setAttribute('points', newPts.join(' '));
      }
    } else {
      el.setAttribute('transform', `translate(${dx}, ${dy})`);
    }

    if (this.nodeState?.targetElement === el && this.nodeState.commands) {
      this.nodeState.commands.forEach(cmd => {
        if (cmd.x !== undefined) cmd.x += dx;
        if (cmd.y !== undefined) cmd.y += dy;
        if (cmd.cp1x !== undefined) cmd.cp1x += dx;
        if (cmd.cp1y !== undefined) cmd.cp1y += dy;
        if (cmd.cp2x !== undefined) cmd.cp2x += dx;
        if (cmd.cp2y !== undefined) cmd.cp2y += dy;
      });
    }
  }

  translateSelected(dx, dy) {
    this.selectedElements.forEach(el => this.translateSingle(el, dx, dy));
  }

  // ============================================================
  // AGRUPAR (CTRL+G) E DESAGRUPAR (CTRL+U) ESTILO COREL X7
  // ============================================================
  groupSelected() {
    if (this.selectedElements.length < 2) {
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'Selecione 2 ou mais objetos para agrupar (Ctrl+G).';
      return;
    }

    const ns = 'http://www.w3.org/2000/svg';
    const group = document.createElementNS(ns, 'g');
    group.setAttribute('class', 'corel-group');
    group.dataset.layerName = `Grupo (${this.selectedElements.length} itens)`;

    const firstEl = this.selectedElements[0];
    const parent = firstEl.parentNode || this.canvas.objectsLayer;
    parent.insertBefore(group, firstEl);

    this.selectedElements.forEach(el => {
      group.appendChild(el);
    });

    this.selectedElements = [group];
    this.updateTransformOverlay();
    this.updatePropertyBar();
    this.saveState();
    this.updateObjectsTree();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `Objetos agrupados (${group.children.length} itens)! Use Ctrl+U para desagrupar.`;
  }

  ungroupSelected() {
    if (this.selectedElements.length === 0) return;

    let ungroupedCount = 0;
    const newSelected = [];
    const targets = [...this.selectedElements];

    targets.forEach(el => {
      if (el.tagName.toLowerCase() === 'g') {
        const parent = el.parentNode || this.canvas.objectsLayer;
        const children = Array.from(el.children);
        const groupTransform = el.getAttribute('transform');

        children.forEach(child => {
          if (groupTransform) {
            const childTransform = child.getAttribute('transform') || '';
            child.setAttribute('transform', `${groupTransform} ${childTransform}`.trim());
          }
          parent.insertBefore(child, el);
          newSelected.push(child);
        });

        el.remove();
        ungroupedCount++;
      } else {
        newSelected.push(el);
      }
    });

    if (ungroupedCount > 0) {
      this.selectedElements = newSelected;
      this.updateTransformOverlay();
      this.updatePropertyBar();
      this.saveState();
      this.updateObjectsTree();

      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = `${ungroupedCount} grupo(s) desagrupado(s) com sucesso!`;
    } else {
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'O objeto selecionado não é um grupo.';
    }
  }

  // ============================================================
  // ESPELHAR HORIZONTAL E VERTICAL (FLIP H / V - DECALQUE)
  // ============================================================
  flipSingleElement(el, cx, cy, direction) {
    const tag = el.tagName ? el.tagName.toLowerCase() : '';

    if (tag === 'g') {
      // Grupo: espelha recursivamente cada filho em torno do centro cx/cy da seleção
      Array.from(el.children).forEach(child => {
        this.flipSingleElement(child, cx, cy, direction);
      });
      return;
    }

    if (tag === 'path') {
      const d = el.getAttribute('d') || '';
      const cmds = this.parsePathD(d);
      if (cmds && cmds.length > 0) {
        cmds.forEach(c => {
          if (direction === 'horizontal') {
            if (c.x !== undefined) c.x = 2 * cx - c.x;
            if (c.cp1x !== undefined) c.cp1x = 2 * cx - c.cp1x;
            if (c.cp2x !== undefined) c.cp2x = 2 * cx - c.cp2x;
            if (c.cpx !== undefined) c.cpx = 2 * cx - c.cpx;
          } else {
            if (c.y !== undefined) c.y = 2 * cy - c.y;
            if (c.cp1y !== undefined) c.cp1y = 2 * cy - c.cp1y;
            if (c.cp2y !== undefined) c.cp2y = 2 * cy - c.cp2y;
            if (c.cpy !== undefined) c.cpy = 2 * cy - c.cpy;
          }
        });
        el.setAttribute('d', this.commandsToPathD(cmds));
        if (this.nodeState.targetElement === el) {
          this.nodeState.commands = cmds;
        }
      }
    } else if (tag === 'rect') {
      const w = parseFloat(el.getAttribute('width') || 0);
      const h = parseFloat(el.getAttribute('height') || 0);
      const x = parseFloat(el.getAttribute('x') || 0);
      const y = parseFloat(el.getAttribute('y') || 0);
      if (direction === 'horizontal') {
        el.setAttribute('x', (2 * cx - (x + w)).toFixed(2));
      } else {
        el.setAttribute('y', (2 * cy - (y + h)).toFixed(2));
      }
    } else if (tag === 'circle' || tag === 'ellipse') {
      const oldCx = parseFloat(el.getAttribute('cx') || 0);
      const oldCy = parseFloat(el.getAttribute('cy') || 0);
      if (direction === 'horizontal') {
        el.setAttribute('cx', (2 * cx - oldCx).toFixed(2));
      } else {
        el.setAttribute('cy', (2 * cy - oldCy).toFixed(2));
      }
    } else if (tag === 'polygon' || tag === 'polyline') {
      const ptsAttr = el.getAttribute('points') || '';
      const pts = ptsAttr.trim().split(/\s+/).map(p => {
        const parts = p.split(',');
        let px = parseFloat(parts[0]) || 0;
        let py = parseFloat(parts[1]) || 0;
        if (direction === 'horizontal') px = 2 * cx - px;
        else py = 2 * cy - py;
        return `${px.toFixed(1)},${py.toFixed(1)}`;
      });
      el.setAttribute('points', pts.join(' '));
    } else if (tag === 'image') {
      const w = parseFloat(el.getAttribute('width') || 0);
      const h = parseFloat(el.getAttribute('height') || 0);
      const x = parseFloat(el.getAttribute('x') || 0);
      const y = parseFloat(el.getAttribute('y') || 0);

      // Atualiza coordenadas no espaço SVG
      if (direction === 'horizontal') {
        el.setAttribute('x', (2 * cx - (x + w)).toFixed(2));
      } else {
        el.setAttribute('y', (2 * cy - (y + h)).toFixed(2));
      }
      el.removeAttribute('transform');

      // Espelha os pixels da imagem nativamente via canvas para coordenadas 1:1 limpas
      const href = el.getAttribute('href') || el.getAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href');
      if (href) {
        const imgObj = new Image();
        let flippedSync = false;
        const executeFlip = () => {
          const nw = imgObj.naturalWidth || imgObj.width || 100;
          const nh = imgObj.naturalHeight || imgObj.height || 100;
          const cvs = document.createElement('canvas');
          cvs.width = nw;
          cvs.height = nh;
          const ctx = cvs.getContext('2d');
          if (direction === 'horizontal') {
            ctx.translate(nw, 0);
            ctx.scale(-1, 1);
          } else {
            ctx.translate(0, nh);
            ctx.scale(1, -1);
          }
          ctx.drawImage(imgObj, 0, 0);
          const flippedData = cvs.toDataURL('image/png');
          el.setAttribute('href', flippedData);
          el.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', flippedData);
          if (!flippedSync) {
            this.saveState();
          }
        };
        imgObj.src = href;
        if (imgObj.complete && imgObj.naturalWidth > 0) {
          flippedSync = true;
          executeFlip();
        } else {
          imgObj.onload = executeFlip;
        }
      }
    } else {
      // Elementos arbitrários / Texto
      const sx = direction === 'horizontal' ? -1 : 1;
      const sy = direction === 'vertical' ? -1 : 1;
      const curT = el.getAttribute('transform') || '';
      const flipT = `translate(${cx.toFixed(2)}, ${cy.toFixed(2)}) scale(${sx}, ${sy}) translate(${(-cx).toFixed(2)}, ${(-cy).toFixed(2)})`;
      el.setAttribute('transform', curT ? `${flipT} ${curT}` : flipT);
    }
  }

  flipSelected(direction = 'horizontal') {
    if (this.selectedElements.length === 0) return;

    const bbox = this.getSelectionBBox();
    if (!bbox) return;

    const cx = bbox.x + bbox.width / 2;
    const cy = bbox.y + bbox.height / 2;

    this.selectedElements.forEach(el => {
      this.flipSingleElement(el, cx, cy, direction);
    });

    this.updateTransformOverlay();
    this.updatePropertyBar();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      statusTxt.textContent = `Objeto(s) espelhado(s) ${direction === 'horizontal' ? 'horizontalmente (inversão para decalque)' : 'verticalmente'} com sucesso!`;
    }
  }

  // ============================================================
  // ALINHAMENTO E DISTRIBUIÇÃO PROFISSIONAL (COREL X7: L, R, T, B, C, E, P)
  // ============================================================
  alignSelected(type) {
    if (this.selectedElements.length === 0) return;
    const isMulti = this.selectedElements.length > 1;
    const selBBox = this.getSelectionBBox();
    if (!selBBox) return;

    const pageWPx = this.canvas.toPx(this.canvas.pageWidthMM, 'mm');
    const pageHPx = this.canvas.toPx(this.canvas.pageHeightMM, 'mm');

    if (type === 'page') {
      this.centerPage();
      return;
    }

    this.selectedElements.forEach(el => {
      const b = this.getElementBBox(el);
      if (!b) return;
      let dx = 0, dy = 0;

      if (isMulti) {
        switch (type) {
          case 'left':
            dx = selBBox.x - b.x;
            break;
          case 'right':
            dx = (selBBox.x + selBBox.width) - (b.x + b.width);
            break;
          case 'center-h':
            dx = (selBBox.x + selBBox.width / 2) - (b.x + b.width / 2);
            break;
          case 'top':
            dy = selBBox.y - b.y;
            break;
          case 'bottom':
            dy = (selBBox.y + selBBox.height) - (b.y + b.height);
            break;
          case 'center-v':
            dy = (selBBox.y + selBBox.height / 2) - (b.y + b.height / 2);
            break;
        }
      } else {
        // Alinhamento direto com a página quando apenas 1 objeto está selecionado
        switch (type) {
          case 'left':
            dx = 0 - b.x;
            break;
          case 'right':
            dx = pageWPx - (b.x + b.width);
            break;
          case 'center-h':
            dx = (pageWPx - b.width) / 2 - b.x;
            break;
          case 'top':
            dy = 0 - b.y;
            break;
          case 'bottom':
            dy = pageHPx - (b.y + b.height);
            break;
          case 'center-v':
            dy = (pageHPx - b.height) / 2 - b.y;
            break;
        }
      }

      if (dx !== 0 || dy !== 0) {
        this.translateSingle(el, dx, dy);
      }
    });

    this.updateTransformOverlay();
    this.updatePropertyBar();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `Alinhamento aplicado (${type.toUpperCase()})`;
  }

  distributeSelected(axis) {
    if (this.selectedElements.length < 3) return;
    const items = this.selectedElements.map(el => ({
      el,
      bbox: this.getElementBBox(el)
    })).filter(item => item.bbox);

    if (items.length < 3) return;

    if (axis === 'h') {
      items.sort((a, b) => (a.bbox.x + a.bbox.width / 2) - (b.bbox.x + b.bbox.width / 2));
      const first = items[0];
      const last = items[items.length - 1];
      const startX = first.bbox.x;
      const endX = last.bbox.x + last.bbox.width;
      const totalWidth = items.reduce((sum, item) => sum + item.bbox.width, 0);
      const totalGap = (endX - startX) - totalWidth;
      const gap = totalGap / (items.length - 1);

      let currentX = startX + first.bbox.width + gap;
      for (let i = 1; i < items.length - 1; i++) {
        const item = items[i];
        const dx = currentX - item.bbox.x;
        this.translateSingle(item.el, dx, 0);
        currentX += item.bbox.width + gap;
      }
    } else {
      items.sort((a, b) => (a.bbox.y + a.bbox.height / 2) - (b.bbox.y + b.bbox.height / 2));
      const first = items[0];
      const last = items[items.length - 1];
      const startY = first.bbox.y;
      const endY = last.bbox.y + last.bbox.height;
      const totalHeight = items.reduce((sum, item) => sum + item.bbox.height, 0);
      const totalGap = (endY - startY) - totalHeight;
      const gap = totalGap / (items.length - 1);

      let currentY = startY + first.bbox.height + gap;
      for (let i = 1; i < items.length - 1; i++) {
        const item = items[i];
        const dy = currentY - item.bbox.y;
        this.translateSingle(item.el, 0, dy);
        currentY += item.bbox.height + gap;
      }
    }

    this.updateTransformOverlay();
    this.updatePropertyBar();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `Distribuição uniforme aplicada no eixo ${axis === 'h' ? 'Horizontal' : 'Vertical'}`;
  }

  // ============================================================
  // OPERAÇÕES BOOLEANAS DE VETOR (SOLDAR, APARAR, INTERSEÇÃO)
  // ============================================================
  weldSelected() {
    if (this.selectedElements.length < 2) return;

    // Converte todos os elementos que não são curvas em caminhos
    const paths = [];
    for (const el of this.selectedElements) {
      if (el.tagName.toLowerCase() !== 'path') {
        paths.push(this.convertElementToCurves(el));
      } else {
        paths.push(el);
      }
    }

    const base = paths[0];
    let mergedD = base.getAttribute('d') || '';

    for (let i = 1; i < paths.length; i++) {
      const other = paths[i];
      const otherD = other.getAttribute('d') || '';
      if (otherD) mergedD += ' ' + otherD;
      other.remove();
    }

    base.setAttribute('d', mergedD.trim());
    base.setAttribute('fill-rule', 'evenodd');

    this.selectElement(base);
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = 'Objetos soldados com sucesso em um único vetor composto!';
  }

  trimSelected() {
    if (this.selectedElements.length < 2) return;

    const target = this.selectedElements[0];
    const cutter = this.selectedElements[this.selectedElements.length - 1];

    const ns = 'http://www.w3.org/2000/svg';
    const maskId = `mask_trim_${Date.now()}`;
    const maskEl = document.createElementNS(ns, 'mask');
    maskEl.setAttribute('id', maskId);

    const bgWhite = document.createElementNS(ns, 'rect');
    bgWhite.setAttribute('x', '-50000');
    bgWhite.setAttribute('y', '-50000');
    bgWhite.setAttribute('width', '100000');
    bgWhite.setAttribute('height', '100000');
    bgWhite.setAttribute('fill', '#ffffff');
    maskEl.appendChild(bgWhite);

    const cutterClone = cutter.cloneNode(true);
    cutterClone.setAttribute('fill', '#000000');
    cutterClone.setAttribute('stroke', '#000000');
    cutterClone.removeAttribute('id');
    maskEl.appendChild(cutterClone);

    this.canvas.svg.querySelector('defs')?.appendChild(maskEl);
    target.setAttribute('mask', `url(#${maskId})`);

    this.updateTransformOverlay();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = 'Aparagem (Trim) realizada com sucesso!';
  }

  intersectSelected() {
    if (this.selectedElements.length < 2) return;

    const target = this.selectedElements[0];
    const cutter = this.selectedElements[1];

    const ns = 'http://www.w3.org/2000/svg';
    const clipId = `clip_intersect_${Date.now()}`;
    const clipPath = document.createElementNS(ns, 'clipPath');
    clipPath.setAttribute('id', clipId);

    const cutterClone = cutter.cloneNode(true);
    cutterClone.removeAttribute('id');
    clipPath.appendChild(cutterClone);

    this.canvas.svg.querySelector('defs')?.appendChild(clipPath);
    target.setAttribute('clip-path', `url(#${clipId})`);
    cutter.remove();

    this.selectElement(target);
    this.updateTransformOverlay();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = 'Interseção criada com sucesso!';
  }

  // ============================================================
  // CONTORNO AUTOMÁTICO DE DECALQUE (OFFSET PATH / SANGRIA)
  // ============================================================
  createTattooContour(thicknessMM = 3, contourColor = '#000000') {
    if (this.selectedElements.length === 0) return;
    const thicknessPx = this.canvas.toPx(thicknessMM, 'mm');
    const newContours = [];

    this.selectedElements.forEach(el => {
      const tag = el.tagName.toLowerCase();
      let contour = null;

      if (tag === 'path') {
        contour = el.cloneNode(true);
        contour.setAttribute('stroke', contourColor);
        contour.setAttribute('fill', contourColor);
        contour.setAttribute('stroke-width', (thicknessPx * 2).toString());
        contour.setAttribute('stroke-linejoin', 'round');
        contour.setAttribute('stroke-linecap', 'round');
        contour.setAttribute('opacity', '0.85');
        contour.setAttribute('class', 'tattoo-bleed-contour');
      } else if (tag === 'rect' || tag === 'circle' || tag === 'ellipse' || tag === 'polygon') {
        const curPath = this.convertElementToCurves(el);
        contour = curPath.cloneNode(true);
        contour.setAttribute('stroke', contourColor);
        contour.setAttribute('fill', contourColor);
        contour.setAttribute('stroke-width', (thicknessPx * 2).toString());
        contour.setAttribute('stroke-linejoin', 'round');
        contour.setAttribute('stroke-linecap', 'round');
        contour.setAttribute('opacity', '0.85');
        contour.setAttribute('class', 'tattoo-bleed-contour');
        el = curPath;
      } else if (tag === 'image') {
        const x = parseFloat(el.getAttribute('x') || 0);
        const y = parseFloat(el.getAttribute('y') || 0);
        const w = parseFloat(el.getAttribute('width') || (el.getBBox ? el.getBBox().width : 100));
        const h = parseFloat(el.getAttribute('height') || (el.getBBox ? el.getBBox().height : 100));
        const ns = 'http://www.w3.org/2000/svg';
        contour = document.createElementNS(ns, 'rect');
        contour.setAttribute('x', (x - thicknessPx).toString());
        contour.setAttribute('y', (y - thicknessPx).toString());
        contour.setAttribute('width', (w + thicknessPx * 2).toString());
        contour.setAttribute('height', (h + thicknessPx * 2).toString());
        contour.setAttribute('rx', (thicknessPx).toString());
        contour.setAttribute('ry', (thicknessPx).toString());
        contour.setAttribute('fill', 'none');
        contour.setAttribute('stroke', contourColor);
        contour.setAttribute('stroke-width', (thicknessPx * 1.5).toString());
        contour.setAttribute('class', 'tattoo-bleed-contour');
      }

      if (contour) {
        // Insere ATRÁS do elemento para criar a sangria de borda
        el.parentNode.insertBefore(contour, el);
        newContours.push(contour);
      }
    });

    if (newContours.length > 0) {
      this.selectedElements = newContours;
      this.updateTransformOverlay();
      this.updateObjectsTree();
      this.saveState();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = `Contorno de Sangria / Decalque (+${thicknessMM}mm) gerado com sucesso atrás do objeto!`;
    }
  }

  // ============================================================
  // GERENCIADOR DE OBJETOS / CAMADAS (DOCKER TABS COREL X7)
  // ============================================================
  initDockerTabs() {
    const tabPalette = document.getElementById('tab-btn-palette');
    const tabObjects = document.getElementById('tab-btn-objects');
    const panePalette = document.getElementById('docker-pane-palette');
    const paneObjects = document.getElementById('docker-pane-objects');
    const panelWrap = document.getElementById('corel-palette-panel');

    tabPalette?.addEventListener('click', () => {
      tabPalette.classList.add('active');
      tabObjects?.classList.remove('active');
      if (panePalette) panePalette.style.display = 'flex';
      if (paneObjects) paneObjects.style.display = 'none';
      panelWrap?.classList.remove('docker-expanded');
    });

    tabObjects?.addEventListener('click', () => {
      tabObjects.classList.add('active');
      tabPalette?.classList.remove('active');
      if (paneObjects) paneObjects.style.display = 'flex';
      if (panePalette) panePalette.style.display = 'none';
      panelWrap?.classList.add('docker-expanded');
      this.updateObjectsTree();
    });

    // Botões da Barra de Ferramentas do Gerenciador de Objetos
    document.getElementById('btn-layer-order-up')?.addEventListener('click', () => this.orderForwardSelected());
    document.getElementById('btn-layer-order-down')?.addEventListener('click', () => this.orderBackwardSelected());
    document.getElementById('btn-layer-raise')?.addEventListener('click', () => this.orderForwardSelected());
    document.getElementById('btn-layer-lower')?.addEventListener('click', () => this.orderBackwardSelected());
    document.getElementById('btn-layer-duplicate')?.addEventListener('click', () => this.duplicateSelected());
    document.getElementById('btn-layer-delete')?.addEventListener('click', () => this.deleteSelected());

    // Botões dos Menus Superiores e de Contexto
    document.getElementById('menu-order-front')?.addEventListener('click', () => this.orderToFrontSelected());
    document.getElementById('menu-order-back')?.addEventListener('click', () => this.orderToBackSelected());
    document.getElementById('menu-order-forward')?.addEventListener('click', () => this.orderForwardSelected());
    document.getElementById('menu-order-backward')?.addEventListener('click', () => this.orderBackwardSelected());
    document.getElementById('ctx-order-front')?.addEventListener('click', () => this.orderToFrontSelected());
    document.getElementById('ctx-order-back')?.addEventListener('click', () => this.orderToBackSelected());

    this.updateObjectsTree();
  }

  // Métodos de Reordenação Z-Index Profissionais (Corel X7 Style)
  orderForwardSelected() {
    if (this.selectedElements.length === 0 || !this.canvas?.objectsLayer) return;
    this.selectedElements.forEach(el => {
      const next = el.nextElementSibling;
      if (next) el.parentNode.insertBefore(next, el);
    });
    this.updateObjectsTree();
    this.updateTransformOverlay();
    this.saveState();
  }

  orderBackwardSelected() {
    if (this.selectedElements.length === 0 || !this.canvas?.objectsLayer) return;
    this.selectedElements.forEach(el => {
      const prev = el.previousElementSibling;
      if (prev) el.parentNode.insertBefore(el, prev);
    });
    this.updateObjectsTree();
    this.updateTransformOverlay();
    this.saveState();
  }

  orderToFrontSelected() {
    if (this.selectedElements.length === 0 || !this.canvas?.objectsLayer) return;
    this.selectedElements.forEach(el => {
      this.canvas.objectsLayer.appendChild(el);
    });
    this.updateObjectsTree();
    this.updateTransformOverlay();
    this.saveState();
  }

  orderToBackSelected() {
    if (this.selectedElements.length === 0 || !this.canvas?.objectsLayer) return;
    const firstChild = this.canvas.objectsLayer.firstChild;
    this.selectedElements.forEach(el => {
      this.canvas.objectsLayer.insertBefore(el, firstChild);
    });
    this.updateObjectsTree();
    this.updateTransformOverlay();
    this.saveState();
  }

  updateObjectsTree() {
    const treeList = document.getElementById('objects-tree-list');
    const badge = document.getElementById('objects-count-badge');
    if (!treeList || !this.canvas?.objectsLayer) return;

    const children = Array.from(this.canvas.objectsLayer.children);
    if (badge) badge.textContent = children.length;

    treeList.innerHTML = '';
    if (children.length === 0) {
      treeList.innerHTML = '<div style="padding:20px 10px; color:#777; font-size:12px; text-align:center;">Nenhum objeto na página</div>';
      return;
    }

    // Camadas no topo da lista são os elementos no topo visual do SVG (ordem inversa do DOM)
    for (let i = children.length - 1; i >= 0; i--) {
      const el = children[i];
      const isSelected = this.selectedElements.includes(el);
      const isHidden = el.style.display === 'none';
      const isLocked = el.getAttribute('data-locked') === 'true';

      const tag = el.tagName.toLowerCase();
      let icon = '<i class="fa-solid fa-shapes"></i>';
      let defaultLabel = 'Objeto';

      if (tag === 'image') {
        icon = '<i class="fa-solid fa-image" style="color:#58a6ff;"></i>';
        defaultLabel = el.classList.contains('vectorized-stencil-path') ? 'Decalque Traçado' : 'Imagem Bitmap';
      } else if (tag === 'text') {
        icon = '<i class="fa-solid fa-font" style="color:#f0883e;"></i>';
        const txt = (el.textContent || '').trim();
        defaultLabel = txt ? `Texto: "${txt.slice(0, 12)}${txt.length > 12 ? '...' : ''}"` : 'Texto';
      } else if (tag === 'rect') {
        icon = '<i class="fa-regular fa-square" style="color:#3fb950;"></i>';
        defaultLabel = 'Retângulo';
      } else if (tag === 'circle' || tag === 'ellipse') {
        icon = '<i class="fa-regular fa-circle" style="color:#d29922;"></i>';
        defaultLabel = 'Elipse';
      } else if (tag === 'path') {
        icon = '<i class="fa-solid fa-bezier-curve" style="color:#bc8cff;"></i>';
        defaultLabel = el.classList.contains('tattoo-bleed-contour') ? 'Contorno Sangria' : 'Curva Bézier';
      } else if (tag === 'polygon' || tag === 'polyline') {
        icon = '<i class="fa-solid fa-draw-polygon" style="color:#39d353;"></i>';
        defaultLabel = 'Polígono';
      } else if (tag === 'line') {
        icon = '<i class="fa-solid fa-minus" style="color:#8b949e;"></i>';
        defaultLabel = 'Linha';
      } else if (tag === 'g') {
        icon = '<i class="fa-solid fa-object-group" style="color:#e06c75;"></i>';
        defaultLabel = 'Grupo de Objetos';
      }

      const label = el.dataset.layerName || defaultLabel;

      const item = document.createElement('div');
      item.className = `tree-layer-item${isSelected ? ' selected' : ''}`;
      item.innerHTML = `
        <div class="tree-layer-order-btns">
          <button class="tree-mini-order-btn" data-action="order-up" title="Avançar Camada (Para Frente)">
            <i class="fa-solid fa-chevron-up"></i>
          </button>
          <button class="tree-mini-order-btn" data-action="order-down" title="Recuar Camada (Para Trás)">
            <i class="fa-solid fa-chevron-down"></i>
          </button>
        </div>
        <span class="tree-layer-icon">${icon}</span>
        <span class="tree-layer-title" title="Dois cliques para renomear">${label}</span>
        <div class="tree-layer-actions">
          <button class="tree-action-btn ${isLocked ? 'active-lock' : ''}" title="${isLocked ? 'Desbloquear' : 'Bloquear'}" data-action="lock">
            <i class="fa-solid ${isLocked ? 'fa-lock' : 'fa-lock-open'}"></i>
          </button>
          <button class="tree-action-btn ${isHidden ? 'active-hide' : ''}" title="${isHidden ? 'Mostrar' : 'Ocultar'}" data-action="vis">
            <i class="fa-solid ${isHidden ? 'fa-eye-slash' : 'fa-eye'}"></i>
          </button>
        </div>
      `;

      item.addEventListener('click', (e) => {
        if (e.target.closest('.tree-action-btn') || e.target.closest('.tree-mini-order-btn')) return;
        this.selectElement(el, e.shiftKey || e.ctrlKey);
      });

      // Renomear camada com duplo-clique
      const titleSpan = item.querySelector('.tree-layer-title');
      titleSpan?.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const currentName = el.dataset.layerName || defaultLabel;
        const newName = prompt('Renomear Camada / Objeto:', currentName);
        if (newName !== null && newName.trim() !== '') {
          el.dataset.layerName = newName.trim();
          this.updateObjectsTree();
          this.saveState();
        }
      });

      // Mini-botões de ordenação individual
      item.querySelector('[data-action="order-up"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = el.nextElementSibling;
        if (next) {
          el.parentNode.insertBefore(next, el);
          this.updateObjectsTree();
          this.updateTransformOverlay();
          this.saveState();
        }
      });

      item.querySelector('[data-action="order-down"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const prev = el.previousElementSibling;
        if (prev) {
          el.parentNode.insertBefore(el, prev);
          this.updateObjectsTree();
          this.updateTransformOverlay();
          this.saveState();
        }
      });

      // Bloquear
      item.querySelector('[data-action="lock"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const currentlyLocked = el.getAttribute('data-locked') === 'true';
        if (currentlyLocked) {
          el.removeAttribute('data-locked');
          el.style.pointerEvents = '';
        } else {
          el.setAttribute('data-locked', 'true');
          el.style.pointerEvents = 'none';
          if (this.selectedElements.includes(el)) {
            this.deselectElement(el);
          }
        }
        this.updateObjectsTree();
        this.saveState();
      });

      // Visibilidade (Olho)
      item.querySelector('[data-action="vis"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const currentlyHidden = el.style.display === 'none';
        el.style.display = currentlyHidden ? '' : 'none';
        if (this.selectedElements.includes(el) && !currentlyHidden) {
          this.deselectElement(el);
        }
        this.updateObjectsTree();
        this.saveState();
      });

      treeList.appendChild(item);
    }
  }

  // ============================================================
  // PILAR 1: CLIPBOARD PROFISSIONAL (CTRL+C, CTRL+X, CTRL+V)
  // ============================================================
  copySelected() {
    if (this.selectedElements.length === 0) return;
    this.internalClipboard = this.selectedElements.map(el => el.cloneNode(true));
    
    // Tenta exportar cópia SVG para o Clipboard do Sistema Operacional
    try {
      const serializer = new XMLSerializer();
      const svgStrings = this.selectedElements.map(el => serializer.serializeToString(el)).join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(svgStrings);
      }
    } catch (e) {}

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `${this.selectedElements.length} objeto(s) copiado(s) para a Área de Transferência.`;
  }

  cutSelected() {
    if (this.selectedElements.length === 0) return;
    this.copySelected();
    this.deleteSelected();
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `Objeto(s) recortado(s).`;
  }

  pasteClipboard(pasteCoords = null) {
    if (!this.internalClipboard || this.internalClipboard.length === 0) return;

    this.clearSelection();
    const newPastedElements = [];

    // Calcula offset de posicionamento
    let offsetX = 20;
    let offsetY = 20;

    if (pasteCoords && typeof pasteCoords.x === 'number') {
      // Posiciona na coordenada do cursor
      const tempGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      this.internalClipboard.forEach(el => tempGroup.appendChild(el.cloneNode(true)));
      this.canvas.objectsLayer.appendChild(tempGroup);
      try {
        const b = tempGroup.getBBox();
        offsetX = pasteCoords.x - (b.x + b.width / 2);
        offsetY = pasteCoords.y - (b.y + b.height / 2);
      } catch (e) {}
      tempGroup.remove();
    }

    this.internalClipboard.forEach(originalEl => {
      const clone = originalEl.cloneNode(true);
      // Remove flags de seleção se houver
      clone.removeAttribute('data-locked');
      clone.style.pointerEvents = '';
      
      this.translateSingle(clone, offsetX, offsetY);
      this.canvas.objectsLayer.appendChild(clone);
      newPastedElements.push(clone);
    });

    // Atualiza seleção para os novos elementos colados
    this.selectedElements = newPastedElements;
    this.updateTransformOverlay();
    this.updatePropertyBar();
    this.updateStatusBar();
    this.updateObjectsTree();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `${newPastedElements.length} objeto(s) colado(s) com sucesso.`;
  }

  bindClipboardEvents() {
    // Escuta evento global de Paste (Ctrl+V) no Window para capturar imagens da web, screenshots, etc.
    window.addEventListener('paste', async (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

      const items = e.clipboardData?.items;
      if (items && items.length > 0) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.startsWith('image/')) {
            e.preventDefault();
            const file = item.getAsFile();
            if (file) {
              const pasteCoords = this.lastMouseSvgPos || { x: 100, y: 100 };
              if (window.app && window.app.exporter) {
                window.app.exporter.importFile(file, pasteCoords);
              }
              return;
            }
          }
        }
      }

      // Se houver texto SVG copiado
      const text = e.clipboardData?.getData('text/plain');
      if (text && (text.trim().startsWith('<svg') || text.trim().startsWith('<g') || text.trim().startsWith('<path'))) {
        e.preventDefault();
        if (window.app && window.app.exporter) {
          window.app.exporter.importSvgString(text, this.lastMouseSvgPos);
          return;
        }
      }

      // Fallback: cola o clipboard vetorial interno
      if (this.internalClipboard && this.internalClipboard.length > 0) {
        e.preventDefault();
        this.pasteClipboard(this.lastMouseSvgPos);
      }
    });

    // Menus de Editar (Copiar, Recortar, Colar)
    document.getElementById('menu-copy')?.addEventListener('click', () => this.copySelected());
    document.getElementById('menu-cut')?.addEventListener('click', () => this.cutSelected());
    document.getElementById('menu-paste')?.addEventListener('click', () => this.pasteClipboard(this.lastMouseSvgPos));
    document.getElementById('ctx-duplicate')?.addEventListener('click', () => this.duplicateSelected());
  }

  // ============================================================
  // PILAR 5: SMART SNAPPING (LINHAS MAGNÉTICAS INTELIGENTES)
  // ============================================================
  bindSmartSnapping() {
    const btnSnap = document.getElementById('btn-quick-snap');
    if (btnSnap) {
      btnSnap.addEventListener('click', () => {
        this.smartSnapActive = !this.smartSnapActive;
        btnSnap.classList.toggle('active', this.smartSnapActive);
      });
    }
  }

  calculateSmartSnap(b, dx, dy) {
    const snapThreshold = Math.max(7, 7 / (this.canvas.zoom || 1));
    let snapDx = dx;
    let snapDy = dy;
    const guides = [];

    const pageWPx = this.canvas.toPx(this.canvas.pageWidthMM, 'mm');
    const pageHPx = this.canvas.toPx(this.canvas.pageHeightMM, 'mm');

    // 1. Alvos de Snap da Prancheta (Bordas e Centro da Folha)
    const targetsX = [
      { x: 0, label: 'Margem Esquerda', isCenter: false },
      { x: pageWPx / 2, label: 'Centro Página', isCenter: true },
      { x: pageWPx, label: 'Margem Direita', isCenter: false }
    ];

    const targetsY = [
      { y: 0, label: 'Margem Superior', isCenter: false },
      { y: pageHPx / 2, label: 'Centro Página', isCenter: true },
      { y: pageHPx, label: 'Margem Inferior', isCenter: false }
    ];

    // 2. Alvos de Snap dos outros Objetos da cena
    if (this.canvas.objectsLayer) {
      Array.from(this.canvas.objectsLayer.children).forEach(otherEl => {
        if (this.selectedElements.includes(otherEl) || otherEl.style.display === 'none') return;
        try {
          const ob = otherEl.getBBox();
          if (ob.width > 0 && ob.height > 0) {
            targetsX.push({ x: ob.x, label: 'Alinhamento', isCenter: false });
            targetsX.push({ x: ob.x + ob.width / 2, label: 'Centro', isCenter: true });
            targetsX.push({ x: ob.x + ob.width, label: 'Alinhamento', isCenter: false });

            targetsY.push({ y: ob.y, label: 'Alinhamento', isCenter: false });
            targetsY.push({ y: ob.y + ob.height / 2, label: 'Centro', isCenter: true });
            targetsY.push({ y: ob.y + ob.height, label: 'Alinhamento', isCenter: false });
          }
        } catch (e) {}
      });
    }

    // 3. Pontos de teste do objeto sendo movido
    const candLeft = b.x + dx;
    const candCenterX = b.x + dx + b.width / 2;
    const candRight = b.x + dx + b.width;

    const candTop = b.y + dy;
    const candCenterY = b.y + dy + b.height / 2;
    const candBottom = b.y + dy + b.height;

    // Teste no eixo X
    let closestDistX = snapThreshold;
    for (const t of targetsX) {
      // Teste com Left
      let d = Math.abs(candLeft - t.x);
      if (d < closestDistX) {
        closestDistX = d;
        snapDx = t.x - b.x;
        guides.push({ type: 'v', x: t.x, isCenter: t.isCenter });
        break;
      }
      // Teste com Centro
      d = Math.abs(candCenterX - t.x);
      if (d < closestDistX) {
        closestDistX = d;
        snapDx = t.x - (b.x + b.width / 2);
        guides.push({ type: 'v', x: t.x, isCenter: t.isCenter });
        break;
      }
      // Teste com Right
      d = Math.abs(candRight - t.x);
      if (d < closestDistX) {
        closestDistX = d;
        snapDx = t.x - (b.x + b.width);
        guides.push({ type: 'v', x: t.x, isCenter: t.isCenter });
        break;
      }
    }

    // Teste no eixo Y
    let closestDistY = snapThreshold;
    for (const t of targetsY) {
      // Teste com Top
      let d = Math.abs(candTop - t.y);
      if (d < closestDistY) {
        closestDistY = d;
        snapDy = t.y - b.y;
        guides.push({ type: 'h', y: t.y, isCenter: t.isCenter });
        break;
      }
      // Teste com Centro
      d = Math.abs(candCenterY - t.y);
      if (d < closestDistY) {
        closestDistY = d;
        snapDy = t.y - (b.y + b.height / 2);
        guides.push({ type: 'h', y: t.y, isCenter: t.isCenter });
        break;
      }
      // Teste com Bottom
      d = Math.abs(candBottom - t.y);
      if (d < closestDistY) {
        closestDistY = d;
        snapDy = t.y - (b.y + b.height);
        guides.push({ type: 'h', y: t.y, isCenter: t.isCenter });
        break;
      }
    }

    return { dx: snapDx, dy: snapDy, guides };
  }

  renderSmartSnapGuides(guides) {
    const layer = document.getElementById('snap-indicators-layer');
    if (!layer) return;
    layer.innerHTML = '';

    if (!guides || guides.length === 0) return;

    const pageWPx = this.canvas.toPx(this.canvas.pageWidthMM, 'mm');
    const pageHPx = this.canvas.toPx(this.canvas.pageHeightMM, 'mm');
    const ext = 1000;

    guides.forEach(g => {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      if (g.type === 'v') {
        line.setAttribute('x1', g.x);
        line.setAttribute('y1', -ext);
        line.setAttribute('x2', g.x);
        line.setAttribute('y2', pageHPx + ext);
        line.setAttribute('class', g.isCenter ? 'smart-snap-line-center' : 'smart-snap-line');
      } else {
        line.setAttribute('x1', -ext);
        line.setAttribute('y1', g.y);
        line.setAttribute('x2', pageWPx + ext);
        line.setAttribute('y2', g.y);
        line.setAttribute('class', g.isCenter ? 'smart-snap-line-center' : 'smart-snap-line');
      }
      layer.appendChild(line);
    });
  }

  clearSmartSnapGuides() {
    const layer = document.getElementById('snap-indicators-layer');
    if (layer) layer.innerHTML = '';
  }

  duplicateSelected() {
    if (this.selectedElements.length === 0) return;
    const newElements = [];
    const offset = 15;

    this.selectedElements.forEach(el => {
      const clone = el.cloneNode(true);
      this.translateSingle(clone, offset, offset);
      this.canvas.objectsLayer.appendChild(clone);
      newElements.push(clone);
    });

    this.selectedElements = newElements;
    this.updateTransformOverlay();
    this.saveState();
    this.updateObjectsTree();
  }

  deleteSelected() {
    if (this.selectedElements.length === 0) return;
    this.selectedElements.forEach(el => el.remove());
    this.clearSelection();
    this.saveState();
    this.updateObjectsTree();
  }

  // ============================================================
  // HISTÓRICO (UNDO / REDO)
  // ============================================================
  saveState() {
    if (this.historyIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.historyIndex + 1);
    }
    this.history.push(this.canvas.objectsLayer.innerHTML);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    } else {
      this.historyIndex++;
    }
    this.updateObjectsTree();
  }

  undo() {
    if (this.historyIndex > 0) {
      this.historyIndex--;
      this.canvas.objectsLayer.innerHTML = this.history[this.historyIndex];
      this.clearSelection();
      this.updateObjectsTree();
    }
  }

  redo() {
    if (this.historyIndex < this.history.length - 1) {
      this.historyIndex++;
      this.canvas.objectsLayer.innerHTML = this.history[this.historyIndex];
      this.clearSelection();
      this.updateObjectsTree();
    }
  }

  updatePropertyBar() {
    const isSelected = this.selectedElements.length > 0;
    const isImage = isSelected && this.selectedElements[0].tagName.toLowerCase() === 'image';
    const isText = (isSelected && this.selectedElements[0].tagName.toLowerCase() === 'text') || (this.currentTool === 'text') || (this.editingTextElement !== null);

    const isMeasure = this.currentTool === 'measure';

    // No padrão CorelDRAW: quando um objeto está selecionado ou o modo Texto está ativo,
    // os controles de página (preset e dimensões) ficam ocultos para dar espaço total às propriedades do objeto/fonte
    const propPagePreset = document.getElementById('prop-page-preset');
    const propPageSize = document.getElementById('prop-page-size');
    if (propPagePreset) propPagePreset.style.display = (isText || isSelected || isMeasure) ? 'none' : 'flex';
    if (propPageSize) propPageSize.style.display = (isText || isSelected || isMeasure) ? 'none' : 'flex';

    const propMeasure = document.getElementById('prop-measure-controls');
    if (propMeasure) {
      propMeasure.style.display = isMeasure ? 'flex' : 'none';
      if (isMeasure) {
        this.updateMeasurePropertyBar();
      }
    }

    const propObjectPos = document.getElementById('prop-object-pos');
    if (propObjectPos) propObjectPos.style.display = isSelected ? 'flex' : 'none';

    const propTransform = document.getElementById('prop-transform');
    if (propTransform) propTransform.style.display = isSelected ? 'flex' : 'none';

    const btnGroup = document.getElementById('btn-group');
    const btnUngroup = document.getElementById('btn-ungroup');
    if (btnGroup) btnGroup.style.display = (this.selectedElements.length > 1) ? 'inline-flex' : 'none';
    const hasGroup = this.selectedElements.some(el => el.tagName.toLowerCase() === 'g');
    if (btnUngroup) btnUngroup.style.display = hasGroup ? 'inline-flex' : 'none';

    const propShape = document.getElementById('prop-shape-controls');
    if (propShape) propShape.style.display = this.currentTool === 'shape' ? 'flex' : 'none';

    const propText = document.getElementById('prop-text-controls');
    if (propText) {
      propText.style.display = isText ? 'flex' : 'none';
      if (isText) {
        const textTarget = this.editingTextElement || (isSelected && this.selectedElements[0].tagName.toLowerCase() === 'text' ? this.selectedElements[0] : null);
        if (textTarget) {
          this.syncTextPropertyBar(textTarget);
        }
      }
    }

    const propEraser = document.getElementById('prop-eraser-controls');
    if (propEraser) propEraser.style.display = this.currentTool === 'eraser' ? 'flex' : 'none';

    const btnRemoveBg = document.getElementById('btn-remove-bg');
    if (btnRemoveBg) btnRemoveBg.style.display = isImage ? 'inline-flex' : 'none';

    const btnTraceStencil = document.getElementById('btn-trace-stencil');
    if (btnTraceStencil) btnTraceStencil.style.display = isImage ? 'inline-flex' : 'none';

    const btnConfirmCrop = document.getElementById('btn-confirm-crop');
    const btnCancelCrop = document.getElementById('btn-cancel-crop');
    if (btnConfirmCrop && btnCancelCrop) {
      btnConfirmCrop.style.display = this.isCropping ? 'inline-flex' : 'none';
      btnCancelCrop.style.display = this.isCropping ? 'inline-flex' : 'none';
    }

    const propAlign = document.getElementById('prop-align-controls');
    if (propAlign) propAlign.style.display = isSelected ? 'flex' : 'none';

    const groupDistribute = document.getElementById('group-distribute-btns');
    if (groupDistribute) groupDistribute.style.display = this.selectedElements.length >= 3 ? 'inline-flex' : 'none';

    const propShaping = document.getElementById('prop-shaping-controls');
    if (propShaping) propShaping.style.display = this.selectedElements.length >= 2 ? 'flex' : 'none';

    const btnTattooContour = document.getElementById('btn-make-tattoo-contour');
    if (btnTattooContour) btnTattooContour.style.display = isSelected ? 'inline-flex' : 'none';

    const opSlider = document.getElementById('obj-opacity-slider');
    const opLabel = document.getElementById('obj-opacity-label');
    if (opSlider && opLabel && isSelected) {
      const curOp = parseFloat(this.selectedElements[0].getAttribute('opacity') || '1');
      const pct = Math.round(curOp * 100);
      opSlider.value = pct;
      opLabel.textContent = `${pct}%`;
    }

    if (isSelected) {
      const b = this.getSelectionBBox();
      if (b) {
        const xInp = document.getElementById('obj-x-input');
        const yInp = document.getElementById('obj-y-input');
        const wInp = document.getElementById('obj-w-input');
        const hInp = document.getElementById('obj-h-input');

        if (xInp) xInp.value = Math.round(this.canvas.fromPx(b.x));
        if (yInp) yInp.value = Math.round(this.canvas.fromPx(b.y));
        if (wInp) wInp.value = Math.round(this.canvas.fromPx(b.width));
        if (hInp) hInp.value = Math.round(this.canvas.fromPx(b.height));
      }
    }
  }

  updateStatusBar() {
    const statusTxt = document.getElementById('status-selection-text');
    if (!statusTxt) return;
    if (this.currentTool === 'eyedropper') {
      statusTxt.textContent = 'Conta-gotas Ativo — Clique em qualquer parte para capturar a cor exata';
    } else if (this.currentTool === 'eraser') {
      statusTxt.textContent = 'Borracha Ativa (X) — Clique e arraste sobre uma imagem para apagar áreas';
    } else if (this.currentTool === 'magic-brush') {
      statusTxt.textContent = 'Pincel Mágico Ativo (W) — Apagador inteligente de fundo para imagens';
    } else if (this.currentTool === 'shape') {
      statusTxt.textContent = this.nodeState.targetElement
        ? 'Ferramenta Forma (F10) — Arraste os nós quadrados para remodelar o vetor. Duplo clique para adicionar/excluir nó.'
        : 'Ferramenta Forma (F10) — Clique em um objeto na prancheta para exibir e editar seus nós (ou Ctrl+Q para converter em curvas).';
    } else if (this.isCropping) {
      statusTxt.textContent = 'Modo de Corte Ativo — Ajuste as alças e clique em Cortar ou pressione Enter';
    } else if (this.currentTool === 'measure') {
      statusTxt.textContent = 'Ferramenta Régua (M) — Clique e arraste de uma ponta à outra da arte para medir o tamanho real em cm. Segure Shift para travar reto.';
    } else if (this.selectedElements.length === 0) {
      statusTxt.textContent = 'Nenhum objeto selecionado';
    } else if (this.selectedElements.length === 1) {
      const tag = this.selectedElements[0].tagName.toLowerCase();
      statusTxt.textContent = `1 objeto selecionado (${tag.toUpperCase()})`;
    } else {
      statusTxt.textContent = `${this.selectedElements.length} objetos selecionados`;
    }
  }

  bindToolbox() {
    document.querySelectorAll('.tool-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.setTool(btn.dataset.tool);
      });
    });
  }

  bindPropertyBar() {
    document.getElementById('btn-quick-center')?.addEventListener('click', () => this.centerPage());

    // Alinhamento & Distribuição
    document.getElementById('btn-align-left')?.addEventListener('click', () => this.alignSelected('left'));
    document.getElementById('btn-align-center-h')?.addEventListener('click', () => this.alignSelected('center-h'));
    document.getElementById('btn-align-right')?.addEventListener('click', () => this.alignSelected('right'));
    document.getElementById('btn-align-top')?.addEventListener('click', () => this.alignSelected('top'));
    document.getElementById('btn-align-center-v')?.addEventListener('click', () => this.alignSelected('center-v'));
    document.getElementById('btn-align-bottom')?.addEventListener('click', () => this.alignSelected('bottom'));
    document.getElementById('btn-align-page')?.addEventListener('click', () => this.alignSelected('page'));
    document.getElementById('btn-distribute-h')?.addEventListener('click', () => this.distributeSelected('h'));
    document.getElementById('btn-distribute-v')?.addEventListener('click', () => this.distributeSelected('v'));

    // Agrupar & Desagrupar (Barra e Menu)
    document.getElementById('btn-group')?.addEventListener('click', () => this.groupSelected());
    document.getElementById('btn-ungroup')?.addEventListener('click', () => this.ungroupSelected());
    document.getElementById('menu-group')?.addEventListener('click', () => this.groupSelected());
    document.getElementById('menu-ungroup')?.addEventListener('click', () => this.ungroupSelected());

    // Espelhar Horizontal e Vertical (Flip H / V para Decalque)
    document.getElementById('btn-mirror-h')?.addEventListener('click', () => this.flipSelected('horizontal'));
    document.getElementById('btn-mirror-v')?.addEventListener('click', () => this.flipSelected('vertical'));
    document.getElementById('menu-fx-mirror-h')?.addEventListener('click', () => this.flipSelected('horizontal'));
    document.getElementById('menu-fx-mirror-v')?.addEventListener('click', () => this.flipSelected('vertical'));

    // Operações Booleanas
    document.getElementById('btn-weld-selected')?.addEventListener('click', () => this.weldSelected());
    document.getElementById('btn-trim-selected')?.addEventListener('click', () => this.trimSelected());
    document.getElementById('btn-intersect-selected')?.addEventListener('click', () => this.intersectSelected());

    // Contorno Decalque / Sangria
    document.getElementById('btn-make-tattoo-contour')?.addEventListener('click', () => this.createTattooContour());

    // Converter Texto em Curvas
    document.getElementById('btn-text-to-curves')?.addEventListener('click', () => this.convertSelectedToCurves());

    // Bloquear Proporção (Cadeado na Barra de Propriedades)
    const btnLock = document.getElementById('btn-lock-aspect');
    btnLock?.addEventListener('click', () => {
      this.lockAspect = this.lockAspect === false; // toggle
      btnLock.classList.toggle('active', this.lockAspect);
      const icon = btnLock.querySelector('i');
      if (icon) {
        icon.className = this.lockAspect ? 'fa-solid fa-lock' : 'fa-solid fa-lock-open';
      }
    });

    // Inputs numéricos de Largura e Altura (L e A) na barra superior
    const wInp = document.getElementById('obj-w-input');
    const hInp = document.getElementById('obj-h-input');
    const applySizeInputs = (changedAxis) => {
      if (this.selectedElements.length === 0) return;
      const b = this.getSelectionBBox();
      if (!b || b.width <= 0 || b.height <= 0) return;

      let targetW = this.canvas.toPx(parseFloat(wInp?.value || 0));
      let targetH = this.canvas.toPx(parseFloat(hInp?.value || 0));
      if (targetW <= 0 || targetH <= 0) return;

      if ((this.lockAspect !== false) && b.width > 0 && b.height > 0) {
        const aspect = b.width / b.height;
        if (changedAxis === 'w') {
          targetH = targetW / aspect;
          if (hInp) hInp.value = Math.round(this.canvas.fromPx(targetH));
        } else if (changedAxis === 'h') {
          targetW = targetH * aspect;
          if (wInp) wInp.value = Math.round(this.canvas.fromPx(targetW));
        }
      }

      const scaleX = targetW / b.width;
      const scaleY = targetH / b.height;

      this.selectedElements.forEach(el => {
        const tag = el.tagName.toLowerCase();
        if (tag === 'rect' || tag === 'image') {
          const ox = parseFloat(el.getAttribute('x') || 0);
          const oy = parseFloat(el.getAttribute('y') || 0);
          const ow = parseFloat(el.getAttribute('width') || 0);
          const oh = parseFloat(el.getAttribute('height') || 0);
          el.setAttribute('x', b.x + (ox - b.x) * scaleX);
          el.setAttribute('y', b.y + (oy - b.y) * scaleY);
          el.setAttribute('width', Math.max(1, ow * scaleX));
          el.setAttribute('height', Math.max(1, oh * scaleY));
          if (tag === 'image') el.setAttribute('preserveAspectRatio', 'none');
        } else if (tag === 'circle' || tag === 'ellipse') {
          const ocx = parseFloat(el.getAttribute('cx') || 0);
          const ocy = parseFloat(el.getAttribute('cy') || 0);
          el.setAttribute('cx', b.x + (ocx - b.x) * scaleX);
          el.setAttribute('cy', b.y + (ocy - b.y) * scaleY);
          if (tag === 'circle') {
            const or = parseFloat(el.getAttribute('r') || 0);
            el.setAttribute('r', Math.max(1, or * Math.max(scaleX, scaleY)));
          } else {
            const orx = parseFloat(el.getAttribute('rx') || 0);
            const ory = parseFloat(el.getAttribute('ry') || 0);
            el.setAttribute('rx', Math.max(1, orx * scaleX));
            el.setAttribute('ry', Math.max(1, ory * scaleY));
          }
        } else if (tag === 'path') {
          const d = el.getAttribute('d') || '';
          const cmds = this.parsePathD(d);
          if (cmds && cmds.length > 0) {
            cmds.forEach(c => {
              if (c.x !== undefined) c.x = b.x + (c.x - b.x) * scaleX;
              if (c.y !== undefined) c.y = b.y + (c.y - b.y) * scaleY;
              if (c.cp1x !== undefined) c.cp1x = b.x + (c.cp1x - b.x) * scaleX;
              if (c.cp1y !== undefined) c.cp1y = b.y + (c.cp1y - b.y) * scaleY;
              if (c.cp2x !== undefined) c.cp2x = b.x + (c.cp2x - b.x) * scaleX;
              if (c.cp2y !== undefined) c.cp2y = b.y + (c.cp2y - b.y) * scaleY;
            });
            el.setAttribute('d', this.commandsToPathD(cmds));
          }
        }
      });

      this.updateTransformOverlay();
      this.saveState();
    };

    wInp?.addEventListener('change', () => applySizeInputs('w'));
    wInp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') applySizeInputs('w'); });
    hInp?.addEventListener('change', () => applySizeInputs('h'));
    hInp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') applySizeInputs('h'); });

    const opSlider = document.getElementById('obj-opacity-slider');
    const opLabel = document.getElementById('obj-opacity-label');
    if (opSlider && opLabel) {
      opSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        opLabel.textContent = `${val}%`;
        const alpha = val / 100;
        this.selectedElements.forEach(el => {
          el.setAttribute('opacity', alpha);
        });
      });

      opSlider.addEventListener('change', () => {
        this.saveState();
      });
    }

    const eraserSlider = document.getElementById('eraser-size-slider');
    const eraserLabel = document.getElementById('eraser-size-label');
    if (eraserSlider && eraserLabel) {
      eraserSlider.addEventListener('input', (e) => {
        eraserLabel.textContent = `${e.target.value} px`;
      });
    }

    document.getElementById('btn-trace-stencil')?.addEventListener('click', () => this.openStencilStudio());
    document.getElementById('btn-confirm-crop')?.addEventListener('click', () => this.confirmCrop());
    document.getElementById('btn-cancel-crop')?.addEventListener('click', () => this.cancelCrop());

    document.getElementById('sel-stroke-width')?.addEventListener('change', (e) => {
      const val = e.target.value;
      this.selectedElements.forEach(el => el.setAttribute('stroke-width', val));
      this.saveState();
    });

    document.getElementById('sel-text-font')?.addEventListener('change', (e) => {
      this.setTextFont(e.target.value);
    });

    document.getElementById('text-size-input')?.addEventListener('input', (e) => {
      this.setTextSize(e.target.value);
    });

    document.getElementById('btn-text-bold')?.addEventListener('click', () => {
      this.toggleTextStyle('bold');
    });

    document.getElementById('btn-text-italic')?.addEventListener('click', () => {
      this.toggleTextStyle('italic');
    });

    document.getElementById('btn-text-underline')?.addEventListener('click', () => {
      this.toggleTextStyle('underline');
    });

    document.getElementById('btn-text-align-left')?.addEventListener('click', () => {
      this.setTextAlignment('start');
    });

    document.getElementById('btn-text-align-center')?.addEventListener('click', () => {
      this.setTextAlignment('middle');
    });

    document.getElementById('btn-text-align-right')?.addEventListener('click', () => {
      this.setTextAlignment('end');
    });

    document.getElementById('text-letter-spacing-input')?.addEventListener('input', (e) => {
      this.setTextLetterSpacing(e.target.value);
    });

    document.getElementById('sel-text-warp')?.addEventListener('change', (e) => {
      this.applySelectedTextWarp(e.target.value);
    });

    const warpSlider = document.getElementById('text-warp-slider');
    const warpAmountInp = document.getElementById('text-warp-amount');
    if (warpSlider && warpAmountInp) {
      warpSlider.addEventListener('input', (e) => {
        warpAmountInp.value = e.target.value;
        this.updateSelectedTextWarpAmount(e.target.value);
      });
      warpAmountInp.addEventListener('input', (e) => {
        warpSlider.value = e.target.value;
        this.updateSelectedTextWarpAmount(e.target.value);
      });
      warpSlider.addEventListener('change', () => this.saveState());
      warpAmountInp.addEventListener('change', () => this.saveState());
    }

    document.getElementById('btn-fit-text-path')?.addEventListener('click', () => {
      this.fitSelectedTextToPath();
    });

    document.getElementById('btn-detach-text-path')?.addEventListener('click', () => {
      this.detachSelectedTextFromPath();
    });
  }

  bindKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

      // Caneta Bézier: Enter finaliza a curva aberta, Escape cancela/finaliza
      if (this.currentTool === 'bezier' && this.penState && this.penState.isDrawing) {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.finishPenDrawing(false);
          return;
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.finishPenDrawing(false);
          return;
        }
      }

      if (this.isCropping) {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.confirmCrop();
          return;
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.cancelCrop();
          return;
        }
      }

      // Atalhos de Alinhamento CorelDRAW X7 (L, R, T, B, C, E) e Espelhamento (H, V)
      if (!e.ctrlKey && !e.altKey && this.selectedElements.length > 0 && this.currentTool === 'pick') {
        const k = e.key.toLowerCase();
        if (k === 'l') { e.preventDefault(); this.alignSelected('left'); return; }
        else if (k === 'r') { e.preventDefault(); this.alignSelected('right'); return; }
        else if (k === 't') { e.preventDefault(); this.alignSelected('top'); return; }
        else if (k === 'b') { e.preventDefault(); this.alignSelected('bottom'); return; }
        else if (k === 'c') { e.preventDefault(); this.alignSelected('center-h'); return; }
        else if (k === 'e') { e.preventDefault(); this.alignSelected('center-v'); return; }
        else if (k === 'h') { e.preventDefault(); this.flipSelected('horizontal'); return; }
        else if (k === 'v') { e.preventDefault(); this.flipSelected('vertical'); return; }
      }

      // Selecionar Tudo (Ctrl+A)
      if (e.ctrlKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        this.selectAll();
        return;
      }

      // Limpar seleção ou medição (Escape)
      if (e.key === 'Escape' && !this.isCropping) {
        if (this.currentTool === 'measure') {
          this.clearMeasure();
          return;
        }
        this.clearSelection();
        return;
      }

      // Copiar (Ctrl+C), Recortar (Ctrl+X), Colar (Ctrl+V)
      if (e.ctrlKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        this.copySelected();
        return;
      } else if (e.ctrlKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        this.cutSelected();
        return;
      } else if (e.ctrlKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        this.pasteClipboard(this.lastMouseSvgPos);
        return;
      }

      // Salvar Projeto (Ctrl+S) ou Exportar SVG (Ctrl+Shift+S)
      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (e.shiftKey) {
          window.app?.exporter?.exportSVG();
        } else {
          window.app?.exporter?.saveProject();
        }
        return;
      }

      // Abrir Projeto / Vetor (Ctrl+O)
      if (e.ctrlKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        window.app?.exporter?.openProjectDialog();
        return;
      }

      // Reordenação de Camadas (Shift+PgUp, Shift+PgDn, Ctrl+PgUp, Ctrl+PgDn)
      if (e.shiftKey && e.key === 'PageUp') {
        e.preventDefault();
        this.orderToFrontSelected();
        return;
      } else if (e.shiftKey && e.key === 'PageDown') {
        e.preventDefault();
        this.orderToBackSelected();
        return;
      } else if (e.ctrlKey && e.key === 'PageUp') {
        e.preventDefault();
        this.orderForwardSelected();
        return;
      } else if (e.ctrlKey && e.key === 'PageDown') {
        e.preventDefault();
        this.orderBackwardSelected();
        return;
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        document.getElementById('btn-quick-print')?.click();
      } else if (e.key === 'p' || e.key === 'P') {
        this.centerPage();
      } else if (e.key === 'F4') {
        e.preventDefault();
        this.canvas.zoomFit();
      } else if (e.key === 'Delete') {
        if (this.currentTool === 'shape' && this.nodeState.selectedNodeIndex >= 0) {
          e.preventDefault();
          this.deleteNode(this.nodeState.selectedNodeIndex);
        } else {
          this.deleteSelected();
        }
      } else if (e.key === 'F8') {
        e.preventDefault();
        this.setTool('text');
      } else if (e.key === 'F10') {
        e.preventDefault();
        this.setTool('shape');
      } else if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        const isTextSel = this.editingTextElement || (this.selectedElements.length > 0 && this.selectedElements[0].tagName.toLowerCase() === 'text');
        if (isTextSel) {
          e.preventDefault();
          this.toggleTextStyle('bold');
          return;
        }
      } else if (e.ctrlKey && e.key.toLowerCase() === 'i') {
        const isTextSel = this.editingTextElement || (this.selectedElements.length > 0 && this.selectedElements[0].tagName.toLowerCase() === 'text');
        if (isTextSel) {
          e.preventDefault();
          this.toggleTextStyle('italic');
          return;
        }
      } else if (e.ctrlKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        this.groupSelected();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'u') {
        const isTextSel = this.editingTextElement || (this.selectedElements.length > 0 && this.selectedElements[0].tagName.toLowerCase() === 'text');
        if (isTextSel) {
          e.preventDefault();
          this.toggleTextStyle('underline');
          return;
        } else {
          e.preventDefault();
          this.ungroupSelected();
          return;
        }
      } else if (e.ctrlKey && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        this.convertSelectedToCurves();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        this.combineSelectedCurves();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        this.joinSelectedNodes();
      } else if (e.key === 'x' || e.key === 'X') {
        e.preventDefault();
        this.setTool('eraser');
      } else if (e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        this.setTool('magic-brush');
      } else if (e.ctrlKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        this.duplicateSelected();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.undo();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.redo();
      } else if (e.key === 'F6') {
        e.preventDefault();
        this.setTool('rect');
      } else if (e.key === 'F7') {
        e.preventDefault();
        this.setTool('ellipse');
      } else if (e.key === 'F8') {
        e.preventDefault();
        this.setTool('text');
      } else if (e.key === 'F5') {
        e.preventDefault();
        this.setTool('freehand');
      } else if (e.key === 'y' || e.key === 'Y') {
        e.preventDefault();
        this.setTool('polygon');
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        this.setTool('measure');
      } else if (e.code === 'Space') {
        this.setTool('pick');
      }
    });
  }

  // ============================================================
  // ESTÚDIO DE DECALQUE & TRAÇO PRETO (REDESENHO DE IMAGEM)
  // ============================================================
  bindStencilModal() {
    const modal = document.getElementById('stencil-studio-modal');
    const btnClose = document.getElementById('btn-close-stencil-modal');
    const btnCancel = document.getElementById('btn-cancel-stencil-modal');
    const btnApplyImage = document.getElementById('btn-apply-stencil-image');
    const btnVectorize = document.getElementById('btn-vectorize-stencil');
    const btnCompare = document.getElementById('btn-stencil-compare');

    const previewCanvas = document.getElementById('stencil-preview-canvas');
    const canvasWrap = document.getElementById('stencil-canvas-wrap');

    // Estado do Decalque
    this.stencilState = {
      image: null,
      rawImageData: null,
      stencilImageData: null,
      style: 'contour',      // 'contour', 'sketch', 'bold'
      thickness: 3,          // 1 a 8
      detail: 60,            // 10 a 95
      darkness: 85,          // 20 a 100
      denoise: 3,            // 0 a 10
      bgMode: 'transparent', // 'transparent' ou 'white'
      zoom: 1.0,
      isComparing: false
    };

    if (btnClose) btnClose.addEventListener('click', () => modal.style.display = 'none');
    if (btnCancel) btnCancel.addEventListener('click', () => modal.style.display = 'none');

    // Botões de estilo
    const btnContour = document.getElementById('btn-style-contour');
    const btnSketch = document.getElementById('btn-style-sketch');
    const btnBold = document.getElementById('btn-style-bold');

    btnContour?.addEventListener('click', () => {
      btnContour.classList.add('active');
      btnSketch?.classList.remove('active');
      btnBold?.classList.remove('active');
      this.stencilState.style = 'contour';
      this.renderStencilPreview();
    });

    btnSketch?.addEventListener('click', () => {
      btnSketch.classList.add('active');
      btnContour?.classList.remove('active');
      btnBold?.classList.remove('active');
      this.stencilState.style = 'sketch';
      this.renderStencilPreview();
    });

    btnBold?.addEventListener('click', () => {
      btnBold.classList.add('active');
      btnContour?.classList.remove('active');
      btnSketch?.classList.remove('active');
      this.stencilState.style = 'bold';
      this.renderStencilPreview();
    });

    // Sliders
    const rngThick = document.getElementById('rng-stencil-thickness');
    const lblThick = document.getElementById('lbl-stencil-thickness');
    rngThick?.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      const labels = { 1: 'Fino 3RL (1)', 2: 'Fino 5RL (2)', 3: 'Médio 7RL (3)', 4: 'Médio 9RL (4)', 5: 'Grosso (5)', 6: 'Bold (6)', 7: 'Extra Bold (7)', 8: 'Máximo (8)' };
      if (lblThick) lblThick.textContent = labels[v] || `${v}`;
      this.stencilState.thickness = v;
      this.renderStencilPreview();
    });

    const rngDetail = document.getElementById('rng-stencil-detail');
    const lblDetail = document.getElementById('lbl-stencil-detail');
    rngDetail?.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (lblDetail) lblDetail.textContent = `${v}%`;
      this.stencilState.detail = v;
      this.renderStencilPreview();
    });

    const rngDark = document.getElementById('rng-stencil-darkness');
    const lblDark = document.getElementById('lbl-stencil-darkness');
    rngDark?.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (lblDark) lblDark.textContent = `${v}%`;
      this.stencilState.darkness = v;
      this.renderStencilPreview();
    });

    const rngDenoise = document.getElementById('rng-stencil-denoise');
    const lblDenoise = document.getElementById('lbl-stencil-denoise');
    rngDenoise?.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (lblDenoise) lblDenoise.textContent = `${v} px`;
      this.stencilState.denoise = v;
      this.renderStencilPreview();
    });

    // Fundo de saída
    document.getElementById('sel-stencil-bg-mode')?.addEventListener('change', (e) => {
      this.stencilState.bgMode = e.target.value;
      this.renderStencilPreview();
    });

    // Fundo de inspeção (Select da barra lateral)
    document.getElementById('sel-stencil-preview-bg')?.addEventListener('change', (e) => {
      this.setStencilPreviewBackground(e.target.value);
    });

    // Fundo de inspeção (Botões rápidos da barra de zoom do preview)
    document.querySelectorAll('.btn-stencil-bg-toggle').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const bg = e.currentTarget.dataset.bg;
        if (bg) this.setStencilPreviewBackground(bg);
      });
    });

    // Botão Comparar (segurar para ver original)
    if (btnCompare) {
      const showOriginal = () => {
        if (!this.stencilState.rawImageData || !previewCanvas) return;
        const ctx = previewCanvas.getContext('2d');
        ctx.putImageData(this.stencilState.rawImageData, 0, 0);
      };
      const showStencil = () => {
        if (!this.stencilState.stencilImageData || !previewCanvas) return;
        const ctx = previewCanvas.getContext('2d');
        ctx.putImageData(this.stencilState.stencilImageData, 0, 0);
      };
      btnCompare.addEventListener('mousedown', showOriginal);
      window.addEventListener('mouseup', () => {
        if (modal.style.display !== 'none') showStencil();
      });
      btnCompare.addEventListener('touchstart', showOriginal);
      btnCompare.addEventListener('touchend', showStencil);
    }

    // Zoom no estúdio
    const updateStencilZoom = () => {
      if (!previewCanvas) return;
      previewCanvas.style.transform = `scale(${this.stencilState.zoom})`;
      const lbl = document.getElementById('stencil-zoom-lbl');
      if (lbl) lbl.innerHTML = `<i class="fa-solid fa-magnifying-glass"></i> Zoom: ${Math.round(this.stencilState.zoom * 100)}%`;
    };

    document.getElementById('btn-stencil-zoom-in')?.addEventListener('click', () => {
      this.stencilState.zoom = Math.min(4.0, this.stencilState.zoom * 1.25);
      updateStencilZoom();
    });
    document.getElementById('btn-stencil-zoom-out')?.addEventListener('click', () => {
      this.stencilState.zoom = Math.max(0.2, this.stencilState.zoom * 0.8);
      updateStencilZoom();
    });
    document.getElementById('btn-stencil-zoom-fit')?.addEventListener('click', () => {
      this.stencilState.zoom = 1.0;
      updateStencilZoom();
    });

    canvasWrap?.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.85;
      this.stencilState.zoom = Math.min(4.0, Math.max(0.2, this.stencilState.zoom * factor));
      updateStencilZoom();
    }, { passive: false });

    // Ações de confirmação
    btnApplyImage?.addEventListener('click', () => {
      modal.style.display = 'none';
      this.applyStencilAsImage();
    });

    btnVectorize?.addEventListener('click', () => {
      modal.style.display = 'none';
      this.vectorizeStencilToCanvas();
    });
  }

  setStencilPreviewBackground(mode) {
    const wrap = document.getElementById('stencil-canvas-wrap');
    const canvas = document.getElementById('stencil-preview-canvas');
    const sel = document.getElementById('sel-stencil-preview-bg');
    if (!wrap || !canvas) return;

    wrap.classList.remove('bg-black', 'bg-white', 'bg-green', 'bg-skin', 'bg-checker');
    canvas.classList.remove('canvas-bg-white', 'canvas-bg-skin', 'canvas-bg-black', 'canvas-bg-green', 'canvas-bg-checker');

    if (sel && sel.value !== mode) sel.value = mode;

    document.querySelectorAll('.btn-stencil-bg-toggle').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.bg === mode);
    });

    if (mode === 'bg-white') {
      wrap.classList.add('bg-white');
      canvas.classList.add('canvas-bg-white');
    } else if (mode === 'bg-skin') {
      wrap.classList.add('bg-skin');
      canvas.classList.add('canvas-bg-skin');
    } else if (mode === 'bg-black') {
      wrap.classList.add('bg-black');
      canvas.classList.add('canvas-bg-black');
    } else if (mode === 'bg-green') {
      wrap.classList.add('bg-green');
      canvas.classList.add('canvas-bg-green');
    } else {
      wrap.classList.add('bg-checker');
      canvas.classList.add('canvas-bg-checker');
    }
  }

  openStencilStudio() {
    if (this.selectedElements.length === 0 || this.selectedElements[0].tagName.toLowerCase() !== 'image') return;
    const imgEl = this.selectedElements[0];
    this.stencilState.targetElement = imgEl;
    const previewCanvas = document.getElementById('stencil-preview-canvas');
    const modal = document.getElementById('stencil-studio-modal');
    if (!imgEl || !previewCanvas || !modal) return;

    const href = imgEl.getAttribute('href');
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      this.stencilState.image = img;
      previewCanvas.width = img.naturalWidth;
      previewCanvas.height = img.naturalHeight;

      const ctx = previewCanvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      this.stencilState.rawImageData = ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
      this.stencilState.zoom = 1.0;
      previewCanvas.style.transform = 'scale(1)';
      const zoomLbl = document.getElementById('stencil-zoom-lbl');
      if (zoomLbl) zoomLbl.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Zoom: 100%';

      // Ativa o fundo de Papel Branco de alto contraste por padrão
      this.setStencilPreviewBackground('bg-white');

      this.renderStencilPreview();
      modal.style.display = 'flex';
    };

    img.src = href;
  }

  renderStencilPreview() {
    const raw = this.stencilState.rawImageData;
    const previewCanvas = document.getElementById('stencil-preview-canvas');
    if (!raw || !previewCanvas) return;

    const w = raw.width;
    const h = raw.height;
    const src = raw.data;
    const ctx = previewCanvas.getContext('2d');

    const outData = ctx.createImageData(w, h);
    const dest = outData.data;

    // 1. Escala de cinza
    const gray = new Uint8Array(w * h);
    const inv = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < src.length; i += 4, p++) {
      if (src[i + 3] < 10) {
        gray[p] = 255;
        inv[p] = 0;
      } else {
        const lum = Math.round(0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]);
        gray[p] = lum;
        inv[p] = 255 - lum;
      }
    }

    // 2. Blur separável no invertido para Color Dodge
    const rad = Math.max(1, this.stencilState.thickness);
    const blurredInv = this.fastBoxBlur(inv, w, h, rad);

    // 3. Color Dodge
    const dodge = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) {
      const g = gray[p];
      const b = blurredInv[p];
      if (b >= 255) {
        dodge[p] = 255;
      } else {
        const val = Math.floor((g * 255) / (255 - b));
        dodge[p] = Math.min(255, val);
      }
    }

    // 4. Detecção de Bordas (Sobel)
    const edges = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const gx = -gray[p - w - 1] + gray[p - w + 1]
                   - 2 * gray[p - 1] + 2 * gray[p + 1]
                   - gray[p + w - 1] + gray[p + w + 1];
        const gy = -gray[p - w - 1] - 2 * gray[p - w] - gray[p - w + 1]
                   + gray[p + w - 1] + 2 * gray[p + w] + gray[p + w + 1];
        edges[p] = Math.min(255, Math.hypot(gx, gy));
      }
    }

    // 5. Combinação e Limiarização
    const style = this.stencilState.style;
    const detail = this.stencilState.detail;
    const darkness = this.stencilState.darkness / 100;
    const bgMode = this.stencilState.bgMode;
    const denoise = this.stencilState.denoise;

    const thresh = Math.round(255 - (detail / 100) * 110);
    const edgeThresh = Math.round(180 - (detail / 100) * 120);

    const isLine = new Uint8Array(w * h);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const d = dodge[p];
        const e = edges[p];

        let line = false;
        if (style === 'contour') {
          line = (d < thresh) || (e > edgeThresh && d < 240);
        } else if (style === 'sketch') {
          line = (d < (thresh + 15)) || (e > (edgeThresh - 10));
        } else if (style === 'bold') {
          line = (d < (thresh + 30)) || (e > (edgeThresh - 20));
        }

        isLine[p] = line ? 1 : 0;
      }
    }

    // 6. Denoise
    if (denoise > 0) {
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const p = y * w + x;
          if (isLine[p] === 1) {
            const neighbors = isLine[p - 1] + isLine[p + 1] + isLine[p - w] + isLine[p + w]
                            + isLine[p - w - 1] + isLine[p - w + 1] + isLine[p + w - 1] + isLine[p + w + 1];
            if (neighbors < Math.min(3, denoise)) {
              isLine[p] = 0;
            }
          }
        }
      }
    }

    // 7. Renderização do resultado
    const alphaVal = Math.round(255 * darkness);
    for (let p = 0; p < w * h; p++) {
      const idx = p * 4;
      if (isLine[p] === 1) {
        dest[idx] = 0;
        dest[idx + 1] = 0;
        dest[idx + 2] = 0;
        dest[idx + 3] = alphaVal;
      } else {
        if (bgMode === 'white') {
          dest[idx] = 255;
          dest[idx + 1] = 255;
          dest[idx + 2] = 255;
          dest[idx + 3] = 255;
        } else {
          dest[idx] = 0;
          dest[idx + 1] = 0;
          dest[idx + 2] = 0;
          dest[idx + 3] = 0;
        }
      }
    }

    this.stencilState.stencilImageData = outData;
    ctx.putImageData(outData, 0, 0);
  }

  fastBoxBlur(data, w, h, r) {
    const output = new Uint8Array(w * h);
    const temp = new Uint8Array(w * h);

    // Passagem Horizontal
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        let count = 0;
        for (let kx = -r; kx <= r; kx++) {
          const nx = x + kx;
          if (nx >= 0 && nx < w) {
            sum += data[row + nx];
            count++;
          }
        }
        temp[row + x] = Math.round(sum / count);
      }
    }

    // Passagem Vertical
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let sum = 0;
        let count = 0;
        for (let ky = -r; ky <= r; ky++) {
          const ny = y + ky;
          if (ny >= 0 && ny < h) {
            sum += temp[ny * w + x];
            count++;
          }
        }
        output[y * w + x] = Math.round(sum / count);
      }
    }

    return output;
  }

  applyStencilAsImage() {
    const imgEl = this.stencilState.targetElement || (this.selectedElements.length > 0 ? this.selectedElements[0] : null);
    const previewCanvas = document.getElementById('stencil-preview-canvas');
    if (!imgEl || !previewCanvas) return;

    const dataUrl = previewCanvas.toDataURL('image/png');
    imgEl.setAttribute('href', dataUrl);
    imgEl.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', dataUrl);
    
    this.selectElement(imgEl);
    this.updateTransformOverlay();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = 'Traço / Decalque aplicado com sucesso! Fiel à pré-visualização.';
  }

  // ============================================================
  // VETORIZAÇÃO AUTOMÁTICA (POWERTRACE / CURVAS F10)
  // ============================================================
  vectorizeStencilToCanvas() {
    const imgEl = this.stencilState.targetElement || (this.selectedElements.length > 0 ? this.selectedElements[0] : null);
    const stencilData = this.stencilState.stencilImageData;
    if (!imgEl || !stencilData) return;

    const w = stencilData.width;
    const h = stencilData.height;
    const data = stencilData.data;

    const imgX = parseFloat(imgEl.getAttribute('x') || 0);
    const imgY = parseFloat(imgEl.getAttribute('y') || 0);
    const imgW = parseFloat(imgEl.getAttribute('width') || (imgEl.getBBox ? imgEl.getBBox().width : w));
    const imgH = parseFloat(imgEl.getAttribute('height') || (imgEl.getBBox ? imgEl.getBBox().height : h));

    const scaleX = imgW / w;
    const scaleY = imgH / h;

    const maxDim = 400;
    const step = Math.max(1, Math.floor(Math.max(w, h) / maxDim));
    const gridW = Math.ceil(w / step);
    const gridH = Math.ceil(h / step);

    const binary = new Uint8Array(gridW * gridH);
    for (let gy = 0; gy < gridH; gy++) {
      const origY = Math.min(h - 1, gy * step);
      for (let gx = 0; gx < gridW; gx++) {
        const origX = Math.min(w - 1, gx * step);
        const idx = (origY * w + origX) * 4;
        if (data[idx + 3] > 40 && data[idx] < 120 && data[idx + 1] < 120 && data[idx + 2] < 120) {
          binary[gy * gridW + gx] = 1;
        }
      }
    }

    // Algoritmo de Span-Merging Ortogonal (sem cruzar linhas ou criar teias de aranha)
    const rects = [];
    let activeSpans = [];

    for (let gy = 0; gy < gridH; gy++) {
      const rowSpans = [];
      let inSpan = false;
      let startX = 0;

      for (let gx = 0; gx < gridW; gx++) {
        const val = binary[gy * gridW + gx];
        if (val === 1 && !inSpan) {
          inSpan = true;
          startX = gx;
        } else if (val === 0 && inSpan) {
          inSpan = false;
          rowSpans.push({ x1: startX, x2: gx - 1 });
        }
      }
      if (inSpan) {
        rowSpans.push({ x1: startX, x2: gridW - 1 });
      }

      const nextActiveSpans = [];
      const matchedRowSpans = new Set();

      for (const active of activeSpans) {
        let matched = false;
        for (let i = 0; i < rowSpans.length; i++) {
          if (!matchedRowSpans.has(i) && rowSpans[i].x1 === active.x1 && rowSpans[i].x2 === active.x2) {
            active.y2 = gy;
            nextActiveSpans.push(active);
            matchedRowSpans.add(i);
            matched = true;
            break;
          }
        }
        if (!matched) {
          rects.push(active);
        }
      }

      for (let i = 0; i < rowSpans.length; i++) {
        if (!matchedRowSpans.has(i)) {
          nextActiveSpans.push({ x1: rowSpans[i].x1, x2: rowSpans[i].x2, y1: gy, y2: gy });
        }
      }

      activeSpans = nextActiveSpans;
    }

    for (const active of activeSpans) {
      rects.push(active);
    }

    if (rects.length === 0) {
      this.applyStencilAsImage();
      return;
    }

    let dStr = '';
    const cellW = step * scaleX;
    const cellH = step * scaleY;

    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      const rx = (imgX + r.x1 * cellW).toFixed(1);
      const ry = (imgY + r.y1 * cellH).toFixed(1);
      const rw = ((r.x2 - r.x1 + 1) * cellW).toFixed(1);
      const rh = ((r.y2 - r.y1 + 1) * cellH).toFixed(1);

      dStr += `M ${rx} ${ry} h ${rw} v ${rh} h -${rw} Z `;
    }

    const ns = 'http://www.w3.org/2000/svg';
    const pathEl = document.createElementNS(ns, 'path');
    pathEl.setAttribute('d', dStr.trim());
    pathEl.setAttribute('fill', '#000000');
    pathEl.setAttribute('fill-rule', 'evenodd');
    pathEl.setAttribute('stroke', 'none');
    pathEl.setAttribute('class', 'vectorized-stencil-path');

    this.canvas.objectsLayer.insertBefore(pathEl, imgEl);
    imgEl.remove();

    this.selectElement(pathEl);
    this.setTool('shape');
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `Traço Vetorizado com Sucesso! ${rects.length} blocos vetoriais limpos. Use a Ferramenta Forma (F10) para editar os nós.`;
  }

  simplifyPolyline(points, epsilon) {
    if (points.length <= 2) return points;
    let dmax = 0;
    let index = 0;
    const end = points.length - 1;
    for (let i = 1; i < end; i++) {
      const d = this.perpendicularDistance(points[i], points[0], points[end]);
      if (d > dmax) {
        index = i;
        dmax = d;
      }
    }
    if (dmax > epsilon) {
      const recResults1 = this.simplifyPolyline(points.slice(0, index + 1), epsilon);
      const recResults2 = this.simplifyPolyline(points.slice(index), epsilon);
      return recResults1.slice(0, recResults1.length - 1).concat(recResults2);
    } else {
      return [points[0], points[end]];
    }
  }

  perpendicularDistance(p, p1, p2) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    if (dx === 0 && dy === 0) return Math.hypot(p.x - p1.x, p.y - p1.y);
    const num = Math.abs(dy * p.x - dx * p.y + p2.x * p1.y - p2.y * p1.x);
    const den = Math.hypot(dx, dy);
    return num / den;
  }

  // ============================================================
  // MOTOR DA FERRAMENTA FORMA / EDIÇÃO DE NÓS (COREL X7 F10)
  // ============================================================
  bindShapeToolPropertyBar() {
    document.getElementById('btn-node-new-line')?.addEventListener('click', () => {
      this.startNewNodeLine();
    });
    document.getElementById('btn-node-convert-curves')?.addEventListener('click', () => {
      this.convertSelectedToCurves();
    });
    document.getElementById('btn-node-add')?.addEventListener('click', () => {
      this.addNodeAfterSelected();
    });
    document.getElementById('btn-node-delete')?.addEventListener('click', () => {
      if (this.nodeState.selectedNodeIndex >= 0) {
        this.deleteNode(this.nodeState.selectedNodeIndex);
      }
    });
    document.getElementById('btn-node-join')?.addEventListener('click', () => {
      this.joinSelectedNodes();
    });
    document.getElementById('btn-node-close')?.addEventListener('click', () => {
      this.closeSelectedCurve();
    });
    document.getElementById('btn-node-break')?.addEventListener('click', () => {
      this.breakSelectedCurveOrNode();
    });
    document.getElementById('btn-node-to-line')?.addEventListener('click', () => {
      this.convertSelectedSegmentToLine();
    });
    document.getElementById('btn-node-to-curve')?.addEventListener('click', () => {
      this.convertSelectedSegmentToCurve();
    });
    document.getElementById('btn-node-smooth')?.addEventListener('click', () => {
      this.smoothSelectedNode();
    });
    document.getElementById('btn-node-combine')?.addEventListener('click', () => {
      this.combineSelectedCurves();
    });
    document.getElementById('btn-node-no-fill')?.addEventListener('click', () => {
      this.removeFillFromSelected();
    });
    document.getElementById('btn-node-reset-crop')?.addEventListener('click', () => {
      this.resetImageCrop();
    });

    const nodeSizeSel = document.getElementById('sel-node-display-size');
    if (nodeSizeSel) {
      nodeSizeSel.value = this.nodeDisplaySize;
      nodeSizeSel.addEventListener('change', (e) => {
        this.nodeDisplaySize = e.target.value;
        localStorage.setItem('2tdraw_node_size_pref', this.nodeDisplaySize);
        this.renderNodeOverlay();
      });
    }
  }

  setupNodeEditing(pathEl) {
    if (!pathEl || pathEl.tagName.toLowerCase() !== 'path') return;
    this.nodeState.targetElement = pathEl;
    this.nodeState.imageTarget = null;
    const d = pathEl.getAttribute('d') || '';
    this.nodeState.commands = this.parsePathD(d);
    this.nodeState.selectedNodeIndex = -1;
    this.nodeState.selectedNodeIndices = [];
  }

  setupImageNodeShaping(imgEl) {
    if (!imgEl || imgEl.tagName.toLowerCase() !== 'image') return null;

    let clipUrl = imgEl.getAttribute('clip-path');
    let clipPathEl = null;
    let clipPathPath = null;

    if (clipUrl) {
      const match = clipUrl.match(/#([a-zA-Z0-9_-]+)/);
      if (match) {
        clipPathEl = document.getElementById(match[1]);
        if (clipPathEl) {
          clipPathPath = clipPathEl.querySelector('path');
        }
      }
    }

    if (!clipPathPath) {
      let defs = this.canvas.svg.querySelector('defs');
      if (!defs) {
        defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        this.canvas.svg.insertBefore(defs, this.canvas.svg.firstChild);
      }

      const clipId = 'clip-img-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      clipPathEl = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath');
      clipPathEl.setAttribute('id', clipId);

      const x = parseFloat(imgEl.getAttribute('x') || 0);
      const y = parseFloat(imgEl.getAttribute('y') || 0);
      const w = parseFloat(imgEl.getAttribute('width') || (imgEl.getBBox ? imgEl.getBBox().width : 200));
      const h = parseFloat(imgEl.getAttribute('height') || (imgEl.getBBox ? imgEl.getBBox().height : 200));

      clipPathPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const d = `M ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + w).toFixed(1)} ${y.toFixed(1)} L ${(x + w).toFixed(1)} ${(y + h).toFixed(1)} L ${x.toFixed(1)} ${(y + h).toFixed(1)} Z`;
      clipPathPath.setAttribute('d', d);

      clipPathEl.appendChild(clipPathPath);
      defs.appendChild(clipPathEl);

      imgEl.setAttribute('clip-path', `url(#${clipId})`);
    }

    this.nodeState.targetElement = clipPathPath;
    this.nodeState.imageTarget = imgEl;
    this.nodeState.commands = this.parsePathD(clipPathPath.getAttribute('d') || '');
    this.nodeState.selectedNodeIndex = -1;
    return clipPathPath;
  }

  resetImageCrop() {
    if (!this.nodeState.imageTarget || !this.nodeState.targetElement) return;
    const imgEl = this.nodeState.imageTarget;
    const x = parseFloat(imgEl.getAttribute('x') || 0);
    const y = parseFloat(imgEl.getAttribute('y') || 0);
    const w = parseFloat(imgEl.getAttribute('width') || (imgEl.getBBox ? imgEl.getBBox().width : 200));
    const h = parseFloat(imgEl.getAttribute('height') || (imgEl.getBBox ? imgEl.getBBox().height : 200));
    const d = `M ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + w).toFixed(1)} ${y.toFixed(1)} L ${(x + w).toFixed(1)} ${(y + h).toFixed(1)} L ${x.toFixed(1)} ${(y + h).toFixed(1)} Z`;
    this.nodeState.targetElement.setAttribute('d', d);
    this.nodeState.commands = this.parsePathD(d);
    this.renderNodeOverlay();
    this.saveState();
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = 'Enquadramento da imagem restaurado ao tamanho original!';
  }

  renderNodeOverlay() {
    this.canvas.transformLayer.innerHTML = '';
    if (this.currentTool !== 'shape' || !this.nodeState.targetElement) return;

    const commands = this.nodeState.commands;
    if (!commands || commands.length === 0) return;

    const ns = 'http://www.w3.org/2000/svg';
    const zoom = Math.max(0.1, this.canvas.zoom || 1.0);

    // Diminuição inteligente no zoom (Inverse Zoom Scaling):
    // Conforme o tatuador aproxima para ver os detalhes, o tamanho em pixels dos nós
    // na tela diminui de forma suave para NUNCA tampar os traços finos do decalque.
    let basePx = 5.5;
    let minPx = 2.6;
    const pref = this.nodeDisplaySize || 'small';
    if (pref === 'micro') {
      basePx = 3.8;
      minPx = 1.8;
    } else if (pref === 'medium') {
      basePx = 7.5;
      minPx = 3.8;
    } else if (pref === 'large') {
      basePx = 10.0;
      minPx = 5.2;
    }

    // Curva logarítmica suave: em zoom 1x = basePx; em zoom 4x = -1.6px; em zoom 10x = minPx
    const zoomStep = Math.max(0, Math.log2(zoom));
    const targetScreenPx = Math.max(minPx, basePx - (zoomStep * 0.85));

    // Converte para coordenadas internas do SVG (dividindo pelo zoom)
    const handleSize = targetScreenPx / zoom;
    const half = handleSize / 2;
    const cpRadius = (targetScreenPx * 0.42) / zoom;

    // Hit-box generoso e transparente para que o clique do mouse seja sempre fácil e instantâneo
    const hitSize = Math.max(handleSize, 14 / zoom);
    const hitHalf = hitSize / 2;
    const cpHitRadius = Math.max(cpRadius, 9 / zoom);

    const selNodeIdx = this.nodeState.selectedNodeIndex;
    const selSegIdx = this.nodeState.selectedSegmentIndex;

    // 1. DESENHAR OS SEGMENTOS ENTRE OS NÓS (LINHA DE CONTORNO VISÍVEL COREL X7)
    let prevPoint = commands[0] ? { x: commands[0].x, y: commands[0].y } : null;
    let startSubpath = prevPoint ? { ...prevPoint } : null;

    for (let i = 1; i < commands.length; i++) {
      const cmd = commands[i];
      let segD = '';
      if (cmd.type === 'M') {
        prevPoint = { x: cmd.x, y: cmd.y };
        startSubpath = { ...prevPoint };
        continue;
      } else if (cmd.type === 'L' && prevPoint) {
        segD = `M ${prevPoint.x.toFixed(2)} ${prevPoint.y.toFixed(2)} L ${cmd.x.toFixed(2)} ${cmd.y.toFixed(2)}`;
        prevPoint = { x: cmd.x, y: cmd.y };
      } else if (cmd.type === 'C' && prevPoint) {
        segD = `M ${prevPoint.x.toFixed(2)} ${prevPoint.y.toFixed(2)} C ${cmd.cp1x.toFixed(2)} ${cmd.cp1y.toFixed(2)} ${cmd.cp2x.toFixed(2)} ${cmd.cp2y.toFixed(2)} ${cmd.x.toFixed(2)} ${cmd.y.toFixed(2)}`;
        prevPoint = { x: cmd.x, y: cmd.y };
      } else if (cmd.type === 'Q' && prevPoint) {
        segD = `M ${prevPoint.x.toFixed(2)} ${prevPoint.y.toFixed(2)} Q ${cmd.cpx.toFixed(2)} ${cmd.cpy.toFixed(2)} ${cmd.x.toFixed(2)} ${cmd.y.toFixed(2)}`;
        prevPoint = { x: cmd.x, y: cmd.y };
      } else if (cmd.type === 'Z' && prevPoint && startSubpath) {
        segD = `M ${prevPoint.x.toFixed(2)} ${prevPoint.y.toFixed(2)} L ${startSubpath.x.toFixed(2)} ${startSubpath.y.toFixed(2)}`;
        prevPoint = { ...startSubpath };
      }

      if (segD) {
        const isSegSelected = (i === selSegIdx) || (i === selNodeIdx);

        // Hit-area transparente para fácil clique e arrasto
        const hit = document.createElementNS(ns, 'path');
        hit.setAttribute('d', segD);
        hit.setAttribute('class', 'corel-segment-hit');
        hit.setAttribute('data-segment-index', i);
        hit.setAttribute('title', `Segmento ${i} (${cmd.type === 'C' ? 'Curva Bézier' : 'Reta'}). Clique ou arraste para curvar.`);
        this.canvas.transformLayer.appendChild(hit);

        // Linha de contorno visível
        const line = document.createElementNS(ns, 'path');
        line.setAttribute('d', segD);
        line.setAttribute('class', `corel-segment-line ${isSegSelected ? 'selected' : ''}`);
        line.setAttribute('data-segment-index', i);
        this.canvas.transformLayer.appendChild(line);
      }
    }

    // 2. DESENHAR ALÇAS BÉZIER SE HOUVER NÓ OU SEGMENTO SELECIONADO
    const activeIdx = selNodeIdx >= 0 ? selNodeIdx : selSegIdx;
    if (activeIdx >= 0 && activeIdx < commands.length) {
      const selCmd = commands[activeIdx];

      let prevPt = { x: selCmd.x, y: selCmd.y };
      for (let p = activeIdx - 1; p >= 0; p--) {
        if (commands[p].x !== undefined && commands[p].y !== undefined) {
          prevPt = { x: commands[p].x, y: commands[p].y };
          break;
        }
      }

      if (selCmd.type === 'C') {
        // Alça cp1
        const line1 = document.createElementNS(ns, 'line');
        line1.setAttribute('x1', prevPt.x);
        line1.setAttribute('y1', prevPt.y);
        line1.setAttribute('x2', selCmd.cp1x);
        line1.setAttribute('y2', selCmd.cp1y);
        line1.setAttribute('class', 'corel-node-line');
        this.canvas.transformLayer.appendChild(line1);

        const cpHit1 = document.createElementNS(ns, 'circle');
        cpHit1.setAttribute('cx', selCmd.cp1x);
        cpHit1.setAttribute('cy', selCmd.cp1y);
        cpHit1.setAttribute('r', cpHitRadius);
        cpHit1.setAttribute('class', 'corel-cp-hit');
        cpHit1.setAttribute('data-node-index', activeIdx);
        cpHit1.setAttribute('data-cp', '1');
        cpHit1.setAttribute('title', 'Alça Bézier de Entrada (Arraste para ajustar curvatura)');
        this.canvas.transformLayer.appendChild(cpHit1);

        const cp1 = document.createElementNS(ns, 'circle');
        cp1.setAttribute('cx', selCmd.cp1x);
        cp1.setAttribute('cy', selCmd.cp1y);
        cp1.setAttribute('r', cpRadius);
        cp1.setAttribute('class', 'corel-node-cp');
        cp1.setAttribute('data-node-index', activeIdx);
        cp1.setAttribute('data-cp', '1');
        this.canvas.transformLayer.appendChild(cp1);

        // Alça cp2
        const line2 = document.createElementNS(ns, 'line');
        line2.setAttribute('x1', selCmd.x);
        line2.setAttribute('y1', selCmd.y);
        line2.setAttribute('x2', selCmd.cp2x);
        line2.setAttribute('y2', selCmd.cp2y);
        line2.setAttribute('class', 'corel-node-line');
        this.canvas.transformLayer.appendChild(line2);

        const cpHit2 = document.createElementNS(ns, 'circle');
        cpHit2.setAttribute('cx', selCmd.cp2x);
        cpHit2.setAttribute('cy', selCmd.cp2y);
        cpHit2.setAttribute('r', cpHitRadius);
        cpHit2.setAttribute('class', 'corel-cp-hit');
        cpHit2.setAttribute('data-node-index', activeIdx);
        cpHit2.setAttribute('data-cp', '2');
        cpHit2.setAttribute('title', 'Alça Bézier de Saída (Arraste para ajustar curvatura)');
        this.canvas.transformLayer.appendChild(cpHit2);

        const cp2 = document.createElementNS(ns, 'circle');
        cp2.setAttribute('cx', selCmd.cp2x);
        cp2.setAttribute('cy', selCmd.cp2y);
        cp2.setAttribute('r', cpRadius);
        cp2.setAttribute('class', 'corel-node-cp');
        cp2.setAttribute('data-node-index', activeIdx);
        cp2.setAttribute('data-cp', '2');
        this.canvas.transformLayer.appendChild(cp2);
      }

      // Se o próximo comando for C, desenha sua alça saindo deste nó
      if (activeIdx + 1 < commands.length && commands[activeIdx + 1].type === 'C') {
        const nextCmd = commands[activeIdx + 1];
        const lineNext = document.createElementNS(ns, 'line');
        lineNext.setAttribute('x1', selCmd.x);
        lineNext.setAttribute('y1', selCmd.y);
        lineNext.setAttribute('x2', nextCmd.cp1x);
        lineNext.setAttribute('y2', nextCmd.cp1y);
        lineNext.setAttribute('class', 'corel-node-line');
        this.canvas.transformLayer.appendChild(lineNext);

        const cpHitNext = document.createElementNS(ns, 'circle');
        cpHitNext.setAttribute('cx', nextCmd.cp1x);
        cpHitNext.setAttribute('cy', nextCmd.cp1y);
        cpHitNext.setAttribute('r', cpHitRadius);
        cpHitNext.setAttribute('class', 'corel-cp-hit');
        cpHitNext.setAttribute('data-node-index', activeIdx + 1);
        cpHitNext.setAttribute('data-cp', '1');
        cpHitNext.setAttribute('title', 'Alça Bézier do Próximo Segmento');
        this.canvas.transformLayer.appendChild(cpHitNext);

        const cpNext = document.createElementNS(ns, 'circle');
        cpNext.setAttribute('cx', nextCmd.cp1x);
        cpNext.setAttribute('cy', nextCmd.cp1y);
        cpNext.setAttribute('r', cpRadius);
        cpNext.setAttribute('class', 'corel-node-cp');
        cpNext.setAttribute('data-node-index', activeIdx + 1);
        cpNext.setAttribute('data-cp', '1');
        this.canvas.transformLayer.appendChild(cpNext);
      }
    }

    // 3. DESENHAR OS NÓS COMO QUADRADOS
    const step = commands.length > 500 ? Math.ceil(commands.length / 500) : 1;

    for (let idx = 0; idx < commands.length; idx += step) {
      const c = commands[idx];
      if (c.type === 'Z' || c.x === undefined || c.y === undefined) continue;

      const isNodeSelected = (this.nodeState.selectedNodeIndices && this.nodeState.selectedNodeIndices.includes(idx)) || (idx === selNodeIdx);

      // Hit-box generoso e transparente
      const hit = document.createElementNS(ns, 'rect');
      hit.setAttribute('x', c.x - hitHalf);
      hit.setAttribute('y', c.y - hitHalf);
      hit.setAttribute('width', hitSize);
      hit.setAttribute('height', hitSize);
      hit.setAttribute('class', 'corel-node-hit');
      hit.setAttribute('data-node-index', idx);
      this.canvas.transformLayer.appendChild(hit);

      // Nó visual fino e preciso
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', c.x - half);
      rect.setAttribute('y', c.y - half);
      rect.setAttribute('width', handleSize);
      rect.setAttribute('height', handleSize);
      rect.setAttribute('class', `corel-node-handle ${isNodeSelected ? 'selected' : ''}`);
      rect.setAttribute('data-node-index', idx);
      rect.setAttribute('title', `Nó ${idx + 1} (${c.type === 'C' ? 'Curva Bézier' : 'Canto/Reta'}) [${Math.round(c.x)}, ${Math.round(c.y)}]`);
      this.canvas.transformLayer.appendChild(rect);
    }
  }

  selectNode(index, addToSelection = false) {
    if (!this.nodeState.selectedNodeIndices) {
      this.nodeState.selectedNodeIndices = [];
    }

    if (addToSelection) {
      if (this.nodeState.selectedNodeIndices.includes(index)) {
        this.nodeState.selectedNodeIndices = this.nodeState.selectedNodeIndices.filter(i => i !== index);
      } else {
        this.nodeState.selectedNodeIndices.push(index);
      }
      this.nodeState.selectedNodeIndex = this.nodeState.selectedNodeIndices.length > 0
        ? this.nodeState.selectedNodeIndices[this.nodeState.selectedNodeIndices.length - 1]
        : -1;
    } else {
      this.nodeState.selectedNodeIndices = [index];
      this.nodeState.selectedNodeIndex = index;
    }

    const count = this.nodeState.selectedNodeIndices.length;
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      if (count === 1) {
        const cmd = this.nodeState.commands[index];
        statusTxt.textContent = `Nó ${index + 1} selecionado (${cmd ? (cmd.type === 'C' ? 'Curva Bézier' : 'Canto/Reta') : ''}) [X: ${Math.round(cmd?.x || 0)}, Y: ${Math.round(cmd?.y || 0)}].`;
      } else if (count === 2) {
        statusTxt.textContent = `2 Nós marcados! Clique em 'Juntar' (barra superior ou botão direito) para fechar o desenho e unir os nós.`;
      } else {
        statusTxt.textContent = `${count} nós selecionados.`;
      }
    }
  }

  deleteNode(index) {
    if (!this.nodeState.commands || this.nodeState.commands.length <= 2) return;
    const cmds = this.nodeState.commands;
    if (index < 0 || index >= cmds.length) return;

    const removed = cmds.splice(index, 1)[0];
    if (removed.type === 'M' && cmds.length > 0) {
      cmds[0].type = 'M';
      delete cmds[0].cp1x;
      delete cmds[0].cp1y;
      delete cmds[0].cp2x;
      delete cmds[0].cp2y;
    }

    this.nodeState.selectedNodeIndex = Math.min(index, cmds.length - 1);
    this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
    this.renderNodeOverlay();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `Nó excluído com sucesso! Restam ${cmds.length} nós.`;
  }

  addNodeAfterSelected() {
    const cmds = this.nodeState.commands;
    if (!cmds || cmds.length === 0) return;
    const selIdx = this.nodeState.selectedNodeIndex >= 0 ? this.nodeState.selectedNodeIndex : 0;
    const curr = cmds[selIdx];
    const nextIdx = (selIdx + 1) % cmds.length;
    const next = cmds[nextIdx];

    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;

    const newCmd = { type: 'L', x: midX, y: midY };
    cmds.splice(selIdx + 1, 0, newCmd);

    this.nodeState.selectedNodeIndex = selIdx + 1;
    this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
    this.renderNodeOverlay();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `Novo nó inserido com sucesso em (${Math.round(midX)}, ${Math.round(midY)})!`;
  }

  insertNodeAtSegment(segIdx, pt) {
    const cmds = this.nodeState.commands;
    if (!cmds || segIdx < 1 || segIdx >= cmds.length) return;
    const targetCmd = cmds[segIdx];
    let prev = null;
    for (let p = segIdx - 1; p >= 0; p--) {
      if (cmds[p].x !== undefined && cmds[p].y !== undefined) {
        prev = cmds[p];
        break;
      }
    }
    if (!prev) prev = { x: (targetCmd.x || 0) - 20, y: (targetCmd.y || 0) };

    const destX = targetCmd.x !== undefined ? targetCmd.x : cmds[0].x;
    const destY = targetCmd.y !== undefined ? targetCmd.y : cmds[0].y;

    if (targetCmd.type === 'C') {
      const newCmd1 = {
        type: 'C',
        cp1x: prev.x + (pt.x - prev.x) / 3,
        cp1y: prev.y + (pt.y - prev.y) / 3,
        cp2x: prev.x + (pt.x - prev.x) * 2 / 3,
        cp2y: prev.y + (pt.y - prev.y) * 2 / 3,
        x: pt.x,
        y: pt.y
      };
      targetCmd.cp1x = pt.x + (destX - pt.x) / 3;
      targetCmd.cp1y = pt.y + (destY - pt.y) / 3;
      targetCmd.cp2x = pt.x + (destX - pt.x) * 2 / 3;
      targetCmd.cp2y = pt.y + (destY - pt.y) * 2 / 3;
      cmds.splice(segIdx, 0, newCmd1);
    } else {
      cmds.splice(segIdx, 0, { type: 'L', x: pt.x, y: pt.y });
    }

    this.nodeState.selectedNodeIndex = segIdx;
    this.nodeState.selectedSegmentIndex = segIdx;
    if (this.nodeState.targetElement) {
      this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
    }
    this.renderNodeOverlay();
    this.saveState();
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `Nó adicionado com sucesso em (${Math.round(pt.x)}, ${Math.round(pt.y)})!`;
  }

  insertNodeAtPoint(pt) {
    const cmds = this.nodeState.commands;
    if (!cmds || cmds.length < 2) return;

    let closestIdx = -1;
    let closestDist = Infinity;

    for (let i = 1; i < cmds.length; i++) {
      const p1 = cmds[i - 1];
      const p2 = cmds[i];
      if (p1.x === undefined || p2.x === undefined) continue;

      const dist = this.perpendicularDistance(pt, p1, p2);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }

    if (closestIdx >= 1 && closestDist < 80) {
      this.insertNodeAtSegment(closestIdx, pt);
    }
  }

  smoothSelectedNode() {
    const selIdx = this.nodeState.selectedNodeIndex >= 0 ? this.nodeState.selectedNodeIndex : this.nodeState.selectedSegmentIndex;
    const cmds = this.nodeState.commands;
    if (selIdx < 0 || selIdx >= cmds.length) return;

    const node = cmds[selIdx];
    if (node.x === undefined || node.y === undefined) return;

    let prev = null;
    for (let p = selIdx - 1; p >= 0; p--) {
      if (cmds[p].x !== undefined && cmds[p].y !== undefined) {
        prev = cmds[p];
        break;
      }
    }
    let next = null;
    for (let n = selIdx + 1; n < cmds.length; n++) {
      if (cmds[n].x !== undefined && cmds[n].y !== undefined) {
        next = cmds[n];
        break;
      }
    }

    if (!prev && !next) return;

    if (node.type === 'L' && prev) {
      node.type = 'C';
      node.cp1x = prev.x + (node.x - prev.x) / 3;
      node.cp1y = prev.y + (node.y - prev.y) / 3;
      node.cp2x = prev.x + (node.x - prev.x) * 2 / 3;
      node.cp2y = prev.y + (node.y - prev.y) * 2 / 3;
    }

    if (next && next.type === 'L') {
      next.type = 'C';
      next.cp1x = node.x + (next.x - node.x) / 3;
      next.cp1y = node.y + (next.y - node.y) / 3;
      next.cp2x = node.x + (next.x - node.x) * 2 / 3;
      next.cp2y = node.y + (next.y - node.y) * 2 / 3;
    }

    let dx = 0, dy = 0;
    if (prev && next) {
      dx = next.x - prev.x;
      dy = next.y - prev.y;
    } else if (prev) {
      dx = node.x - prev.x;
      dy = node.y - prev.y;
    } else if (next) {
      dx = next.x - node.x;
      dy = next.y - node.y;
    }

    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;

    const d1 = prev ? Math.hypot(node.x - prev.x, node.y - prev.y) / 3 : 25;
    const d2 = next ? Math.hypot(next.x - node.x, next.y - node.y) / 3 : 25;

    if (node.type === 'C') {
      node.cp2x = node.x - ux * d1;
      node.cp2y = node.y - uy * d1;
    }
    if (next && next.type === 'C') {
      next.cp1x = node.x + ux * d2;
      next.cp1y = node.y + uy * d2;
    }

    if (this.nodeState.targetElement) {
      this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
    }
    this.renderNodeOverlay();
    this.saveState();
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `Nó ${selIdx + 1} suavizado com sucesso (Curva suave sem quinas)!`;
  }

  symmetricalSelectedNode() {
    const selIdx = this.nodeState.selectedNodeIndex >= 0 ? this.nodeState.selectedNodeIndex : this.nodeState.selectedSegmentIndex;
    const cmds = this.nodeState.commands;
    if (selIdx < 0 || selIdx >= cmds.length) return;

    this.smoothSelectedNode();

    const node = cmds[selIdx];
    let next = null;
    for (let n = selIdx + 1; n < cmds.length; n++) {
      if (cmds[n].x !== undefined && cmds[n].y !== undefined) {
        next = cmds[n];
        break;
      }
    }

    if (node.type === 'C' && next && next.type === 'C') {
      const d1 = Math.hypot(node.x - node.cp2x, node.y - node.cp2y);
      const d2 = Math.hypot(next.cp1x - node.x, next.cp1y - node.y);
      const avgD = (d1 + d2) / 2;

      const ux1 = (node.cp2x - node.x) / (d1 || 1);
      const uy1 = (node.cp2y - node.y) / (d1 || 1);

      node.cp2x = node.x + ux1 * avgD;
      node.cp2y = node.y + uy1 * avgD;

      next.cp1x = node.x - ux1 * avgD;
      next.cp1y = node.y - uy1 * avgD;

      if (this.nodeState.targetElement) {
        this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
      }
      this.renderNodeOverlay();
      this.saveState();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = `Nó ${selIdx + 1} definido como Simétrico (Alças alinhadas e com mesmo tamanho)!`;
    }
  }

  cuspSelectedNode() {
    const selIdx = this.nodeState.selectedNodeIndex >= 0 ? this.nodeState.selectedNodeIndex : this.nodeState.selectedSegmentIndex;
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = `Nó ${selIdx + 1} definido como Cúspide (Alças independentes para criar cantos vivos)!`;
  }

  combineSelectedCurves() {
    if (!this.selectedElements || this.selectedElements.length < 1) return null;

    const paths = [];
    for (const el of this.selectedElements) {
      if (el.tagName.toLowerCase() === 'image') continue;
      if (el.tagName.toLowerCase() !== 'path') {
        paths.push(this.convertElementToCurves(el));
      } else {
        paths.push(el);
      }
    }

    if (paths.length === 0) return null;
    if (paths.length === 1) {
      this.setupNodeEditing(paths[0]);
      this.setTool('shape');
      return paths[0];
    }

    const base = paths[0];
    let mergedD = base.getAttribute('d') || '';
    const stroke = base.getAttribute('stroke') || '#000000';
    const strokeWidth = base.getAttribute('stroke-width') || '2';

    for (let i = 1; i < paths.length; i++) {
      const other = paths[i];
      const otherD = other.getAttribute('d') || '';
      if (otherD) {
        mergedD += ' ' + otherD;
      }
      other.remove();
    }

    base.setAttribute('d', mergedD.trim());
    base.setAttribute('fill', 'none');
    base.setAttribute('stroke', stroke);
    base.setAttribute('stroke-width', strokeWidth);

    this.selectedElements = [base];
    this.setupNodeEditing(base);
    this.setTool('shape');
    this.renderNodeOverlay();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      statusTxt.textContent = 'Objetos combinados com sucesso! Todos os nós estão ativos para seleção e união.';
    }
    return base;
  }

  getSubpaths() {
    const cmds = this.nodeState.commands;
    if (!cmds || cmds.length === 0) return [];
    const subpaths = [];
    let cur = [];
    cmds.forEach((cmd, globalIdx) => {
      if (cmd.type === 'M' && cur.length > 0) {
        subpaths.push(cur);
        cur = [];
      }
      cur.push({ cmd, globalIdx });
    });
    if (cur.length > 0) subpaths.push(cur);
    return subpaths;
  }

  selectNodesInBox(x, y, w, h, isShift) {
    const cmds = this.nodeState.commands;
    if (!cmds || cmds.length === 0) return;

    const inBox = [];
    cmds.forEach((c, idx) => {
      if (c.x !== undefined && c.y !== undefined) {
        if (c.x >= x && c.x <= x + w && c.y >= y && c.y <= y + h) {
          inBox.push(idx);
        }
      }
    });

    if (isShift) {
      inBox.forEach(idx => {
        if (!this.nodeState.selectedNodeIndices.includes(idx)) {
          this.nodeState.selectedNodeIndices.push(idx);
        }
      });
    } else {
      this.nodeState.selectedNodeIndices = inBox;
    }

    this.nodeState.selectedNodeIndex = this.nodeState.selectedNodeIndices.length > 0
      ? this.nodeState.selectedNodeIndices[this.nodeState.selectedNodeIndices.length - 1]
      : -1;

    document.querySelectorAll('.corel-node-handle').forEach(el => {
      const idx = parseInt(el.dataset.nodeIndex, 10);
      el.classList.toggle('selected', this.nodeState.selectedNodeIndices.includes(idx));
    });

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      statusTxt.textContent = `${this.nodeState.selectedNodeIndices.length} nós selecionados com a caixa elástica. Clique em 'Juntar Nós' ou 'Fechar Objeto'.`;
    }
  }

  reverseSubpath(subpathCmds) {
    if (!subpathCmds || subpathCmds.length < 2) return subpathCmds;
    const reversed = [];
    const n = subpathCmds.length;
    const last = subpathCmds[n - 1];
    reversed.push({ type: 'M', x: last.x, y: last.y });

    for (let i = n - 1; i >= 1; i--) {
      const curr = subpathCmds[i];
      const prev = subpathCmds[i - 1];
      if (curr.type === 'C') {
        reversed.push({
          type: 'C',
          cp1x: curr.cp2x,
          cp1y: curr.cp2y,
          cp2x: curr.cp1x,
          cp2y: curr.cp1y,
          x: prev.x,
          y: prev.y
        });
      } else {
        reversed.push({
          type: 'L',
          x: prev.x,
          y: prev.y
        });
      }
    }
    return reversed;
  }

  joinSelectedNodes() {
    // 1. Se o usuário tem múltiplos objetos selecionados no canvas, combina-os primeiro
    if (this.selectedElements.length > 1) {
      this.combineSelectedCurves();
    }

    const cmds = this.nodeState.commands;
    if (!cmds || cmds.length < 2) return;

    const selIndices = (this.nodeState.selectedNodeIndices && this.nodeState.selectedNodeIndices.length > 0)
      ? [...this.nodeState.selectedNodeIndices]
      : (this.nodeState.selectedNodeIndex >= 0 ? [this.nodeState.selectedNodeIndex] : []);

    const subpaths = this.getSubpaths();
    if (subpaths.length === 0) return;

    // CASO A: O usuário selecionou 2 nós (do mesmo objeto ou de objetos/subpaths diferentes)
    if (selIndices.length === 2) {
      const idxA = Math.min(selIndices[0], selIndices[1]);
      const idxB = Math.max(selIndices[0], selIndices[1]);

      let subIdxA = -1, posA = -1;
      let subIdxB = -1, posB = -1;

      subpaths.forEach((sub, sIdx) => {
        sub.forEach((item, pIdx) => {
          if (item.globalIdx === idxA) { subIdxA = sIdx; posA = pIdx; }
          if (item.globalIdx === idxB) { subIdxB = sIdx; posB = pIdx; }
        });
      });

      // 1. Os dois nós são do MESMO subpath
      if (subIdxA === subIdxB && subIdxA !== -1) {
        const sub = subpaths[subIdxA];
        const isEndA = (posA === 0 || posA === sub.length - 1);
        const isEndB = (posB === 0 || posB === sub.length - 1);

        if (isEndA && isEndB && posA !== posB) {
          // São as duas pontas abertas do mesmo objeto -> FECHA O OBJETO!
          const lastItem = sub[sub.length - 1];
          if (lastItem.cmd.type !== 'Z') {
            cmds.splice(lastItem.globalIdx + 1, 0, { type: 'Z', x: sub[0].cmd.x, y: sub[0].cmd.y });
          }
          if (this.nodeState.targetElement) {
            this.nodeState.targetElement.setAttribute('fill', 'none');
          }
        } else {
          // Nós internos: funde os nós na média
          const cmdA = cmds[idxA];
          const cmdB = cmds[idxB];
          cmdA.x = (cmdA.x + cmdB.x) / 2;
          cmdA.y = (cmdA.y + cmdB.y) / 2;
          cmds.splice(idxB, 1);
          this.nodeState.selectedNodeIndices = [idxA];
          this.nodeState.selectedNodeIndex = idxA;
        }
      } else if (subIdxA !== -1 && subIdxB !== -1 && subIdxA !== subIdxB) {
        // 2. Os dois nós são de SUBPATHS / OBJETOS DIFERENTES!
        this.executeJoinBetweenSubpaths(subpaths, subIdxA, posA, subIdxB, posB);
        return;
      }
    } else {
      // CASO B: Menos de 2 nós selecionados, mas o usuário clicou "Juntar Nós"
      // Se há múltiplos subpaths: une os 2 subpaths mais próximos pelas pontas!
      if (subpaths.length >= 2) {
        this.autoJoinNearestSubpaths(subpaths);
        return;
      } else if (subpaths.length === 1) {
        // Objeto único aberto: FECHA O OBJETO conectando início e fim!
        const sub = subpaths[0];
        const last = sub[sub.length - 1].cmd;
        if (last.type !== 'Z') {
          cmds.push({ type: 'Z', x: sub[0].cmd.x, y: sub[0].cmd.y });
          if (this.nodeState.targetElement) {
            this.nodeState.targetElement.setAttribute('fill', 'none');
          }
        }
      }
    }

    if (this.nodeState.targetElement) {
      this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
    }
    this.renderNodeOverlay();
    this.saveState();
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = 'Nós unidos com sucesso! Objeto conectado.';
  }

  executeJoinBetweenSubpaths(subpaths, sIdx1, pos1, sIdx2, pos2) {
    let sub1Cmds = subpaths[sIdx1].map(item => ({ ...item.cmd }));
    let sub2Cmds = subpaths[sIdx2].map(item => ({ ...item.cmd }));

    const isStart1 = (pos1 === 0);
    const isStart2 = (pos2 === 0);

    if (isStart1) {
      sub1Cmds = this.reverseSubpath(sub1Cmds);
    }
    if (!isStart2) {
      sub2Cmds = this.reverseSubpath(sub2Cmds);
    }

    const end1 = sub1Cmds[sub1Cmds.length - 1];
    const start2 = sub2Cmds[0];

    const dist = Math.hypot(end1.x - start2.x, end1.y - start2.y);
    if (dist <= 12) {
      end1.x = (end1.x + start2.x) / 2;
      end1.y = (end1.y + start2.y) / 2;
      sub2Cmds.shift();
    } else {
      start2.type = 'L';
    }

    const mergedSub = sub1Cmds.concat(sub2Cmds);

    const newCommands = [];
    subpaths.forEach((sub, sIdx) => {
      if (sIdx === sIdx1) {
        mergedSub.forEach(c => newCommands.push(c));
      } else if (sIdx !== sIdx2) {
        sub.forEach(item => newCommands.push({ ...item.cmd }));
      }
    });

    this.nodeState.commands = newCommands;
    this.nodeState.selectedNodeIndices = [];
    this.nodeState.selectedNodeIndex = -1;

    if (this.nodeState.targetElement) {
      this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(newCommands));
      this.nodeState.targetElement.setAttribute('fill', 'none');
    }

    this.renderNodeOverlay();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      statusTxt.textContent = 'Dois objetos/linhas unidos com sucesso em um único traço contínuo!';
    }
  }

  autoJoinNearestSubpaths(subpaths) {
    if (subpaths.length < 2) return;
    let bestDist = Infinity;
    let bestS1 = 0, bestPos1 = 0;
    let bestS2 = 1, bestPos2 = 0;

    for (let s1 = 0; s1 < subpaths.length; s1++) {
      for (let s2 = s1 + 1; s2 < subpaths.length; s2++) {
        const sub1 = subpaths[s1];
        const sub2 = subpaths[s2];
        const pts1 = [ { pos: 0, pt: sub1[0].cmd }, { pos: sub1.length - 1, pt: sub1[sub1.length - 1].cmd } ];
        const pts2 = [ { pos: 0, pt: sub2[0].cmd }, { pos: sub2.length - 1, pt: sub2[sub2.length - 1].cmd } ];

        pts1.forEach(p1 => {
          pts2.forEach(p2 => {
            const d = Math.hypot(p1.pt.x - p2.pt.x, p1.pt.y - p2.pt.y);
            if (d < bestDist) {
              bestDist = d;
              bestS1 = s1; bestPos1 = p1.pos;
              bestS2 = s2; bestPos2 = p2.pos;
            }
          });
        });
      }
    }

    this.executeJoinBetweenSubpaths(subpaths, bestS1, bestPos1, bestS2, bestPos2);
  }

  closeSelectedCurve() {
    if (this.selectedElements.length > 1) {
      this.combineSelectedCurves();
    }

    const cmds = this.nodeState.commands;
    if (!cmds || cmds.length < 2) return;

    const subpaths = this.getSubpaths();
    if (subpaths.length === 0) return;

    if (subpaths.length >= 2) {
      this.autoJoinNearestSubpaths(subpaths);
      setTimeout(() => {
        this.closeSelectedCurve();
      }, 50);
      return;
    }

    const sub = subpaths[0];
    const last = sub[sub.length - 1].cmd;
    if (last.type !== 'Z') {
      const first = sub[0].cmd;
      cmds.push({ type: 'Z', x: first.x, y: first.y });
      if (this.nodeState.targetElement) {
        this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
        this.nodeState.targetElement.setAttribute('fill', 'none');
      }
      this.renderNodeOverlay();
      this.saveState();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'Objeto fechado com sucesso! Início e fim foram conectados com traço.';
    } else {
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'O objeto selecionado já é uma forma fechada.';
    }
  }

  breakSelectedCurveOrNode() {
    const cmds = this.nodeState.commands;
    if (!cmds || cmds.length === 0) return;

    let modified = false;
    // Se a curva tem Z no final, remove o Z (abre a curva)
    if (cmds[cmds.length - 1].type === 'Z') {
      cmds.pop();
      modified = true;
    }

    if (this.nodeState.targetElement) {
      this.nodeState.targetElement.setAttribute('fill', 'none');
      if (modified) {
        this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
      }
    }

    this.renderNodeOverlay();
    this.saveState();
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      statusTxt.textContent = modified 
        ? 'Curva aberta com sucesso! O fechamento foi desfeito e a linha voltou a ser aberta (fill: none).'
        : 'Curva já é aberta. Preenchimento de fundo removido.';
    }
  }

  removeFillFromSelected() {
    if (this.nodeState.targetElement) {
      this.nodeState.targetElement.setAttribute('fill', 'none');
      this.saveState();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'Preenchimento removido! Apenas o traço/linha de contorno está ativo.';
    } else if (this.selectedElements.length > 0) {
      this.selectedElements.forEach(el => el.setAttribute('fill', 'none'));
      this.saveState();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'Preenchimento removido dos objetos selecionados! Linha pura transparente.';
    }
  }

  startNewNodeLine() {
    this.clearSelection();
    this.nodeState.targetElement = null;
    this.nodeState.commands = [];
    this.nodeState.selectedNodeIndex = -1;
    this.nodeState.selectedNodeIndices = [];
    this.canvas.transformLayer.innerHTML = '';
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      statusTxt.textContent = 'Novo Traço Ativo — Clique na imagem ou prancheta para criar o 1º nó. Continue clicando para estender.';
    }
  }

  handleShapeDrawingClick(pt, e) {
    const ns = 'http://www.w3.org/2000/svg';
    const stroke = this.palette ? this.palette.currentStroke : '#000000';
    const strokeWidth = document.getElementById('sel-stroke-width')?.value || '2';
    const strokeColor = (stroke && stroke !== 'none') ? stroke : '#000000';
    const sWidth = (strokeWidth && strokeWidth !== '0') ? strokeWidth : '2';

    const target = this.nodeState.targetElement;
    const cmds = this.nodeState.commands;
    const isClosed = cmds && cmds.length > 0 && cmds[cmds.length - 1].type === 'Z';

    // Se já temos um caminho vetorial aberto sendo editado na ferramenta de nós:
    if (target && cmds && cmds.length > 0 && !isClosed) {
      const selIdx = this.nodeState.selectedNodeIndex;
      // Se o último nó (ou nenhum) está selecionado: adiciona nó no final da linha
      if (selIdx === cmds.length - 1 || selIdx === -1) {
        cmds.push({ type: 'L', x: pt.x, y: pt.y });
        target.setAttribute('d', this.commandsToPathD(cmds));
        target.setAttribute('fill', 'none');
        this.nodeState.selectedNodeIndex = cmds.length - 1;
        this.nodeState.selectedNodeIndices = [cmds.length - 1];
        this.nodeState.isDraggingNode = true;
        this.nodeState.nodeInitialPos = { x: pt.x, y: pt.y };
        this.startPointer = pt;
        this.renderNodeOverlay();
        this.saveState();
        const statusTxt = document.getElementById('status-selection-text');
        if (statusTxt) statusTxt.textContent = `Nó ${cmds.length} adicionado à linha! Arraste para mover ou curvar.`;
        return;
      } else if (selIdx === 0) {
        // Se o nó inicial está selecionado: adiciona nó no início da linha
        const prevFirst = { ...cmds[0] };
        prevFirst.type = 'L';
        cmds[0] = { type: 'M', x: pt.x, y: pt.y };
        cmds.splice(1, 0, prevFirst);
        target.setAttribute('d', this.commandsToPathD(cmds));
        target.setAttribute('fill', 'none');
        this.nodeState.selectedNodeIndex = 0;
        this.nodeState.selectedNodeIndices = [0];
        this.nodeState.isDraggingNode = true;
        this.nodeState.nodeInitialPos = { x: pt.x, y: pt.y };
        this.startPointer = pt;
        this.renderNodeOverlay();
        this.saveState();
        const statusTxt = document.getElementById('status-selection-text');
        if (statusTxt) statusTxt.textContent = 'Nó adicionado ao início da linha!';
        return;
      }
    }

    // Se não há linha aberta ativa, cria um novo traço vetorial puro com nós!
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', `M ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', strokeColor);
    path.setAttribute('stroke-width', sWidth);
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    this.canvas.objectsLayer.appendChild(path);

    this.selectElement(path);
    this.nodeState.targetElement = path;
    this.nodeState.imageTarget = null;
    this.nodeState.commands = [{ type: 'M', x: pt.x, y: pt.y }];
    this.nodeState.selectedNodeIndex = 0;
    this.nodeState.selectedNodeIndices = [0];
    this.nodeState.isDraggingNode = true;
    this.nodeState.nodeInitialPos = { x: pt.x, y: pt.y };
    this.startPointer = pt;

    this.renderNodeOverlay();
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      statusTxt.textContent = '1º Nó criado! Clique novamente na imagem para estender a linha de contorno.';
    }
  }

  convertSelectedSegmentToLine() {
    const selIdx = this.nodeState.selectedSegmentIndex >= 0 ? this.nodeState.selectedSegmentIndex : this.nodeState.selectedNodeIndex;
    const cmds = this.nodeState.commands;
    if (selIdx < 0 || selIdx >= cmds.length) return;

    const cmd = cmds[selIdx];
    if (cmd.type === 'C' || cmd.type === 'Q') {
      cmd.type = 'L';
      delete cmd.cp1x;
      delete cmd.cp1y;
      delete cmd.cp2x;
      delete cmd.cp2y;
      delete cmd.cpx;
      delete cmd.cpy;
      if (this.nodeState.targetElement) {
        this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
      }
      this.renderNodeOverlay();
      this.saveState();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = `Segmento ${selIdx} convertido em Linha Reta!`;
    }
  }

  convertSelectedSegmentToCurve() {
    const selIdx = this.nodeState.selectedSegmentIndex >= 0 ? this.nodeState.selectedSegmentIndex : this.nodeState.selectedNodeIndex;
    const cmds = this.nodeState.commands;
    if (selIdx < 0 || selIdx >= cmds.length) return;

    const cmd = cmds[selIdx];
    if (cmd.type === 'L' || cmd.type === 'Z') {
      let prev = null;
      for (let p = selIdx - 1; p >= 0; p--) {
        if (cmds[p].x !== undefined && cmds[p].y !== undefined) {
          prev = cmds[p];
          break;
        }
      }
      if (!prev) prev = { x: (cmd.x || 0) - 20, y: (cmd.y || 0) };

      const destX = cmd.x !== undefined ? cmd.x : cmds[0].x;
      const destY = cmd.y !== undefined ? cmd.y : cmds[0].y;

      cmd.type = 'C';
      cmd.cp1x = prev.x + (destX - prev.x) / 3;
      cmd.cp1y = prev.y + (destY - prev.y) / 3;
      cmd.cp2x = prev.x + (destX - prev.x) * 2 / 3;
      cmd.cp2y = prev.y + (destY - prev.y) * 2 / 3;
      cmd.x = destX;
      cmd.y = destY;

      if (this.nodeState.targetElement) {
        this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
      }
      this.renderNodeOverlay();
      this.saveState();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = `Segmento ${selIdx} convertido em Curva Suave (Bézier)! Arraste as alças ou a linha.`;
    }
  }

  convertSelectedToCurves() {
    if (this.selectedElements.length === 0) return;
    const el = this.selectedElements[0];

    // Se for uma imagem bitmap (foto/desenho):
    // No CorelDRAW, a imagem NUNCA é destruída ou decomposta em quadradinhos pretos.
    // O contorno/envelope ao redor da imagem é convertido em curvas Bézier, permitindo
    // curvar as bordas, adicionar nós e moldar o enquadramento livremente, mantendo 100% da arte intacta.
    if (el.tagName.toLowerCase() === 'image') {
      this.setupImageNodeShaping(el);
      const cmds = this.nodeState.commands;
      if (cmds && cmds.length > 0) {
        let prev = cmds[0];
        for (let i = 1; i < cmds.length; i++) {
          const cmd = cmds[i];
          if (cmd.type === 'L' || (cmd.type === 'Z' && cmd.x !== undefined)) {
            const destX = cmd.x !== undefined ? cmd.x : cmds[0].x;
            const destY = cmd.y !== undefined ? cmd.y : cmds[0].y;
            cmd.type = 'C';
            cmd.cp1x = prev.x + (destX - prev.x) / 3;
            cmd.cp1y = prev.y + (destY - prev.y) / 3;
            cmd.cp2x = prev.x + (destX - prev.x) * 2 / 3;
            cmd.cp2y = prev.y + (destY - prev.y) * 2 / 3;
            cmd.x = destX;
            cmd.y = destY;
          }
          if (cmd.x !== undefined && cmd.y !== undefined) {
            prev = cmd;
          }
        }
        if (this.nodeState.targetElement) {
          this.nodeState.targetElement.setAttribute('d', this.commandsToPathD(cmds));
        }
      }
      this.setTool('shape');
      this.renderNodeOverlay();
      this.saveState();
      const statusTxt = document.getElementById('status-selection-text');
      if (statusTxt) statusTxt.textContent = 'Envelope da imagem convertido em curvas Bézier! Arraste as linhas e nós para curvar as bordas sem alterar a imagem.';
      return;
    }

    // Para formas vetoriais regulares (retângulos, elipses, polígonos)
    this.convertElementToCurves(el);
    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = 'Objeto convertido em curvas com sucesso! Todos os nós estão liberados para edição (F10).';
    this.setTool('shape');
  }

  convertTextToCurves(textEl) {
    if (!textEl || textEl.tagName.toLowerCase() !== 'text') return null;

    const str = textEl.textContent || '';
    if (!str.trim()) return null;

    const b = this.getElementBBox(textEl);
    if (!b || b.width <= 0 || b.height <= 0) return null;

    const fontSize = parseFloat(textEl.getAttribute('font-size') || 36);
    const fontFamily = textEl.getAttribute('font-family') || 'Arial';
    const fill = textEl.getAttribute('fill') || '#000000';
    const stroke = textEl.getAttribute('stroke') || 'none';
    const strokeWidth = textEl.getAttribute('stroke-width') || '1';

    // Canvas de renderização offscreen em alta fidelidade (3x de escala para curvas super suaves)
    const scale = 3;
    const pad = 30;
    const textCanvas = document.createElement('canvas');
    const w = Math.max(60, Math.ceil((b.width + pad * 2) * scale));
    const h = Math.max(60, Math.ceil((b.height + pad * 2) * scale));
    textCanvas.width = w;
    textCanvas.height = h;

    const ctx = textCanvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#000000';
    ctx.font = `${fontSize}px "${fontFamily}", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(str, (b.width + pad * 2) / 2, (b.height + pad * 2) / 2);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    const isSolid = (x, y) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return false;
      return data[(y * w + x) * 4 + 3] > 70;
    };

    const visited = new Uint8Array(w * h);
    let pathD = '';
    const originX = b.x - pad;
    const originY = b.y - pad;

    // Rastrear bordas dos glifos
    for (let y = 1; y < h - 1; y += 2) {
      for (let x = 1; x < w - 1; x += 2) {
        const p = y * w + x;
        if (visited[p]) continue;

        if (isSolid(x, y) && (!isSolid(x - 1, y) || !isSolid(x, y - 1) || !isSolid(x + 1, y) || !isSolid(x, y + 1))) {
          const contourPts = [];
          let cx = x, cy = y;
          let dir = 0;
          const dirs = [
            { dx: 1, dy: 0 },
            { dx: 0, dy: 1 },
            { dx: -1, dy: 0 },
            { dx: 0, dy: -1 }
          ];

          let steps = 0;
          const maxSteps = 15000;

          while (steps < maxSteps) {
            visited[cy * w + cx] = 1;
            contourPts.push({
              x: originX + (cx / scale),
              y: originY + (cy / scale)
            });

            let foundNext = false;
            for (let d = 0; d < 4; d++) {
              const checkDir = (dir + 3 + d) % 4;
              const nx = cx + dirs[checkDir].dx;
              const ny = cy + dirs[checkDir].dy;
              if (isSolid(nx, ny)) {
                cx = nx;
                cy = ny;
                dir = checkDir;
                foundNext = true;
                break;
              }
            }

            if (!foundNext || (cx === x && cy === y && steps > 3)) break;
            steps++;
          }

          if (contourPts.length >= 6) {
            const simplified = this.simplifyPolyline(contourPts, 0.9);
            if (simplified.length >= 3) {
              pathD += `M ${simplified[0].x.toFixed(1)} ${simplified[0].y.toFixed(1)} `;
              for (let k = 1; k < simplified.length; k++) {
                pathD += `L ${simplified[k].x.toFixed(1)} ${simplified[k].y.toFixed(1)} `;
              }
              pathD += 'Z ';
            }
          }
        }
      }
    }

    if (!pathD.trim()) return textEl;

    const ns = 'http://www.w3.org/2000/svg';
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', pathD.trim());
    path.setAttribute('fill', fill);
    path.setAttribute('fill-rule', 'evenodd');
    if (stroke && stroke !== 'none') path.setAttribute('stroke', stroke);
    if (strokeWidth) path.setAttribute('stroke-width', strokeWidth);
    if (textEl.getAttribute('opacity')) path.setAttribute('opacity', textEl.getAttribute('opacity'));
    if (textEl.getAttribute('transform')) path.setAttribute('transform', textEl.getAttribute('transform'));

    textEl.parentNode.replaceChild(path, textEl);
    this.selectElement(path);
    this.setupNodeEditing(path);
    this.setTool('shape');
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) statusTxt.textContent = 'Texto convertido em curvas com sucesso! Todos os nós estão liberados para edição (F10).';

    return path;
  }

  convertElementToCurves(el) {
    if (!el || el.tagName.toLowerCase() === 'path') {
      if (el) {
        this.selectElement(el);
        this.setupNodeEditing(el);
      }
      return el;
    }

    const tag = el.tagName.toLowerCase();
    if (tag === 'text') {
      return this.convertTextToCurves(el);
    }

    let d = '';

    if (tag === 'rect') {
      const x = parseFloat(el.getAttribute('x') || 0);
      const y = parseFloat(el.getAttribute('y') || 0);
      const w = parseFloat(el.getAttribute('width') || 0);
      const h = parseFloat(el.getAttribute('height') || 0);
      d = `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
    } else if (tag === 'circle' || tag === 'ellipse') {
      const cx = parseFloat(el.getAttribute('cx') || 0);
      const cy = parseFloat(el.getAttribute('cy') || 0);
      const rx = parseFloat(el.getAttribute('rx') || el.getAttribute('r') || 0);
      const ry = parseFloat(el.getAttribute('ry') || el.getAttribute('r') || 0);
      const k = 0.5522847498307936;
      const ox = rx * k;
      const oy = ry * k;
      d = `M ${cx - rx} ${cy} ` +
        `C ${cx - rx} ${cy - oy} ${cx - ox} ${cy - ry} ${cx} ${cy - ry} ` +
        `C ${cx + ox} ${cy - ry} ${cx + rx} ${cy - oy} ${cx + rx} ${cy} ` +
        `C ${cx + rx} ${cy + oy} ${cx + ox} ${cy + ry} ${cx} ${cy + ry} ` +
        `C ${cx - ox} ${cy + ry} ${cx - rx} ${cy - oy} ${cx - rx} ${cy} Z`;
    } else if (tag === 'polygon' || tag === 'polyline') {
      const pts = (el.getAttribute('points') || '').trim().split(/[\s,]+/);
      if (pts.length >= 4) {
        d = `M ${pts[0]} ${pts[1]} `;
        for (let i = 2; i < pts.length; i += 2) {
          if (pts[i] !== undefined && pts[i + 1] !== undefined) {
            d += `L ${pts[i]} ${pts[i + 1]} `;
          }
        }
        if (tag === 'polygon') d += 'Z';
      }
    } else if (tag === 'line') {
      const x1 = el.getAttribute('x1') || 0;
      const y1 = el.getAttribute('y1') || 0;
      const x2 = el.getAttribute('x2') || 0;
      const y2 = el.getAttribute('y2') || 0;
      d = `M ${x1} ${y1} L ${x2} ${y2}`;
    }

    if (!d) return el;

    const ns = 'http://www.w3.org/2000/svg';
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d.trim());
    if (el.getAttribute('fill')) path.setAttribute('fill', el.getAttribute('fill'));
    if (el.getAttribute('stroke')) path.setAttribute('stroke', el.getAttribute('stroke'));
    if (el.getAttribute('stroke-width')) path.setAttribute('stroke-width', el.getAttribute('stroke-width'));
    if (el.getAttribute('opacity')) path.setAttribute('opacity', el.getAttribute('opacity'));
    if (el.getAttribute('transform')) path.setAttribute('transform', el.getAttribute('transform'));

    el.parentNode.replaceChild(path, el);
    this.selectElement(path);
    this.setupNodeEditing(path);
    this.saveState();
    return path;
  }

  parsePathD(d) {
    if (!d) return [];
    const regex = /([a-df-z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?)/gi;
    const tokens = d.match(regex);
    if (!tokens) return [];

    const commands = [];
    let curX = 0, curY = 0;
    let startX = 0, startY = 0;
    let lastCpX = 0, lastCpY = 0;
    let i = 0;
    let currentCmd = null;

    while (i < tokens.length) {
      const token = tokens[i];
      if (/^[a-df-z]$/i.test(token)) {
        currentCmd = token;
        i++;
      }
      if (!currentCmd) {
        i++;
        continue;
      }

      const isRel = currentCmd === currentCmd.toLowerCase();
      const type = currentCmd.toUpperCase();

      if (type === 'M') {
        const x = parseFloat(tokens[i++]);
        const y = parseFloat(tokens[i++]);
        curX = isRel ? curX + x : x;
        curY = isRel ? curY + y : y;
        startX = curX;
        startY = curY;
        lastCpX = curX;
        lastCpY = curY;
        commands.push({ type: 'M', x: curX, y: curY });
        currentCmd = isRel ? 'l' : 'L';
      } else if (type === 'L') {
        const x = parseFloat(tokens[i++]);
        const y = parseFloat(tokens[i++]);
        curX = isRel ? curX + x : x;
        curY = isRel ? curY + y : y;
        lastCpX = curX;
        lastCpY = curY;
        commands.push({ type: 'L', x: curX, y: curY });
      } else if (type === 'H') {
        const x = parseFloat(tokens[i++]);
        curX = isRel ? curX + x : x;
        lastCpX = curX;
        commands.push({ type: 'L', x: curX, y: curY });
      } else if (type === 'V') {
        const y = parseFloat(tokens[i++]);
        curY = isRel ? curY + y : y;
        lastCpY = curY;
        commands.push({ type: 'L', x: curX, y: curY });
      } else if (type === 'C') {
        const x1 = parseFloat(tokens[i++]);
        const y1 = parseFloat(tokens[i++]);
        const x2 = parseFloat(tokens[i++]);
        const y2 = parseFloat(tokens[i++]);
        const x = parseFloat(tokens[i++]);
        const y = parseFloat(tokens[i++]);
        const cp1x = isRel ? curX + x1 : x1;
        const cp1y = isRel ? curY + y1 : y1;
        const cp2x = isRel ? curX + x2 : x2;
        const cp2y = isRel ? curY + y2 : y2;
        curX = isRel ? curX + x : x;
        curY = isRel ? curY + y : y;
        lastCpX = cp2x;
        lastCpY = cp2y;
        commands.push({ type: 'C', cp1x, cp1y, cp2x, cp2y, x: curX, y: curY });
      } else if (type === 'S') {
        const x2 = parseFloat(tokens[i++]);
        const y2 = parseFloat(tokens[i++]);
        const x = parseFloat(tokens[i++]);
        const y = parseFloat(tokens[i++]);
        const cp1x = 2 * curX - lastCpX;
        const cp1y = 2 * curY - lastCpY;
        const cp2x = isRel ? curX + x2 : x2;
        const cp2y = isRel ? curY + y2 : y2;
        curX = isRel ? curX + x : x;
        curY = isRel ? curY + y : y;
        lastCpX = cp2x;
        lastCpY = cp2y;
        commands.push({ type: 'C', cp1x, cp1y, cp2x, cp2y, x: curX, y: curY });
      } else if (type === 'Q') {
        const x1 = parseFloat(tokens[i++]);
        const y1 = parseFloat(tokens[i++]);
        const x = parseFloat(tokens[i++]);
        const y = parseFloat(tokens[i++]);
        const cpx = isRel ? curX + x1 : x1;
        const cpy = isRel ? curY + y1 : y1;
        curX = isRel ? curX + x : x;
        curY = isRel ? curY + y : y;
        lastCpX = cpx;
        lastCpY = cpy;
        commands.push({ type: 'Q', cpx, cpy, x: curX, y: curY });
      } else if (type === 'Z') {
        commands.push({ type: 'Z', x: startX, y: startY });
        curX = startX;
        curY = startY;
        lastCpX = curX;
        lastCpY = curY;
        currentCmd = null;
      } else {
        i++;
      }
    }
    return commands;
  }

  commandsToPathD(commands) {
    if (!commands || commands.length === 0) return '';
    return commands.map(c => {
      if (c.type === 'M') return `M ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
      if (c.type === 'L') return `L ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
      if (c.type === 'C') return `C ${c.cp1x.toFixed(2)} ${c.cp1y.toFixed(2)} ${c.cp2x.toFixed(2)} ${c.cp2y.toFixed(2)} ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
      if (c.type === 'Q') return `Q ${c.cpx.toFixed(2)} ${c.cpy.toFixed(2)} ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
      if (c.type === 'Z') return 'Z';
      return '';
    }).join(' ');
  }

  // ============================================================
  // FERRAMENTA RÉGUA / MEDIÇÃO REAL EM CENTÍMETROS (MEASURE TOOL)
  // ============================================================
  bindMeasurePropertyBar() {
    document.getElementById('btn-measure-add-to-canvas')?.addEventListener('click', () => {
      this.addMeasureToDrawing();
    });
    document.getElementById('btn-measure-clear')?.addEventListener('click', () => {
      this.clearMeasure();
    });
  }

  handleMeasureMouseDown(pt, e) {
    // 1. Se já temos uma régua fixa na tela e o usuário clicou em uma das alças para micro-ajuste fino:
    if (!this.measureState.isMeasuring && this.measureState.isActive && e.target && e.target.classList && e.target.classList.contains('corel-measure-handle')) {
      const handle = e.target.dataset.handle;
      if (handle === 'start' || handle === 'end') {
        this.measureState.isDraggingHandle = true;
        this.measureState.activeHandle = handle;
        e.stopPropagation();
        return;
      }
    }

    // 2. Se estávamos no modo de 2 toques e este é o SEGUNDO TOQUE:
    if (this.measureState.isMeasuring && this.measureState.startPt) {
      let finalPt = pt;
      if (e.shiftKey) {
        finalPt = this.applyOrthogonalSnap(this.measureState.startPt, pt);
      }
      this.measureState.endPt = finalPt;
      // TRAVA E FIXA A RÉGUA NA TELA!
      this.measureState.isMeasuring = false;
      this.measureState.isActive = true;
      this.renderMeasureOverlay();
      this.updateMeasurePropertyBar();
      e.stopPropagation();
      return;
    }

    // 3. PRIMEIRO TOQUE: Inicia uma nova medição no ponto clicado
    this.measureState.isActive = true;
    this.measureState.isMeasuring = true;
    this.measureState.startPt = pt;
    this.measureState.endPt = pt;
    this.measureState.activeHandle = null;
    this.measureState.isDraggingHandle = false;

    this.renderMeasureOverlay();
    this.updateMeasurePropertyBar();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      statusTxt.textContent = 'Ferramenta Régua (M) — 1º Toque fixado. Mova a caneta e dê o 2º toque no ponto final para travar a medição (ou segure Shift para travar reto).';
    }
  }

  handleMeasureMouseMove(pt, e) {
    if (!this.measureState.isActive) return;

    if (this.measureState.isDraggingHandle) {
      if (this.measureState.activeHandle === 'start') {
        let p = pt;
        if (e.shiftKey && this.measureState.endPt) {
          p = this.applyOrthogonalSnap(this.measureState.endPt, pt);
        }
        this.measureState.startPt = p;
      } else if (this.measureState.activeHandle === 'end') {
        let p = pt;
        if (e.shiftKey && this.measureState.startPt) {
          p = this.applyOrthogonalSnap(this.measureState.startPt, pt);
        }
        this.measureState.endPt = p;
      }
      this.renderMeasureOverlay();
      this.updateMeasurePropertyBar();
      return;
    }

    if (this.measureState.isMeasuring && this.measureState.startPt) {
      let p = pt;
      if (e.shiftKey) {
        p = this.applyOrthogonalSnap(this.measureState.startPt, pt);
      }
      this.measureState.endPt = p;
      this.renderMeasureOverlay();
      this.updateMeasurePropertyBar();
    }
  }

  handleMeasureMouseUp(pt, e) {
    if (this.measureState.isDraggingHandle) {
      this.measureState.isDraggingHandle = false;
      this.measureState.activeHandle = null;
      this.renderMeasureOverlay();
      this.updateMeasurePropertyBar();
      return;
    }

    // Se o usuário fez clique-e-arrasta (segurou o botão, arrastou mais de 8px e soltou):
    if (this.measureState.isMeasuring && this.measureState.startPt && this.measureState.endPt) {
      const dist = Math.hypot(
        this.measureState.endPt.x - this.measureState.startPt.x,
        this.measureState.endPt.y - this.measureState.startPt.y
      );

      // Se arrastou mais de 8px e soltou, fixa imediatamente!
      if (dist >= 8) {
        this.measureState.isMeasuring = false;
        this.measureState.isActive = true;
        this.renderMeasureOverlay();
        this.updateMeasurePropertyBar();
      }
      // Se foi menos de 8px (apenas um clique curto para marcar o ponto inicial), mantém isMeasuring = true
      // aguardando o 2º clique para fixar!
    }
  }

  applyOrthogonalSnap(basePt, targetPt) {
    const dx = targetPt.x - basePt.x;
    const dy = targetPt.y - basePt.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return targetPt;

    const angleDeg = Math.atan2(dy, dx) * (180 / Math.PI);
    const snapDeg = Math.round(angleDeg / 45) * 45;
    const snapRad = snapDeg * (Math.PI / 180);

    return {
      x: basePt.x + dist * Math.cos(snapRad),
      y: basePt.y + dist * Math.sin(snapRad)
    };
  }

  clearMeasure() {
    this.measureState = {
      isActive: false,
      isMeasuring: false,
      startPt: null,
      endPt: null,
      activeHandle: null,
      isDraggingHandle: false
    };

    if (this.canvas && this.canvas.measureLayer) {
      this.canvas.measureLayer.innerHTML = '';
    }

    const pLen = document.getElementById('measure-prop-length');
    if (pLen) pLen.textContent = '0.00 cm';
    const pMM = document.getElementById('measure-prop-mm');
    if (pMM) pMM.textContent = '(0.0 mm)';
    const pDims = document.getElementById('measure-prop-dims');
    if (pDims) pDims.textContent = 'L: 0.00 cm | A: 0.00 cm';

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt && this.currentTool === 'measure') {
      statusTxt.textContent = 'Ferramenta Régua (M) — 1º Toque: Clique onde a medição começa.';
    }
  }

  updateMeasurePropertyBar() {
    if (!this.measureState.startPt || !this.measureState.endPt) return;

    const p1 = this.measureState.startPt;
    const p2 = this.measureState.endPt;
    const distPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const mmRatio = this.canvas.MM_TO_PX || 3.779528;
    const distMM = distPx / mmRatio;
    const distCM = distMM / 10;
    const dxCM = Math.abs(p2.x - p1.x) / mmRatio / 10;
    const dyCM = Math.abs(p2.y - p1.y) / mmRatio / 10;
    const angleDeg = Math.round(Math.atan2(p2.y - p1.y, p2.x - p1.x) * (180 / Math.PI));

    const pLen = document.getElementById('measure-prop-length');
    if (pLen) pLen.textContent = `${distCM.toFixed(2)} cm`;
    const pMM = document.getElementById('measure-prop-mm');
    if (pMM) pMM.textContent = `(${distMM.toFixed(1)} mm)`;
    const pDims = document.getElementById('measure-prop-dims');
    if (pDims) pDims.textContent = `L: ${dxCM.toFixed(2)} cm | A: ${dyCM.toFixed(2)} cm | Ângulo: ${angleDeg}°`;

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt && this.currentTool === 'measure') {
      if (this.measureState.isMeasuring) {
        statusTxt.textContent = `Medindo: ${distCM.toFixed(2)} cm (${distMM.toFixed(1)} mm) — Dê o 2º toque para travar a medição (Segure Shift para travar reto).`;
      } else {
        statusTxt.textContent = `Medição Fixada: ${distCM.toFixed(2)} cm (${distMM.toFixed(1)} mm) — L: ${dxCM.toFixed(2)} cm | A: ${dyCM.toFixed(2)} cm. Clique para nova medição ou Esc para limpar.`;
      }
    }
  }

  renderMeasureOverlay() {
    const layer = this.canvas.measureLayer;
    if (!layer) return;

    if (!this.measureState.isActive || !this.measureState.startPt || !this.measureState.endPt) {
      layer.innerHTML = '';
      return;
    }

    const p1 = this.measureState.startPt;
    const p2 = this.measureState.endPt;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 1) {
      layer.innerHTML = '';
      return;
    }

    const mmRatio = this.canvas.MM_TO_PX || 3.779528;
    const distMM = dist / mmRatio;
    const distCM = distMM / 10;
    const dxCM = Math.abs(dx) / mmRatio / 10;
    const dyCM = Math.abs(dy) / mmRatio / 10;

    // Vetores unitários
    const ux = dx / dist;
    const uy = dy / dist;
    const vx = -uy;
    const vy = ux;

    // Linhas de chamada / marcas perpendiculares nas pontas
    const tickLen = 14;
    const t1a = { x: p1.x + vx * tickLen, y: p1.y + vy * tickLen };
    const t1b = { x: p1.x - vx * tickLen, y: p1.y - vy * tickLen };
    const t2a = { x: p2.x + vx * tickLen, y: p2.y + vy * tickLen };
    const t2b = { x: p2.x - vx * tickLen, y: p2.y - vy * tickLen };

    // Setas nas extremidades
    const arrowLen = Math.min(12, dist / 3);
    const arrowSpread = arrowLen * 0.45;

    const a1a = { x: p1.x + ux * arrowLen + vx * arrowSpread, y: p1.y + uy * arrowLen + vy * arrowSpread };
    const a1b = { x: p1.x + ux * arrowLen - vx * arrowSpread, y: p1.y + uy * arrowLen - vy * arrowSpread };
    const a2a = { x: p2.x - ux * arrowLen + vx * arrowSpread, y: p2.y - uy * arrowLen + vy * arrowSpread };
    const a2b = { x: p2.x - ux * arrowLen - vx * arrowSpread, y: p2.y - uy * arrowLen - vy * arrowSpread };

    // Ponto médio para a placa de medição
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const badgeOffset = 26;
    const bx = mx + vx * badgeOffset;
    const by = my + vy * badgeOffset;

    const badgeW = 130;
    const badgeH = 38;

    const ns = 'http://www.w3.org/2000/svg';
    const g = document.createElementNS(ns, 'g');
    g.style.pointerEvents = this.measureState.isMeasuring ? 'none' : 'auto';

    // Linhas de fundo escuro para alto contraste sobre qualquer arte
    const bgLinesPath = `M ${t1a.x.toFixed(1)} ${t1a.y.toFixed(1)} L ${t1b.x.toFixed(1)} ${t1b.y.toFixed(1)} ` +
                        `M ${t2a.x.toFixed(1)} ${t2a.y.toFixed(1)} L ${t2b.x.toFixed(1)} ${t2b.y.toFixed(1)} ` +
                        `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} ` +
                        `M ${a1a.x.toFixed(1)} ${a1a.y.toFixed(1)} L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${a1b.x.toFixed(1)} ${a1b.y.toFixed(1)} ` +
                        `M ${a2a.x.toFixed(1)} ${a2a.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} L ${a2b.x.toFixed(1)} ${a2b.y.toFixed(1)}`;

    const pathBg = document.createElementNS(ns, 'path');
    pathBg.setAttribute('d', bgLinesPath);
    pathBg.setAttribute('class', 'corel-measure-line-bg');
    pathBg.style.pointerEvents = 'none';
    g.appendChild(pathBg);

    // Linhas neon de medição
    const pathFg = document.createElementNS(ns, 'path');
    pathFg.setAttribute('d', bgLinesPath);
    pathFg.setAttribute('class', 'corel-measure-line');
    pathFg.style.pointerEvents = 'none';
    g.appendChild(pathFg);

    // Linha conectora suave entre o meio e o badge
    const linkLine = document.createElementNS(ns, 'line');
    linkLine.setAttribute('x1', mx.toFixed(1));
    linkLine.setAttribute('y1', my.toFixed(1));
    linkLine.setAttribute('x2', bx.toFixed(1));
    linkLine.setAttribute('y2', by.toFixed(1));
    linkLine.setAttribute('stroke', 'rgba(0, 229, 255, 0.5)');
    linkLine.setAttribute('stroke-width', '1');
    linkLine.setAttribute('stroke-dasharray', '2,2');
    linkLine.style.pointerEvents = 'none';
    g.appendChild(linkLine);

    // Placa Flutuante / Badge
    const badgeG = document.createElementNS(ns, 'g');
    badgeG.setAttribute('transform', `translate(${bx.toFixed(1)}, ${by.toFixed(1)})`);
    badgeG.style.pointerEvents = 'none';

    const badgeRect = document.createElementNS(ns, 'rect');
    badgeRect.setAttribute('x', (-badgeW / 2).toFixed(1));
    badgeRect.setAttribute('y', (-badgeH / 2).toFixed(1));
    badgeRect.setAttribute('width', badgeW.toFixed(1));
    badgeRect.setAttribute('height', badgeH.toFixed(1));
    badgeRect.setAttribute('class', 'corel-measure-badge-bg');
    badgeG.appendChild(badgeRect);

    const textMain = document.createElementNS(ns, 'text');
    textMain.setAttribute('x', '0');
    textMain.setAttribute('y', '-2');
    textMain.setAttribute('class', 'corel-measure-badge-text-primary');
    textMain.textContent = `${distCM.toFixed(2)} cm`;
    badgeG.appendChild(textMain);

    const textSec = document.createElementNS(ns, 'text');
    textSec.setAttribute('x', '0');
    textSec.setAttribute('y', '12');
    textSec.setAttribute('class', 'corel-measure-badge-text-secondary');
    textSec.textContent = `${distMM.toFixed(1)} mm  |  L:${dxCM.toFixed(1)} A:${dyCM.toFixed(1)}`;
    badgeG.appendChild(textSec);

    g.appendChild(badgeG);

    // IMPORTANTE: Alças interativas nas pontas SÓ APARECEM quando a medição já estiver FIXA (não durante a medição ativa)!
    if (!this.measureState.isMeasuring) {
      const handleA = document.createElementNS(ns, 'circle');
      handleA.setAttribute('cx', p1.x.toFixed(1));
      handleA.setAttribute('cy', p1.y.toFixed(1));
      handleA.setAttribute('r', '6');
      handleA.setAttribute('class', 'corel-measure-handle');
      handleA.dataset.handle = 'start';
      g.appendChild(handleA);

      const handleB = document.createElementNS(ns, 'circle');
      handleB.setAttribute('cx', p2.x.toFixed(1));
      handleB.setAttribute('cy', p2.y.toFixed(1));
      handleB.setAttribute('r', '6');
      handleB.setAttribute('class', 'corel-measure-handle');
      handleB.dataset.handle = 'end';
      g.appendChild(handleB);
    }

    layer.innerHTML = '';
    layer.appendChild(g);
  }

  addMeasureToDrawing() {
    if (!this.measureState.isActive || !this.measureState.startPt || !this.measureState.endPt) return;

    const p1 = this.measureState.startPt;
    const p2 = this.measureState.endPt;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return;

    const mmRatio = this.canvas.MM_TO_PX || 3.779528;
    const distMM = dist / mmRatio;
    const distCM = distMM / 10;
    const labelCM = `${distCM.toFixed(2)} cm`;

    const ux = dx / dist;
    const uy = dy / dist;
    const vx = -uy;
    const vy = ux;

    const tickLen = 14;
    const t1a = { x: p1.x + vx * tickLen, y: p1.y + vy * tickLen };
    const t1b = { x: p1.x - vx * tickLen, y: p1.y - vy * tickLen };
    const t2a = { x: p2.x + vx * tickLen, y: p2.y + vy * tickLen };
    const t2b = { x: p2.x - vx * tickLen, y: p2.y - vy * tickLen };

    const arrowLen = Math.min(10, dist / 3);
    const arrowSpread = arrowLen * 0.4;
    const a1a = { x: p1.x + ux * arrowLen + vx * arrowSpread, y: p1.y + uy * arrowLen + vy * arrowSpread };
    const a1b = { x: p1.x + ux * arrowLen - vx * arrowSpread, y: p1.y + uy * arrowLen - vy * arrowSpread };
    const a2a = { x: p2.x - ux * arrowLen + vx * arrowSpread, y: p2.y - uy * arrowLen + vy * arrowSpread };
    const a2b = { x: p2.x - ux * arrowLen - vx * arrowSpread, y: p2.y - uy * arrowLen - vy * arrowSpread };

    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const textOffset = 18;
    const tx = mx + vx * textOffset;
    const ty = my + vy * textOffset;

    const ns = 'http://www.w3.org/2000/svg';
    const group = document.createElementNS(ns, 'g');
    group.setAttribute('class', 'dimension-annotation-object');
    group.setAttribute('data-name', `Cota (${labelCM})`);

    // Caminho da linha e cotas
    const dPath = `M ${t1a.x.toFixed(1)} ${t1a.y.toFixed(1)} L ${t1b.x.toFixed(1)} ${t1b.y.toFixed(1)} ` +
                  `M ${t2a.x.toFixed(1)} ${t2a.y.toFixed(1)} L ${t2b.x.toFixed(1)} ${t2b.y.toFixed(1)} ` +
                  `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} ` +
                  `M ${a1a.x.toFixed(1)} ${a1a.y.toFixed(1)} L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${a1b.x.toFixed(1)} ${a1b.y.toFixed(1)} ` +
                  `M ${a2a.x.toFixed(1)} ${a2a.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} L ${a2b.x.toFixed(1)} ${a2b.y.toFixed(1)}`;

    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', dPath);
    path.setAttribute('stroke', '#000000');
    path.setAttribute('stroke-width', '1.5');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke-linecap', 'round');
    group.appendChild(path);

    // Texto da cota
    const text = document.createElementNS(ns, 'text');
    text.setAttribute('x', tx.toFixed(1));
    text.setAttribute('y', (ty + 4).toFixed(1));
    text.setAttribute('font-family', 'Segoe UI, Arial, sans-serif');
    text.setAttribute('font-size', '12');
    text.setAttribute('font-weight', '700');
    text.setAttribute('fill', '#000000');
    text.setAttribute('text-anchor', 'middle');
    text.textContent = labelCM;
    group.appendChild(text);

    this.canvas.objectsLayer.appendChild(group);

    // Limpa a medição temporária da régua
    this.clearMeasure();
    this.selectElement(group);
    this.setTool('pick');
    this.saveState();

    const statusTxt = document.getElementById('status-selection-text');
    if (statusTxt) {
      statusTxt.textContent = `Cota de ${labelCM} fixada na arte com sucesso! Você pode reposicionar ou imprimir junto com o desenho.`;
    }
  }
}
