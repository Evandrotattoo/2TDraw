/**
 * 2T Draw — Native MCP Bridge (window.mcpDraw)
 * Allows Tattoo / Antigravity / any MCP client to create vector shapes, text,
 * SVG artwork, import images, adjust pages/zoom, undo/redo, and export live!
 */
(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function getApp() {
    if (!window.app || !window.app.canvas || !window.app.tools) {
      throw new Error('2T Draw ainda está inicializando.');
    }
    return window.app;
  }

  function commitChange(el = null) {
    const { tools } = getApp();
    if (el) {
      el.classList.add('drawable-obj');
      if (!el.getAttribute('id')) {
        el.setAttribute('id', 'mcp_obj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
      }
    }
    try { tools.saveState?.(); } catch {}
    try { tools.updateObjectsTree?.(); } catch {}
  }

  function makeStarPoints(cx, cy, outerR, innerR, points = 5) {
    const pts = [];
    const n = Math.max(3, Math.min(24, Number(points) || 5));
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / n - Math.PI / 2;
      pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
    }
    return pts.join(' ');
  }

  window.mcpDraw = {
    getStatus() {
      const { canvas, tools } = getApp();
      const children = Array.from(canvas.objectsLayer?.children || []);
      return {
        ok: true,
        app: '2TDraw',
        pageWidthMM: Math.round(canvas.pageWidthMM),
        pageHeightMM: Math.round(canvas.pageHeightMM),
        pageWidthPx: Math.round(canvas.toPx(canvas.pageWidthMM, 'mm')),
        pageHeightPx: Math.round(canvas.toPx(canvas.pageHeightMM, 'mm')),
        orientation: canvas.orientation,
        zoomPercent: Math.round((canvas.zoom || 1) * 100),
        objectsCount: children.length,
        selectedCount: Array.isArray(tools.selectedElements) ? tools.selectedElements.length : 0,
        objects: children.slice(-30).map((el) => ({
          id: el.id || '',
          tag: el.tagName.toLowerCase(),
          text: el.tagName.toLowerCase() === 'text' ? (el.textContent || '').slice(0, 80) : undefined,
          fontSize: el.tagName.toLowerCase() === 'text' ? Number(el.getAttribute('font-size') || 0) : undefined,
          fontFamily: el.tagName.toLowerCase() === 'text' ? (el.getAttribute('font-family') || '') : undefined,
          x: el.getAttribute('x') ?? el.getAttribute('cx') ?? undefined,
          y: el.getAttribute('y') ?? el.getAttribute('cy') ?? undefined,
          width: el.getAttribute('width') ?? undefined,
          height: el.getAttribute('height') ?? undefined,
          r: el.getAttribute('r') ?? undefined,
          fill: el.getAttribute('fill') || ''
        }))
      };
    },

    updateElement({
      id = '',
      matchText = '',
      tag = '',
      text = null,
      fontSize = null,
      scale = null,
      fontFamily = null,
      fontWeight = null,
      fill = null,
      stroke = null,
      strokeWidth = null,
      x = null,
      y = null,
      dx = 0,
      dy = 0,
      width = null,
      height = null,
      r = null,
      opacity = null
    } = {}) {
      const { canvas } = getApp();
      const children = Array.from(canvas.objectsLayer?.children || []);
      let el = null;

      if (id) {
        el = children.find((c) => c.id === id) || document.getElementById(id);
      }
      if (!el && matchText) {
        const needle = String(matchText).toLowerCase().trim();
        el = [...children].reverse().find((c) => c.tagName.toLowerCase() === 'text' && (c.textContent || '').toLowerCase().includes(needle));
      }
      if (!el && tag) {
        const t = String(tag).toLowerCase().trim();
        el = [...children].reverse().find((c) => c.tagName.toLowerCase() === t);
      }
      if (!el && children.length > 0) {
        // Default to last non-background element
        el = [...children].reverse().find((c) => c.getAttribute('data-name') !== 'Fundo') || children[children.length - 1];
      }
      if (!el) return { ok: false, error: 'Nenhum elemento encontrado no canvas para atualizar.' };

      const elTag = el.tagName.toLowerCase();
      const scaleFactor = Number(scale);
      const hasScale = Number.isFinite(scaleFactor) && scaleFactor > 0 && scaleFactor !== 1;

      if (elTag === 'text') {
        if (text !== null && text !== undefined && String(text) !== '') el.textContent = String(text);
        if (fontSize !== null && fontSize !== undefined && Number(fontSize) > 0) {
          el.setAttribute('font-size', String(Math.round(Number(fontSize))));
        } else if (hasScale) {
          const curFs = Number(el.getAttribute('font-size') || 48);
          el.setAttribute('font-size', String(Math.max(8, Math.round(curFs * scaleFactor))));
        }
        if (fontFamily) el.setAttribute('font-family', String(fontFamily));
        if (fontWeight) el.setAttribute('font-weight', String(fontWeight));
      } else if (elTag === 'circle') {
        if (r !== null && r !== undefined && Number(r) > 0) {
          el.setAttribute('r', String(Math.round(Number(r))));
        } else if (width !== null && Number(width) > 0) {
          el.setAttribute('r', String(Math.round(Number(width) / 2)));
        } else if (hasScale) {
          const curR = Number(el.getAttribute('r') || 60);
          el.setAttribute('r', String(Math.max(4, Math.round(curR * scaleFactor))));
        }
      } else if (elTag === 'ellipse') {
        if (width !== null && Number(width) > 0) el.setAttribute('rx', String(Math.round(Number(width) / 2)));
        if (height !== null && Number(height) > 0) el.setAttribute('ry', String(Math.round(Number(height) / 2)));
        if (hasScale) {
          el.setAttribute('rx', String(Math.max(4, Math.round(Number(el.getAttribute('rx') || 60) * scaleFactor))));
          el.setAttribute('ry', String(Math.max(4, Math.round(Number(el.getAttribute('ry') || 40) * scaleFactor))));
        }
      } else if (elTag === 'rect' || elTag === 'image') {
        const curW = Number(el.getAttribute('width') || 100);
        const curH = Number(el.getAttribute('height') || 100);
        const curX = Number(el.getAttribute('x') || 0);
        const curY = Number(el.getAttribute('y') || 0);
        const newW = width !== null && Number(width) > 0 ? Number(width) : (hasScale ? Math.round(curW * scaleFactor) : curW);
        const newH = height !== null && Number(height) > 0 ? Number(height) : (hasScale ? Math.round(curH * scaleFactor) : curH);
        if (newW !== curW || newH !== curH) {
          el.setAttribute('width', String(Math.max(4, newW)));
          el.setAttribute('height', String(Math.max(4, newH)));
          // Keep centered when scaling
          if (x === null && y === null && hasScale) {
            el.setAttribute('x', String(Math.round(curX - (newW - curW) / 2)));
            el.setAttribute('y', String(Math.round(curY - (newH - curH) / 2)));
          }
        }
      }

      if (fill !== null && fill !== undefined && String(fill) !== '') el.setAttribute('fill', String(fill));
      if (stroke !== null && stroke !== undefined && String(stroke) !== '') el.setAttribute('stroke', String(stroke));
      if (strokeWidth !== null && strokeWidth !== undefined) el.setAttribute('stroke-width', String(Number(strokeWidth)));
      if (opacity !== null && opacity !== undefined) el.setAttribute('opacity', String(Math.max(0, Math.min(1, Number(opacity)))));

      const xAttr = elTag === 'circle' || elTag === 'ellipse' ? 'cx' : 'x';
      const yAttr = elTag === 'circle' || elTag === 'ellipse' ? 'cy' : 'y';
      if (x !== null && x !== undefined) el.setAttribute(xAttr, String(Number(x)));
      if (y !== null && y !== undefined) el.setAttribute(yAttr, String(Number(y)));
      if (Number(dx)) el.setAttribute(xAttr, String(Number(el.getAttribute(xAttr) || 0) + Number(dx)));
      if (Number(dy)) el.setAttribute(yAttr, String(Number(el.getAttribute(yAttr) || 0) + Number(dy)));

      commitChange(el);
      return {
        ok: true,
        id: el.id,
        tag: elTag,
        fontSize: elTag === 'text' ? Number(el.getAttribute('font-size') || 0) : undefined,
        message: `Elemento ${elTag} (${el.id}) atualizado no 2T Draw.`
      };
    },

    deleteElement({ id = '', matchText = '', tag = '' } = {}) {
      const { canvas, tools } = getApp();
      const children = Array.from(canvas.objectsLayer?.children || []);
      let el = null;
      if (id) el = children.find((c) => c.id === id) || document.getElementById(id);
      if (!el && matchText) {
        const needle = String(matchText).toLowerCase().trim();
        el = [...children].reverse().find((c) => c.tagName.toLowerCase() === 'text' && (c.textContent || '').toLowerCase().includes(needle));
      }
      if (!el && tag) {
        const t = String(tag).toLowerCase().trim();
        el = [...children].reverse().find((c) => c.tagName.toLowerCase() === t);
      }
      if (!el) return { ok: false, error: 'Elemento não encontrado para remover.' };
      const removedId = el.id;
      el.remove();
      try { tools.clearSelection?.(); } catch {}
      commitChange();
      return { ok: true, id: removedId, message: `Elemento ${removedId} removido do 2T Draw.` };
    },

    newDocument({ preset = '', widthMM = 0, heightMM = 0, orientation = '', bgColor = '' } = {}) {
      const { canvas, tools } = getApp();
      canvas.objectsLayer.innerHTML = '';
      try { tools.clearSelection?.(); } catch {}
      if (preset) {
        canvas.setPagePreset(String(preset).toLowerCase());
      } else if (Number(widthMM) > 10 && Number(heightMM) > 10) {
        canvas.pageWidthMM = Number(widthMM);
        canvas.pageHeightMM = Number(heightMM);
        canvas.updateInputs?.();
        canvas.initCanvasSize();
      }
      if (orientation === 'portrait' || orientation === 'landscape') {
        canvas.setOrientation(orientation);
      }
      if (bgColor) {
        const wPx = Math.round(canvas.toPx(canvas.pageWidthMM, 'mm'));
        const hPx = Math.round(canvas.toPx(canvas.pageHeightMM, 'mm'));
        const bg = document.createElementNS(SVG_NS, 'rect');
        bg.setAttribute('x', '0');
        bg.setAttribute('y', '0');
        bg.setAttribute('width', String(wPx));
        bg.setAttribute('height', String(hPx));
        bg.setAttribute('fill', String(bgColor));
        bg.setAttribute('stroke', 'none');
        bg.setAttribute('data-name', 'Fundo');
        canvas.objectsLayer.appendChild(bg);
        commitChange(bg);
      } else {
        commitChange();
      }
      canvas.zoomFit?.();
      return { ok: true, status: this.getStatus(), message: 'Novo documento pronto no 2T Draw.' };
    },

    addShape({
      shape = 'rect',
      x = null,
      y = null,
      width = 220,
      height = 140,
      fill = '#00e5ff',
      stroke = '#111111',
      strokeWidth = 2,
      rx = 0,
      points = 5
    } = {}) {
      const { canvas } = getApp();
      const pageW = canvas.toPx(canvas.pageWidthMM, 'mm');
      const pageH = canvas.toPx(canvas.pageHeightMM, 'mm');
      const w = Math.max(4, Number(width) || 200);
      const h = Math.max(4, Number(height) || 140);
      const px = x !== null && x !== undefined ? Number(x) : Math.round((pageW - w) / 2);
      const py = y !== null && y !== undefined ? Number(y) : Math.round((pageH - h) / 2);
      const kind = String(shape || 'rect').toLowerCase();

      let el;
      if (kind === 'circle') {
        el = document.createElementNS(SVG_NS, 'circle');
        const r = Math.round(Math.min(w, h) / 2);
        el.setAttribute('cx', String(px + r));
        el.setAttribute('cy', String(py + r));
        el.setAttribute('r', String(r));
      } else if (kind === 'ellipse') {
        el = document.createElementNS(SVG_NS, 'ellipse');
        el.setAttribute('cx', String(px + w / 2));
        el.setAttribute('cy', String(py + h / 2));
        el.setAttribute('rx', String(w / 2));
        el.setAttribute('ry', String(h / 2));
      } else if (kind === 'star') {
        el = document.createElementNS(SVG_NS, 'polygon');
        const outerR = Math.min(w, h) / 2;
        el.setAttribute('points', makeStarPoints(px + w / 2, py + h / 2, outerR, outerR * 0.44, points));
      } else if (kind === 'pentagram' || kind === 'inverted_pentagram') {
        const cx = px + w / 2;
        const cy = py + h / 2;
        const r = Math.min(w, h) / 2;
        const startAngle = kind === 'inverted_pentagram' ? Math.PI / 2 : -Math.PI / 2;
        const verts = [];
        for (let i = 0; i < 5; i++) {
          const a = startAngle + (i * 2 * Math.PI) / 5;
          verts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        }
        // Star-chord order: 0 -> 2 -> 4 -> 1 -> 3 -> 0 (true crisp pentagram!)
        const order = [0, 2, 4, 1, 3];
        const d = order.map((idx, i) => `${i === 0 ? 'M' : 'L'}${verts[idx][0].toFixed(2)},${verts[idx][1].toFixed(2)}`).join(' ') + ' Z';
        el = document.createElementNS(SVG_NS, 'g');
        const ring = document.createElementNS(SVG_NS, 'circle');
        ring.setAttribute('cx', cx.toFixed(2));
        ring.setAttribute('cy', cy.toFixed(2));
        ring.setAttribute('r', r.toFixed(2));
        ring.setAttribute('fill', 'none');
        ring.setAttribute('stroke', String(stroke && stroke !== 'none' ? stroke : (fill && fill !== 'none' ? fill : '#d4af37')));
        ring.setAttribute('stroke-width', String(Math.max(3, Number(strokeWidth) || 5)));
        const starPath = document.createElementNS(SVG_NS, 'path');
        starPath.setAttribute('d', d);
        starPath.setAttribute('fill', 'none');
        starPath.setAttribute('stroke', String(stroke && stroke !== 'none' ? stroke : (fill && fill !== 'none' ? fill : '#d4af37')));
        starPath.setAttribute('stroke-width', String(Math.max(3, Number(strokeWidth) || 5)));
        starPath.setAttribute('stroke-linejoin', 'miter');
        el.appendChild(ring);
        el.appendChild(starPath);
        canvas.objectsLayer.appendChild(el);
        commitChange(el);
        return { ok: true, id: el.id, shape: kind, message: `Forma "${kind}" adicionada perfeitamente centralizada no 2T Draw.` };
      } else if (kind === 'triangle') {
        el = document.createElementNS(SVG_NS, 'polygon');
        el.setAttribute('points', `${(px + w / 2).toFixed(1)},${py.toFixed(1)} ${(px + w).toFixed(1)},${(py + h).toFixed(1)} ${px.toFixed(1)},${(py + h).toFixed(1)}`);
      } else if (kind === 'diamond') {
        el = document.createElementNS(SVG_NS, 'polygon');
        el.setAttribute('points', `${(px + w / 2).toFixed(1)},${py.toFixed(1)} ${(px + w).toFixed(1)},${(py + h / 2).toFixed(1)} ${(px + w / 2).toFixed(1)},${(py + h).toFixed(1)} ${px.toFixed(1)},${(py + h / 2).toFixed(1)}`);
      } else if (kind === 'hexagon') {
        el = document.createElementNS(SVG_NS, 'polygon');
        const cx = px + w / 2, cy = py + h / 2, r = Math.min(w, h) / 2;
        const pts = [];
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 - Math.PI / 6;
          pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
        }
        el.setAttribute('points', pts.join(' '));
      } else if (kind === 'ring') {
        el = document.createElementNS(SVG_NS, 'circle');
        const r = Math.round(Math.min(w, h) / 2);
        el.setAttribute('cx', String(px + r));
        el.setAttribute('cy', String(py + r));
        el.setAttribute('r', String(r));
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', String(stroke && stroke !== 'none' ? stroke : (fill || '#d4af37')));
        el.setAttribute('stroke-width', String(Math.max(4, Number(strokeWidth) || 6)));
        canvas.objectsLayer.appendChild(el);
        commitChange(el);
        return { ok: true, id: el.id, shape: kind, message: `Moldura circular (ring) adicionada ao 2T Draw.` };
      } else if (kind === 'heart') {
        el = document.createElementNS(SVG_NS, 'path');
        const cx = px + w / 2, top = py + h * 0.25, bot = py + h;
        el.setAttribute('d', `M ${cx} ${bot} C ${px} ${py + h * 0.65}, ${px} ${py}, ${px + w * 0.25} ${py} C ${px + w * 0.42} ${py}, ${cx} ${top}, ${cx} ${top} C ${cx} ${top}, ${px + w * 0.58} ${py}, ${px + w * 0.75} ${py} C ${px + w} ${py}, ${px + w} ${py + h * 0.65}, ${cx} ${bot} Z`);
      } else if (kind === 'line') {
        el = document.createElementNS(SVG_NS, 'line');
        el.setAttribute('x1', String(px));
        el.setAttribute('y1', String(py));
        el.setAttribute('x2', String(px + w));
        el.setAttribute('y2', String(py + h));
      } else {
        el = document.createElementNS(SVG_NS, 'rect');
        el.setAttribute('x', String(px));
        el.setAttribute('y', String(py));
        el.setAttribute('width', String(w));
        el.setAttribute('height', String(h));
        if (Number(rx) > 0) el.setAttribute('rx', String(Number(rx)));
      }

      el.setAttribute('fill', kind === 'line' ? 'none' : String(fill || 'none'));
      el.setAttribute('stroke', String(stroke || 'none'));
      el.setAttribute('stroke-width', String(Number(strokeWidth) || 0));
      canvas.objectsLayer.appendChild(el);
      commitChange(el);
      return { ok: true, id: el.id, shape: kind, message: `Forma "${kind}" adicionada ao 2T Draw.` };
    },

    addText({
      text = '2T Draw',
      x = null,
      y = null,
      fontFamily = 'Cinzel',
      fontSize = 56,
      fill = '#111111',
      stroke = 'none',
      fontWeight = 'bold',
      align = 'middle'
    } = {}) {
      const { canvas } = getApp();
      const pageW = canvas.toPx(canvas.pageWidthMM, 'mm');
      const pageH = canvas.toPx(canvas.pageHeightMM, 'mm');
      const px = x !== null && x !== undefined ? Number(x) : Math.round(pageW / 2);
      const py = y !== null && y !== undefined ? Number(y) : Math.round(pageH / 2);

      const el = document.createElementNS(SVG_NS, 'text');
      el.setAttribute('x', String(px));
      el.setAttribute('y', String(py));
      el.setAttribute('font-family', String(fontFamily || 'Montserrat'));
      el.setAttribute('font-size', String(Math.max(8, Number(fontSize) || 48)));
      el.setAttribute('font-weight', String(fontWeight || 'bold'));
      el.setAttribute('text-anchor', ['start', 'middle', 'end'].includes(align) ? align : 'middle');
      el.setAttribute('fill', String(fill || '#111111'));
      if (stroke && stroke !== 'none') {
        el.setAttribute('stroke', String(stroke));
        el.setAttribute('stroke-width', '1.5');
      }
      el.textContent = String(text || '');
      canvas.objectsLayer.appendChild(el);
      commitChange(el);
      return { ok: true, id: el.id, text: el.textContent, fontFamily, message: `Texto "${el.textContent}" adicionado no 2T Draw com fonte ${fontFamily}.` };
    },

    addSvg({ svg = '', x = null, y = null, scale = null, targetSize = 360, color = '' } = {}) {
      const { canvas } = getApp();
      const raw = String(svg || '').trim();
      if (!raw) return { ok: false, error: 'Markup SVG vazio.' };
      const cleaned = color
        ? raw.replace(/currentColor/gi, String(color))
        : raw;
      const parser = new DOMParser();
      const wrapped = cleaned.startsWith('<svg') ? cleaned : `<svg xmlns="${SVG_NS}">${cleaned}</svg>`;
      const doc = parser.parseFromString(wrapped, 'image/svg+xml');
      const root = doc.documentElement;
      if (!root || root.tagName.toLowerCase() === 'parsererror') {
        return { ok: false, error: 'SVG inválido.' };
      }

      const pageW = canvas.toPx(canvas.pageWidthMM, 'mm');
      const pageH = canvas.toPx(canvas.pageHeightMM, 'mm');

      // Parse source viewBox / dimensions so small icons (24x24) or huge vectors (512x512) always appear centered & properly sized!
      let vbX = 0, vbY = 0, vbW = 0, vbH = 0;
      const vbAttr = root.getAttribute('viewBox');
      if (vbAttr) {
        const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
          [vbX, vbY, vbW, vbH] = parts;
        }
      }
      if (!vbW || !vbH) {
        const rw = parseFloat(root.getAttribute('width') || '0');
        const rh = parseFloat(root.getAttribute('height') || '0');
        if (rw > 0 && rh > 0) { vbW = rw; vbH = rh; }
      }

      const g = document.createElementNS(SVG_NS, 'g');
      let sc = Number(scale);
      if (!Number.isFinite(sc) || sc <= 0) {
        if (vbW > 0 && vbH > 0) {
          const tgt = Math.max(40, Number(targetSize) || 360);
          sc = tgt / Math.max(vbW, vbH);
        } else {
          sc = 1;
        }
      }
      const drawW = vbW > 0 ? vbW * sc : 0;
      const drawH = vbH > 0 ? vbH * sc : 0;
      const tx = (x !== null && x !== undefined) ? Number(x) : (drawW > 0 ? Math.round((pageW - drawW) / 2 - vbX * sc) : 0);
      const ty = (y !== null && y !== undefined) ? Number(y) : (drawH > 0 ? Math.round((pageH - drawH) / 2 - vbY * sc) : 0);

      if (tx !== 0 || ty !== 0 || sc !== 1) {
        g.setAttribute('transform', `translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) scale(${sc.toFixed(4)})`);
      }
      if (color) {
        g.setAttribute('fill', String(color));
      }
      Array.from(root.childNodes).forEach((node) => {
        if (node.nodeType === 1) {
          const imported = document.importNode(node, true);
          if (color) {
            const curFill = imported.getAttribute?.('fill');
            if (!curFill || curFill === 'currentColor' || curFill === '#000' || curFill === '#000000' || curFill === 'black') {
              imported.setAttribute?.('fill', String(color));
            }
          }
          g.appendChild(imported);
        }
      });
      canvas.objectsLayer.appendChild(g);
      commitChange(g);
      return {
        ok: true,
        id: g.id,
        placedAt: { x: Math.round(tx), y: Math.round(ty), scale: Number(sc.toFixed(3)), widthPx: Math.round(drawW), heightPx: Math.round(drawH) },
        message: 'Vetor SVG adicionado e centralizado no canvas do 2T Draw.'
      };
    },

    importImageDataUrl({ dataUrl = '', x = 40, y = 40, width = 360, height = 360 } = {}) {
      const { canvas } = getApp();
      if (!dataUrl) return { ok: false, error: 'Imagem vazia.' };
      const el = document.createElementNS(SVG_NS, 'image');
      el.setAttribute('href', dataUrl);
      el.setAttribute('x', String(Number(x) || 0));
      el.setAttribute('y', String(Number(y) || 0));
      el.setAttribute('width', String(Math.max(20, Number(width) || 360)));
      el.setAttribute('height', String(Math.max(20, Number(height) || 360)));
      el.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      canvas.objectsLayer.appendChild(el);
      commitChange(el);
      return { ok: true, id: el.id, message: 'Imagem importada no canvas do 2T Draw.' };
    },

    action({ op = 'zoom_fit' } = {}) {
      const { canvas, tools } = getApp();
      const act = String(op || '').toLowerCase();
      if (act === 'undo') { tools.undo?.(); return { ok: true, message: 'Desfeito no 2T Draw.' }; }
      if (act === 'redo') { tools.redo?.(); return { ok: true, message: 'Refeito no 2T Draw.' }; }
      if (act === 'zoom_in') { canvas.zoomIn?.(); return { ok: true, zoom: Math.round(canvas.zoom * 100), message: 'Zoom aumentado.' }; }
      if (act === 'zoom_out') { canvas.zoomOut?.(); return { ok: true, zoom: Math.round(canvas.zoom * 100), message: 'Zoom reduzido.' }; }
      if (act === 'zoom_fit') { canvas.zoomFit?.(); return { ok: true, zoom: Math.round(canvas.zoom * 100), message: 'Página ajustada à tela.' }; }
      if (act === 'clear') {
        canvas.objectsLayer.innerHTML = '';
        try { tools.clearSelection?.(); } catch {}
        commitChange();
        return { ok: true, message: 'Canvas do 2T Draw limpo.' };
      }
      if (act === 'delete_selected') {
        if (typeof tools.deleteSelected === 'function') {
          tools.deleteSelected();
        } else if (Array.isArray(tools.selectedElements)) {
          tools.selectedElements.forEach((el) => el.remove());
          tools.clearSelection?.();
          commitChange();
        }
        return { ok: true, message: 'Elementos selecionados removidos.' };
      }
      return { ok: false, error: `Ação desconhecida: ${act}` };
    },

    getSvgExport() {
      const { canvas } = getApp();
      const wPx = Math.round(canvas.toPx(canvas.pageWidthMM, 'mm'));
      const hPx = Math.round(canvas.toPx(canvas.pageHeightMM, 'mm'));
      const inner = canvas.objectsLayer ? canvas.objectsLayer.innerHTML : '';
      const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="${SVG_NS}" width="${wPx}" height="${hPx}" viewBox="0 0 ${wPx} ${hPx}">\n${inner}\n</svg>`;
      return { ok: true, widthPx: wPx, heightPx: hPx, svg };
    }
  };
})();
