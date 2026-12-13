/**
 * 2T Draw — Exporter & Importer Module
 * High-definition PNG (up to 300/600 DPI for Tattoo Decals & Printing),
 * Vector SVG (with curves and layer preservation), and Print/PDF.
 */

class DrawExporter {
  constructor(canvasEngine, toolsEngine) {
    this.canvas = canvasEngine;
    this.tools = toolsEngine;
    this.initExportModal();
    this.initTilePrintModal();
    this.initProjectOperations();
    this.setupAutoSave();
  }

  initExportModal() {
    const modal = document.getElementById('export-modal');
    const btnQuickExport = document.getElementById('btn-quick-export');
    const btnClose = document.getElementById('btn-close-export');
    const btnCancel = document.getElementById('btn-cancel-export');
    const btnConfirm = document.getElementById('btn-confirm-export');
    const dpiSelect = document.getElementById('export-dpi');
    const formatSelect = document.getElementById('export-format');

    if (btnQuickExport) {
      btnQuickExport.addEventListener('click', () => {
        this.updateExportStats();
        modal.style.display = 'flex';
      });
    }

    if (btnClose) btnClose.addEventListener('click', () => modal.style.display = 'none');
    if (btnCancel) btnCancel.addEventListener('click', () => modal.style.display = 'none');

    if (dpiSelect) dpiSelect.addEventListener('change', () => this.updateExportStats());
    if (formatSelect) {
      formatSelect.addEventListener('change', (e) => {
        const dpiRow = document.getElementById('export-dpi-row');
        if (dpiRow) {
          dpiRow.style.display = e.target.value === 'svg' ? 'none' : 'flex';
        }
        this.updateExportStats();
      });
    }

    if (btnConfirm) {
      btnConfirm.addEventListener('click', async () => {
        const format = formatSelect.value;
        const dpiScale = parseFloat(dpiSelect.value) || 3.125;
        const scope = document.getElementById('export-scope')?.value || 'page';
        const filenameInput = document.getElementById('export-filename')?.value?.trim() || `2TDraw_Arte_${Date.now()}`;
        modal.style.display = 'none';

        if (format === 'svg') {
          await this.exportSVG(filenameInput, scope);
        } else if (format === 'png') {
          await this.exportRaster('png', dpiScale, true, filenameInput, scope);
        } else if (format === 'png-white') {
          await this.exportRaster('png', dpiScale, false, filenameInput, scope);
        } else if (format === 'jpg') {
          await this.exportRaster('jpeg', dpiScale, false, filenameInput, scope);
        }
      });
    }
  }

  updateExportStats() {
    const dpiSelect = document.getElementById('export-dpi');
    const formatSelect = document.getElementById('export-format');
    const dimsPreview = document.getElementById('export-dims-preview');
    if (!dimsPreview) return;

    if (formatSelect && formatSelect.value === 'svg') {
      dimsPreview.textContent = 'Vetor Infinito (Sem perda de resolução)';
      return;
    }

    const scale = parseFloat(dpiSelect?.value || '3.125');
    const baseW = this.canvas.toPx(this.canvas.pageWidthMM, 'mm');
    const baseH = this.canvas.toPx(this.canvas.pageHeightMM, 'mm');

    const finalW = Math.round(baseW * scale);
    const finalH = Math.round(baseH * scale);
    dimsPreview.textContent = `${finalW} x ${finalH} px (Qualidade Decalque)`;
  }

  getExportBBox(scope = 'page') {
    const pageWPx = this.canvas.toPx(this.canvas.pageWidthMM, 'mm');
    const pageHPx = this.canvas.toPx(this.canvas.pageHeightMM, 'mm');

    if (scope === 'selection' && this.tools && this.tools.selectedElements.length > 0) {
      const b = this.tools.getSelectionBBox();
      if (b && b.width > 0 && b.height > 0) {
        const pad = 10;
        return {
          x: Math.max(0, b.x - pad),
          y: Math.max(0, b.y - pad),
          width: b.width + pad * 2,
          height: b.height + pad * 2,
          isFiltered: true
        };
      }
    }

    if (scope === 'drawing' && this.canvas.objectsLayer && this.canvas.objectsLayer.children.length > 0) {
      try {
        const b = this.canvas.objectsLayer.getBBox();
        if (b && b.width > 0 && b.height > 0) {
          const pad = 15;
          return {
            x: Math.max(0, b.x - pad),
            y: Math.max(0, b.y - pad),
            width: b.width + pad * 2,
            height: b.height + pad * 2,
            isFiltered: false
          };
        }
      } catch (e) {}
    }

    return {
      x: 0,
      y: 0,
      width: pageWPx,
      height: pageHPx,
      isFiltered: false
    };
  }

  async exportSVG(filename = '2TDraw_Arte', scope = 'page') {
    if (this.tools && this.tools.inlineTextEditor) this.tools.commitInlineTextEdit();

    const box = this.getExportBBox(scope);
    const cleanSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    cleanSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cleanSvg.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    cleanSvg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    cleanSvg.setAttribute('width', `${(box.width / this.canvas.MM_TO_PX).toFixed(1)}mm`);
    cleanSvg.setAttribute('height', `${(box.height / this.canvas.MM_TO_PX).toFixed(1)}mm`);

    const defs = this.canvas.svg.querySelector('defs');
    if (defs) {
      cleanSvg.appendChild(defs.cloneNode(true));
    }

    if (box.isFiltered && this.tools && this.tools.selectedElements.length > 0) {
      this.tools.selectedElements.forEach(el => {
        cleanSvg.appendChild(el.cloneNode(true));
      });
    } else {
      cleanSvg.innerHTML += this.canvas.objectsLayer.innerHTML;
    }

    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(cleanSvg);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });

    const finalName = filename.toLowerCase().endsWith('.svg') ? filename : `${filename}.svg`;
    await this.saveExportedFile(blob, finalName, 'svg');
  }

  printDocument() {
    if (this.tools && this.tools.inlineTextEditor) this.tools.commitInlineTextEdit();
    this.tools.clearSelection();

    const pageWMM = this.canvas.pageWidthMM;
    const pageHMM = this.canvas.pageHeightMM;
    const pageWPx = this.canvas.toPx(pageWMM, 'mm');
    const pageHPx = this.canvas.toPx(pageHMM, 'mm');

    const cleanSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    cleanSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cleanSvg.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    cleanSvg.setAttribute('viewBox', `0 0 ${pageWPx} ${pageHPx}`);
    cleanSvg.setAttribute('width', `${pageWMM}mm`);
    cleanSvg.setAttribute('height', `${pageHMM}mm`);

    const defs = this.canvas.svg.querySelector('defs');
    if (defs) {
      cleanSvg.appendChild(defs.cloneNode(true));
    }
    cleanSvg.innerHTML += this.canvas.objectsLayer.innerHTML;

    const svgStr = new XMLSerializer().serializeToString(cleanSvg);

    let printIframe = document.getElementById('print-sandbox-iframe');
    if (!printIframe) {
      printIframe = document.createElement('iframe');
      printIframe.id = 'print-sandbox-iframe';
      printIframe.style.position = 'fixed';
      printIframe.style.right = '0';
      printIframe.style.bottom = '0';
      printIframe.style.width = '0';
      printIframe.style.height = '0';
      printIframe.style.border = '0';
      printIframe.style.opacity = '0';
      printIframe.style.pointerEvents = 'none';
      document.body.appendChild(printIframe);
    }

    const doc = printIframe.contentWindow.document;
    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>2T Draw - Imprimir</title>
          <style>
            @page {
              size: ${pageWMM}mm ${pageHMM}mm;
              margin: 0;
            }
            * {
              box-sizing: border-box;
            }
            html, body {
              margin: 0;
              padding: 0;
              width: 100%;
              height: 100%;
              background: #ffffff;
              display: flex;
              align-items: center;
              justify-content: center;
              overflow: hidden;
            }
            svg {
              width: 100%;
              height: 100%;
              max-width: 100%;
              max-height: 100%;
              display: block;
            }
          </style>
        </head>
        <body>
          ${svgStr}
        </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      try {
        printIframe.contentWindow.focus();
        printIframe.contentWindow.print();
      } catch (err) {
        window.print();
      }
    }, 250);
  }

  async exportRaster(type, scale, transparent = true, filename = '2TDraw_Arte', scope = 'page') {
    if (this.tools && this.tools.inlineTextEditor) this.tools.commitInlineTextEdit();

    const box = this.getExportBBox(scope);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
    const ctx = canvas.getContext('2d');

    if (!transparent) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // Build SVG string for rendering into Canvas Image
    const cleanSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    cleanSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cleanSvg.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    cleanSvg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    cleanSvg.setAttribute('width', `${canvas.width}`);
    cleanSvg.setAttribute('height', `${canvas.height}`);

    const defs = this.canvas.svg.querySelector('defs');
    if (defs) {
      cleanSvg.appendChild(defs.cloneNode(true));
    }

    if (box.isFiltered && this.tools && this.tools.selectedElements.length > 0) {
      this.tools.selectedElements.forEach(el => {
        cleanSvg.appendChild(el.cloneNode(true));
      });
    } else {
      cleanSvg.innerHTML += this.canvas.objectsLayer.innerHTML;
    }

    const svgStr = new XMLSerializer().serializeToString(cleanSvg);
    const img = new Image();
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    img.onload = () => {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);

      const mime = type === 'jpeg' ? 'image/jpeg' : 'image/png';
      canvas.toBlob(async (blob) => {
        const ext = type === 'jpeg' ? 'jpg' : 'png';
        const finalName = filename.toLowerCase().endsWith(`.${ext}`) ? filename : `${filename}.${ext}`;
        await this.saveExportedFile(blob, finalName, ext);
      }, mime, 0.95);
    };

    img.onerror = (err) => {
      console.error("Erro ao renderizar imagem para exportação:", err);
      URL.revokeObjectURL(url);
    };

    img.src = url;
  }

  blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async saveExportedFile(blob, filename, fileType) {
    // 1. Desktop native dialog via PyWebView (Abre a janela nativa do Windows "Salvar Como")
    if (window.pywebview && window.pywebview.api && window.pywebview.api.save_file_dialog) {
      try {
        const base64Data = await this.blobToBase64(blob);
        const res = await window.pywebview.api.save_file_dialog(filename, base64Data, fileType);
        if (res && res.success && res.path) {
          this.showSuccessToast(res.path, true);
          return;
        } else if (res && res.cancelled) {
          return; // Usuário cancelou a janela de salvar
        }
      } catch (err) {
        console.warn("Erro ao salvar via pywebview:", err);
      }
    }

    // 2. Modern Chromium File System Access API
    if (window.showSaveFilePicker) {
      try {
        const mimeTypes = {
          'png': { description: 'Imagem PNG (*.png)', accept: { 'image/png': ['.png'] } },
          'jpg': { description: 'Imagem JPEG (*.jpg)', accept: { 'image/jpeg': ['.jpg', '.jpeg'] } },
          'jpeg': { description: 'Imagem JPEG (*.jpg)', accept: { 'image/jpeg': ['.jpg', '.jpeg'] } },
          'svg': { description: 'Vetor SVG (*.svg)', accept: { 'image/svg+xml': ['.svg'] } },
          '2tdraw': { description: 'Projeto 2T Draw (*.2tdraw)', accept: { 'application/json': ['.2tdraw'] } }
        };
        const ext = fileType.toLowerCase();
        const filter = mimeTypes[ext] || mimeTypes['png'];
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [filter]
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        this.showSuccessToast(`Arquivo salvo: ${handle.name || filename}`, false);
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }

    // 3. Fallback clássico
    this.downloadBlob(blob, filename);
    this.showSuccessToast(`Salvo na sua pasta Downloads: ${filename}`, false);
  }

  showSuccessToast(pathOrMsg, canOpenFolder = true) {
    const toast = document.getElementById('export-toast');
    if (!toast) return;

    const msgEl = document.getElementById('toast-msg');
    if (msgEl) msgEl.textContent = pathOrMsg;

    const btnFolder = document.getElementById('btn-toast-open-folder');
    if (btnFolder) {
      if (canOpenFolder && window.pywebview && window.pywebview.api && window.pywebview.api.open_in_explorer) {
        btnFolder.style.display = 'inline-flex';
        btnFolder.onclick = () => {
          window.pywebview.api.open_in_explorer(pathOrMsg);
        };
      } else {
        btnFolder.style.display = 'none';
      }
    }

    const btnClose = document.getElementById('btn-toast-close');
    if (btnClose) {
      btnClose.onclick = () => { toast.style.display = 'none'; };
    }

    toast.style.display = 'flex';

    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      toast.style.display = 'none';
    }, 10000);
  }

  downloadBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  importFile(file, dropCoords = null) {
    if (!file) return;

    const fileName = file.name || 'arquivo';
    const isProject = fileName.toLowerCase().endsWith('.2tdraw');
    const isSvg = fileName.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml';

    if (isProject) {
      const reader = new FileReader();
      reader.onload = (e) => {
        this.loadProjectJSON(e.target.result);
      };
      reader.readAsText(file);
    } else if (isSvg) {
      const reader = new FileReader();
      reader.onload = (e) => {
        this.importSvgString(e.target.result, dropCoords);
      };
      reader.readAsText(file);
    } else {
      // Import bitmap as image element into vector canvas
      const reader = new FileReader();
      reader.onload = (e) => {
        this.importImageFromDataUrl(e.target.result, dropCoords);
      };
      reader.readAsDataURL(file);
    }
  }

  importSvgString(svgText, dropCoords = null) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgText, 'image/svg+xml');
      const importedSvg = doc.querySelector('svg');
      if (importedSvg) {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.innerHTML = importedSvg.innerHTML;
        
        // Positioning
        if (dropCoords) {
          g.setAttribute('transform', `translate(${dropCoords.x}, ${dropCoords.y})`);
        } else {
          g.setAttribute('transform', 'translate(50, 50)');
        }

        this.canvas.objectsLayer.appendChild(g);
        this.tools.selectElement(g);
        this.tools.saveState();
        this.tools.updateObjectsTree();
      }
    } catch (err) {
      console.error("Erro ao importar SVG string:", err);
    }
  }

  importImageFromDataUrl(dataUrl, dropCoords = null) {
    const tempImg = new Image();
    tempImg.onload = () => {
      let naturalW = tempImg.naturalWidth || 300;
      let naturalH = tempImg.naturalHeight || 300;
      let finalDataUrl = dataUrl;

      // Otimização Inteligente de Memória (evita travamentos em fotos gigantes de celulares):
      // Reduz fotos com mais de 2400px para 2400px mantendo 100% da nitidez para decalque,
      // economizando até 90% de RAM no histórico de Undo/Redo.
      const MAX_RES = 2400;
      if (naturalW > MAX_RES || naturalH > MAX_RES) {
        try {
          const scale = Math.min(MAX_RES / naturalW, MAX_RES / naturalH);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(naturalW * scale);
          canvas.height = Math.round(naturalH * scale);
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(tempImg, 0, 0, canvas.width, canvas.height);
          finalDataUrl = canvas.toDataURL('image/jpeg', 0.92);
          naturalW = canvas.width;
          naturalH = canvas.height;
        } catch (e) {
          console.warn("Fallback para imagem original:", e);
        }
      }
      
      // Ajusta tamanho inicial de exibição na prancheta (max 500px)
      const maxDim = 500;
      let displayW = naturalW;
      let displayH = naturalH;
      if (displayW > maxDim || displayH > maxDim) {
        const ratio = Math.min(maxDim / displayW, maxDim / displayH);
        displayW = Math.round(displayW * ratio);
        displayH = Math.round(displayH * ratio);
      }

      let posX = dropCoords ? (dropCoords.x - displayW / 2) : 50;
      let posY = dropCoords ? (dropCoords.y - displayH / 2) : 50;
      if (posX < 0) posX = 20;
      if (posY < 0) posY = 20;

      const img = document.createElementNS('http://www.w3.org/2000/svg', 'image');
      img.setAttribute('href', finalDataUrl);
      img.setAttribute('x', posX);
      img.setAttribute('y', posY);
      img.setAttribute('width', displayW);
      img.setAttribute('height', displayH);
      img.setAttribute('preserveAspectRatio', 'none');

      this.canvas.objectsLayer.appendChild(img);
      this.tools.selectElement(img);
      this.tools.saveState();
      this.tools.updateObjectsTree();
    };
    tempImg.src = dataUrl;
  }

  // ============================================================
  // PILAR 2: PROJETO NATIVO (.2TDRAW) E AUTO-SAVE COM RECUPERAÇÃO
  // ============================================================
  initProjectOperations() {
    const btnSaveProject = document.getElementById('menu-save-project');
    const btnOpenFile = document.getElementById('menu-open-file');
    const btnSaveSvg = document.getElementById('menu-save-svg');
    const btnExportPdf = document.getElementById('menu-export-pdf');

    if (btnSaveProject) {
      btnSaveProject.addEventListener('click', () => {
        const defaultName = `2TDraw_Projeto_${Date.now()}`;
        this.saveProject(defaultName);
      });
    }

    if (btnOpenFile) {
      btnOpenFile.addEventListener('click', () => {
        this.openProjectDialog();
      });
    }

    if (btnSaveSvg) {
      btnSaveSvg.addEventListener('click', () => {
        this.exportSVG(`2TDraw_Vetor_${Date.now()}`, 'page');
      });
    }

    if (btnExportPdf) {
      btnExportPdf.addEventListener('click', () => {
        this.printDocument();
      });
    }
  }

  async saveProject(filename = 'MeuProjeto') {
    if (this.tools && this.tools.inlineTextEditor) this.tools.commitInlineTextEdit();

    const projectData = {
      format: '2TDRAW',
      version: '2.0',
      timestamp: Date.now(),
      page: {
        preset: this.canvas.pagePreset || 'A4',
        orientation: this.canvas.pageOrientation || 'portrait',
        widthMM: this.canvas.pageWidthMM,
        heightMM: this.canvas.pageHeightMM,
        unit: this.canvas.unit || 'mm'
      },
      objects: this.canvas.objectsLayer ? this.canvas.objectsLayer.innerHTML : '',
      guidelines: this.canvas.guidelinesLayer ? this.canvas.guidelinesLayer.innerHTML : '',
      defs: this.canvas.svg.querySelector('defs') ? this.canvas.svg.querySelector('defs').innerHTML : ''
    };

    const jsonStr = JSON.stringify(projectData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const finalName = filename.toLowerCase().endsWith('.2tdraw') ? filename : `${filename}.2tdraw`;
    await this.saveExportedFile(blob, finalName, '2tdraw');
  }

  async openProjectDialog() {
    // 1. PyWebView Desktop Native Dialog
    if (window.pywebview && window.pywebview.api && window.pywebview.api.open_file_dialog) {
      try {
        const res = await window.pywebview.api.open_file_dialog();
        if (res && res.success && res.content) {
          if (res.ext === '.2tdraw' || (res.type === 'text' && res.content.includes('"format": "2TDRAW"'))) {
            this.loadProjectJSON(res.content);
          } else if (res.ext === '.svg') {
            this.importSvgString(res.content);
          } else if (res.type === 'binary' && res.content.startsWith('data:image')) {
            this.importImageFromDataUrl(res.content);
          }
          return;
        } else if (res && res.cancelled) {
          return;
        }
      } catch (err) {
        console.warn("Erro ao abrir via pywebview:", err);
      }
    }

    // 2. Web Fallback via Input File
    const fileInput = document.getElementById('native-open-file-input');
    if (fileInput) {
      fileInput.value = '';
      fileInput.onchange = (e) => {
        const file = e.target.files[0];
        if (file) {
          this.importFile(file);
        }
      };
      fileInput.click();
    }
  }

  loadProjectJSON(jsonStr) {
    try {
      const data = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
      if (!data || data.format !== '2TDRAW') {
        alert("Formato de arquivo incompatível. O arquivo deve ser um projeto .2tdraw válido.");
        return false;
      }

      // 1. Restaurar configurações da página
      if (data.page) {
        this.canvas.pageWidthMM = data.page.widthMM || 210;
        this.canvas.pageHeightMM = data.page.heightMM || 297;
        this.canvas.pagePreset = data.page.preset || 'A4';
        this.canvas.pageOrientation = data.page.orientation || 'portrait';
        this.canvas.unit = data.page.unit || 'mm';

        this.canvas.updatePageDimensions();

        const presetSel = document.getElementById('prop-page-preset');
        if (presetSel && data.page.preset) presetSel.value = data.page.preset;
        const wInput = document.getElementById('page-w-input');
        const hInput = document.getElementById('page-h-input');
        if (wInput) wInput.value = this.canvas.pageWidthMM;
        if (hInput) hInput.value = this.canvas.pageHeightMM;
      }

      // 2. Restaurar defs auxiliares
      if (data.defs && this.canvas.svg.querySelector('defs')) {
        const currentDefs = this.canvas.svg.querySelector('defs');
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = data.defs;
        Array.from(tempDiv.children).forEach(child => {
          if (child.id && !currentDefs.querySelector(`#${child.id}`)) {
            currentDefs.appendChild(child.cloneNode(true));
          }
        });
      }

      // 3. Restaurar camadas de objetos e linhas-guia
      if (data.objects !== undefined && this.canvas.objectsLayer) {
        this.canvas.objectsLayer.innerHTML = data.objects;
      }
      if (data.guidelines !== undefined && this.canvas.guidelinesLayer) {
        this.canvas.guidelinesLayer.innerHTML = data.guidelines;
      }

      // 4. Limpar seleção e atualizar dockers
      if (this.tools) {
        this.tools.clearSelection();
        this.tools.saveState();
        this.tools.updateObjectsTree();
      }

      this.showSuccessToast("Projeto .2tdraw carregado com sucesso!", false);
      return true;
    } catch (err) {
      console.error("Erro ao carregar projeto 2TDRAW:", err);
      alert("Não foi possível abrir o projeto. O arquivo pode estar corrompido.");
      return false;
    }
  }

  setupAutoSave() {
    this._autoSaveTimer = null;
    const triggerAutoSave = () => {
      if (this._autoSaveTimer) clearTimeout(this._autoSaveTimer);
      this._autoSaveTimer = setTimeout(() => {
        try {
          if (!this.canvas.objectsLayer || this.canvas.objectsLayer.children.length === 0) return;
          const projectData = {
            format: '2TDRAW',
            version: '2.0',
            timestamp: Date.now(),
            page: {
              preset: this.canvas.pagePreset || 'A4',
              orientation: this.canvas.pageOrientation || 'portrait',
              widthMM: this.canvas.pageWidthMM,
              heightMM: this.canvas.pageHeightMM,
              unit: this.canvas.unit || 'mm'
            },
            objects: this.canvas.objectsLayer.innerHTML,
            guidelines: this.canvas.guidelinesLayer ? this.canvas.guidelinesLayer.innerHTML : '',
            defs: this.canvas.svg.querySelector('defs') ? this.canvas.svg.querySelector('defs').innerHTML : ''
          };
          localStorage.setItem('2tdraw_autosave_data', JSON.stringify(projectData));
          localStorage.setItem('2tdraw_autosave_time', Date.now().toString());
        } catch (e) {
          // localStorage full ou bloqueado
        }
      }, 3000);
    };

    if (this.canvas.objectsLayer && window.MutationObserver) {
      const observer = new MutationObserver(() => triggerAutoSave());
      observer.observe(this.canvas.objectsLayer, { childList: true });
    }

    this.triggerAutoSave = triggerAutoSave;
    setTimeout(() => this.checkAutoSaveRecovery(), 800);
  }

  checkAutoSaveRecovery() {
    try {
      const savedData = localStorage.getItem('2tdraw_autosave_data');
      const savedTime = localStorage.getItem('2tdraw_autosave_time');
      if (savedData && savedTime) {
        const parsed = JSON.parse(savedData);
        if (parsed && parsed.objects && parsed.objects.trim().length > 30) {
          const bar = document.getElementById('autosave-recovery-bar');
          const btnRecover = document.getElementById('btn-recover-autosave');
          const btnDiscard = document.getElementById('btn-discard-autosave');
          if (bar) {
            bar.style.display = 'flex';
            if (btnRecover) {
              btnRecover.onclick = () => {
                this.loadProjectJSON(parsed);
                bar.style.display = 'none';
              };
            }
            if (btnDiscard) {
              btnDiscard.onclick = () => {
                localStorage.removeItem('2tdraw_autosave_data');
                localStorage.removeItem('2tdraw_autosave_time');
                bar.style.display = 'none';
              };
            }
          }
        }
      }
    } catch (e) {}
  }

  // ============================================================
  // PILAR 3: IMPRESSÃO EM MOSAICO / PÔSTER (DECALQUES GRANDES)
  // ============================================================
  initTilePrintModal() {
    const modal = document.getElementById('tile-print-modal');
    const btnMenuTile = document.getElementById('menu-tile-print');
    const btnClose = document.getElementById('btn-close-tile-print');
    const btnCancel = document.getElementById('btn-cancel-tile-print');
    const btnConfirm = document.getElementById('btn-confirm-tile-print');

    const paperSizeSel = document.getElementById('tile-paper-size');
    const overlapSlider = document.getElementById('tile-overlap-slider');
    const overlapVal = document.getElementById('tile-overlap-val');
    const scopeSel = document.getElementById('tile-print-scope');

    if (btnMenuTile) {
      btnMenuTile.addEventListener('click', () => {
        this.updateTilePrintPreview();
        modal.style.display = 'flex';
      });
    }

    if (btnClose) btnClose.addEventListener('click', () => modal.style.display = 'none');
    if (btnCancel) btnCancel.addEventListener('click', () => modal.style.display = 'none');

    if (overlapSlider && overlapVal) {
      overlapSlider.addEventListener('input', (e) => {
        overlapVal.textContent = `${e.target.value} mm`;
        this.updateTilePrintPreview();
      });
    }

    if (paperSizeSel) paperSizeSel.addEventListener('change', () => this.updateTilePrintPreview());
    if (scopeSel) scopeSel.addEventListener('change', () => this.updateTilePrintPreview());

    if (btnConfirm) {
      btnConfirm.addEventListener('click', () => {
        const paperSize = paperSizeSel?.value || 'A4';
        const overlapMM = parseFloat(overlapSlider?.value || '10');
        const scope = scopeSel?.value || 'drawing';
        const printCrosshairs = document.getElementById('tile-chk-crosshairs')?.checked ?? true;
        const printLabels = document.getElementById('tile-chk-labels')?.checked ?? true;

        modal.style.display = 'none';
        this.printTiledDocument(paperSize, overlapMM, scope, printCrosshairs, printLabels);
      });
    }
  }

  getPaperDimensionsMM(paperType) {
    const sizes = {
      'A4': { width: 210, height: 297 },
      'A3': { width: 297, height: 420 },
      'Letter': { width: 215.9, height: 279.4 }
    };
    return sizes[paperType] || sizes['A4'];
  }

  getTileBoundingBox(scope = 'drawing') {
    if (scope === 'selection' && this.tools && this.tools.selectedElements.length > 0) {
      const b = this.tools.getSelectionBBox();
      if (b && b.width > 0 && b.height > 0) {
        return { x: b.x, y: b.y, width: b.width, height: b.height, isFiltered: true };
      }
    }

    if (scope === 'drawing' && this.canvas.objectsLayer && this.canvas.objectsLayer.children.length > 0) {
      try {
        const b = this.canvas.objectsLayer.getBBox();
        if (b && b.width > 0 && b.height > 0) {
          return { x: b.x, y: b.y, width: b.width, height: b.height, isFiltered: false };
        }
      } catch (e) {}
    }

    const pageWPx = this.canvas.toPx(this.canvas.pageWidthMM, 'mm');
    const pageHPx = this.canvas.toPx(this.canvas.pageHeightMM, 'mm');
    return { x: 0, y: 0, width: pageWPx, height: pageHPx, isFiltered: false };
  }

  calculateTileGrid(artWidthMM, artHeightMM, paperWidthMM, paperHeightMM, overlapMM) {
    const tol = 2.0; // Tolerância de 2mm para não estourar coluna desnecessária

    let cols = 1;
    if (artWidthMM > (paperWidthMM + tol)) {
      const usableW = Math.max(10, paperWidthMM - overlapMM);
      cols = 1 + Math.ceil((artWidthMM - paperWidthMM) / usableW);
    }

    let rows = 1;
    if (artHeightMM > (paperHeightMM + tol)) {
      const usableH = Math.max(10, paperHeightMM - overlapMM);
      rows = 1 + Math.ceil((artHeightMM - paperHeightMM) / usableH);
    }

    return { cols, rows };
  }

  updateTilePrintPreview() {
    const paperSize = document.getElementById('tile-paper-size')?.value || 'A4';
    const overlapMM = parseFloat(document.getElementById('tile-overlap-slider')?.value || '10');
    const scope = document.getElementById('tile-print-scope')?.value || 'drawing';

    const box = this.getTileBoundingBox(scope);
    const artWidthMM = box.width / this.canvas.MM_TO_PX;
    const artHeightMM = box.height / this.canvas.MM_TO_PX;

    const paper = this.getPaperDimensionsMM(paperSize);
    const { cols, rows } = this.calculateTileGrid(artWidthMM, artHeightMM, paper.width, paper.height, overlapMM);
    const totalPages = cols * rows;

    const dimsEl = document.getElementById('tile-artwork-dims');
    const pagesEl = document.getElementById('tile-pages-count');
    const gridEl = document.getElementById('tile-grid-preview');

    if (dimsEl) dimsEl.textContent = `${(artWidthMM / 10).toFixed(1)} x ${(artHeightMM / 10).toFixed(1)} cm`;
    if (pagesEl) pagesEl.textContent = `${totalPages} Folha${totalPages > 1 ? 's' : ''} ${paperSize} (${cols} Col × ${rows} Lin)`;

    if (gridEl) {
      gridEl.innerHTML = '';
      const table = document.createElement('div');
      table.className = 'tile-grid-table';
      table.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;

      let pageNum = 1;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cell = document.createElement('div');
          cell.className = 'tile-grid-cell';
          cell.innerHTML = `Folha ${pageNum}<span>(${c + 1}, ${r + 1})</span>`;
          table.appendChild(cell);
          pageNum++;
        }
      }
      gridEl.appendChild(table);
    }
  }

  printTiledDocument(paperSize, overlapMM, scope, printCrosshairs, printLabels) {
    if (this.tools && this.tools.inlineTextEditor) this.tools.commitInlineTextEdit();
    this.tools.clearSelection();

    const box = this.getTileBoundingBox(scope);
    const paper = this.getPaperDimensionsMM(paperSize);

    const artWidthMM = box.width / this.canvas.MM_TO_PX;
    const artHeightMM = box.height / this.canvas.MM_TO_PX;

    const { cols, rows } = this.calculateTileGrid(artWidthMM, artHeightMM, paper.width, paper.height, overlapMM);
    const totalPages = cols * rows;

    const usableWMM = Math.max(10, paper.width - overlapMM);
    const usableHMM = Math.max(10, paper.height - overlapMM);

    const usableWPx = usableWMM * this.canvas.MM_TO_PX;
    const usableHPx = usableHMM * this.canvas.MM_TO_PX;
    const paperWPx = paper.width * this.canvas.MM_TO_PX;
    const paperHPx = paper.height * this.canvas.MM_TO_PX;
    const overlapPx = overlapMM * this.canvas.MM_TO_PX;

    // Cálculo exato de enquadramento centralizado:
    // O total coberto pelas folhas nas dimensões do papel:
    const totalSpanWPx = paperWPx + (cols - 1) * usableWPx;
    const totalSpanHPx = paperHPx + (rows - 1) * usableHPx;

    const extraWPx = Math.max(0, totalSpanWPx - box.width);
    const extraHPx = Math.max(0, totalSpanHPx - box.height);

    // startX e startY centralizam perfeitamente a imagem no bloco de páginas impresso
    const startX = box.x - (extraWPx / 2);
    const startY = box.y - (extraHPx / 2);

    const defs = this.canvas.svg.querySelector('defs');
    const defsHtml = defs ? defs.outerHTML : '';
    const objectsHtml = this.canvas.objectsLayer ? this.canvas.objectsLayer.innerHTML : '';

    let pagesHtml = '';
    let pageCounter = 1;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const sliceX = startX + c * usableWPx;
        const sliceY = startY + r * usableHPx;

        // Guias de encaixe e cruzes de alinhamento nas emendas exatas
        let overlayGuides = '';
        if (printCrosshairs) {
          const crossSize = 14;
          let seamElements = '';

          // 1. Emenda Vertical de Linhas (Se houver folha abaixo)
          if (r < rows - 1) {
            const cutY = paperHPx - overlapPx;
            const seamMidY = paperHPx - (overlapPx / 2);
            const markXs = [25 * this.canvas.MM_TO_PX, paperWPx / 2, paperWPx - (25 * this.canvas.MM_TO_PX)];

            // Linha tracejada de corte
            seamElements += `<line x1="0" y1="${cutY}" x2="${paperWPx}" y2="${cutY}" stroke="#e11d48" stroke-dasharray="6,4" stroke-width="1.2" />`;
            seamElements += `<text x="${paperWPx / 2}" y="${cutY - 5}" font-family="sans-serif" font-size="9px" fill="#e11d48" text-anchor="middle" font-weight="bold">LINHA DE CORTE / EMENDA (SOBREPOR NA FOLHA ${pageCounter + cols})</text>`;

            // Cruzes no centro da faixa de sobreposição
            markXs.forEach(mx => {
              seamElements += `
                <line x1="${mx - crossSize}" y1="${seamMidY}" x2="${mx + crossSize}" y2="${seamMidY}" stroke="#e11d48" stroke-width="1.5" />
                <line x1="${mx}" y1="${seamMidY - crossSize}" x2="${mx}" y2="${seamMidY + crossSize}" stroke="#e11d48" stroke-width="1.5" />
                <circle cx="${mx}" cy="${seamMidY}" r="4" fill="none" stroke="#e11d48" stroke-width="1" />
              `;
            });
          }

          // 2. Emenda Vertical Superior (Se for uma folha com folha anterior acima)
          if (r > 0) {
            const pasteLimitY = overlapPx;
            const seamMidY = overlapPx / 2;
            const markXs = [25 * this.canvas.MM_TO_PX, paperWPx / 2, paperWPx - (25 * this.canvas.MM_TO_PX)];

            // Linha guia de colagem
            seamElements += `<line x1="0" y1="${pasteLimitY}" x2="${paperWPx}" y2="${pasteLimitY}" stroke="#2563eb" stroke-dasharray="4,4" stroke-width="1" />`;
            seamElements += `<text x="${paperWPx / 2}" y="${pasteLimitY + 12}" font-family="sans-serif" font-size="9px" fill="#2563eb" text-anchor="middle" font-weight="bold">ÁREA DE COLAGEM (ENCAIXAR FOLHA ${pageCounter - cols} AQUI)</text>`;

            // Cruzes que casam exatamente com as cruzes da folha acima
            markXs.forEach(mx => {
              seamElements += `
                <line x1="${mx - crossSize}" y1="${seamMidY}" x2="${mx + crossSize}" y2="${seamMidY}" stroke="#2563eb" stroke-width="1.5" />
                <line x1="${mx}" y1="${seamMidY - crossSize}" x2="${mx}" y2="${seamMidY + crossSize}" stroke="#2563eb" stroke-width="1.5" />
                <circle cx="${mx}" cy="${seamMidY}" r="4" fill="none" stroke="#2563eb" stroke-width="1" />
              `;
            });
          }

          // 3. Emenda Horizontal de Colunas (Se houver folha à direita)
          if (c < cols - 1) {
            const cutX = paperWPx - overlapPx;
            const seamMidX = paperWPx - (overlapPx / 2);
            const markYs = [25 * this.canvas.MM_TO_PX, paperHPx / 2, paperHPx - (25 * this.canvas.MM_TO_PX)];

            seamElements += `<line x1="${cutX}" y1="0" x2="${cutX}" y2="${paperHPx}" stroke="#e11d48" stroke-dasharray="6,4" stroke-width="1.2" />`;
            markYs.forEach(my => {
              seamElements += `
                <line x1="${seamMidX - crossSize}" y1="${my}" x2="${seamMidX + crossSize}" y2="${my}" stroke="#e11d48" stroke-width="1.5" />
                <line x1="${seamMidX}" y1="${my - crossSize}" x2="${seamMidX}" y2="${my + crossSize}" stroke="#e11d48" stroke-width="1.5" />
                <circle cx="${seamMidX}" cy="${my}" r="4" fill="none" stroke="#e11d48" stroke-width="1" />
              `;
            });
          }

          // 4. Emenda Horizontal Esquerda (Se for uma folha com folha anterior à esquerda)
          if (c > 0) {
            const pasteLimitX = overlapPx;
            const seamMidX = overlapPx / 2;
            const markYs = [25 * this.canvas.MM_TO_PX, paperHPx / 2, paperHPx - (25 * this.canvas.MM_TO_PX)];

            seamElements += `<line x1="${pasteLimitX}" y1="0" x2="${pasteLimitX}" y2="${paperHPx}" stroke="#2563eb" stroke-dasharray="4,4" stroke-width="1" />`;
            markYs.forEach(my => {
              seamElements += `
                <line x1="${seamMidX - crossSize}" y1="${my}" x2="${seamMidX + crossSize}" y2="${my}" stroke="#2563eb" stroke-width="1.5" />
                <line x1="${seamMidX}" y1="${my - crossSize}" x2="${seamMidX}" y2="${my + crossSize}" stroke="#2563eb" stroke-width="1.5" />
                <circle cx="${seamMidX}" cy="${my}" r="4" fill="none" stroke="#2563eb" stroke-width="1" />
              `;
            });
          }

          overlayGuides = `<g id="tile-registration-guides">${seamElements}</g>`;
        }

        const labelText = printLabels ? `
          <div style="position: absolute; bottom: 3mm; left: 8mm; font-family: monospace, sans-serif; font-size: 8.5pt; color: #333; z-index: 10;">
            <b>2T DRAW — Folha ${pageCounter} de ${totalPages}</b> (Coluna ${c + 1} de ${cols}, Linha ${r + 1} de ${rows}) | Sobreposição: ${overlapMM}mm
          </div>
        ` : '';

        pagesHtml += `
          <div class="tile-print-page" style="page-break-after: always; width: ${paper.width}mm; height: ${paper.height}mm; position: relative; overflow: hidden; background: #ffffff;">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="${sliceX} ${sliceY} ${paperWPx} ${paperHPx}" width="100%" height="100%">
              ${defsHtml}
              <g id="content-layer">
                ${objectsHtml}
              </g>
              ${overlayGuides}
            </svg>
            ${labelText}
          </div>
        `;
        pageCounter++;
      }
    }

    let printIframe = document.getElementById('print-sandbox-iframe');
    if (!printIframe) {
      printIframe = document.createElement('iframe');
      printIframe.id = 'print-sandbox-iframe';
      printIframe.style.position = 'fixed';
      printIframe.style.right = '0';
      printIframe.style.bottom = '0';
      printIframe.style.width = '0';
      printIframe.style.height = '0';
      printIframe.style.border = '0';
      printIframe.style.opacity = '0';
      printIframe.style.pointerEvents = 'none';
      document.body.appendChild(printIframe);
    }

    const doc = printIframe.contentWindow.document;
    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>2T Draw - Impressão em Mosaico</title>
          <style>
            @page {
              size: ${paper.width}mm ${paper.height}mm portrait;
              margin: 0;
            }
            * {
              box-sizing: border-box;
            }
            html, body {
              margin: 0;
              padding: 0;
              background: #ffffff;
            }
            .tile-print-page {
              page-break-after: always;
              page-break-inside: avoid;
            }
          </style>
        </head>
        <body>
          ${pagesHtml}
        </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      try {
        printIframe.contentWindow.focus();
        printIframe.contentWindow.print();
      } catch (err) {
        window.print();
      }
    }, 300);
  }
}
