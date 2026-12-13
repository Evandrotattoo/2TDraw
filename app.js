/**
 * 2T Draw — Main Application Orchestrator
 * Links Canvas Engine, Tool Engine, Color Palette, and Exporter together.
 * Sets up Top Menu actions, page presets, and UI events.
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. Initialize Engines
  const canvas = new DrawCanvas();
  const tools = new DrawTools(canvas);
  const palette = new CorelPalette(canvas, tools);
  tools.setPalette(palette);
  const exporter = new DrawExporter(canvas, tools);

  // Global App Registry for Cross-Module Interactivity
  window.app = { canvas, tools, palette, exporter };

  // 2. Initialize Page Preset Dropdown & Orientations
  const presetSelect = document.getElementById('sel-page-preset');
  if (presetSelect) {
    presetSelect.addEventListener('change', (e) => {
      canvas.setPagePreset(e.target.value);
    });
  }

  const btnPortrait = document.getElementById('btn-orient-portrait');
  const btnLandscape = document.getElementById('btn-orient-landscape');
  if (btnPortrait) btnPortrait.addEventListener('click', () => canvas.setOrientation('portrait'));
  if (btnLandscape) btnLandscape.addEventListener('click', () => canvas.setOrientation('landscape'));

  // Custom Page width / height input listeners
  const pageWInput = document.getElementById('page-width-input');
  const pageHInput = document.getElementById('page-height-input');
  if (pageWInput && pageHInput) {
    const onDimChange = () => {
      canvas.pageWidthMM = parseFloat(pageWInput.value) || 210;
      canvas.pageHeightMM = parseFloat(pageHInput.value) || 297;
      canvas.initCanvasSize();
    };
    pageWInput.addEventListener('change', onDimChange);
    pageHInput.addEventListener('change', onDimChange);
  }

  // 3. Floating Zoom Buttons
  document.getElementById('btn-zoom-plus')?.addEventListener('click', () => canvas.zoomIn());
  document.getElementById('btn-zoom-minus')?.addEventListener('click', () => canvas.zoomOut());
  document.getElementById('btn-zoom-reset')?.addEventListener('click', () => canvas.zoomFit());

  // 4. File Operations (New, Open, Save, Print)
  const fileInput = document.getElementById('file-input');
  if (fileInput) {
    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        exporter.importFile(e.target.files[0]);
      }
    });
  }

  // ============================================================
  // DRAG AND DROP (Arraste e Solte de Imagens / Vetores)
  // ============================================================
  const dragOverlay = document.getElementById('window-drag-overlay');
  let dragCounter = 0;

  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragCounter++;
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
      if (dragOverlay) dragOverlay.classList.add('active');
    }
  });

  window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragCounter--;
    if (dragCounter <= 0) {
      dragCounter = 0;
      if (dragOverlay) dragOverlay.classList.remove('active');
    }
  });

  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  });

  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragCounter = 0;
    if (dragOverlay) dragOverlay.classList.remove('active');

    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files = Array.from(e.dataTransfer.files);
      const pt = canvas.clientToSvg(e.clientX, e.clientY);
      
      files.forEach((file, idx) => {
        const offsetPt = {
          x: pt.x + (idx * 20),
          y: pt.y + (idx * 20)
        };
        exporter.importFile(file, offsetPt);
      });
    }
  });

  document.getElementById('btn-quick-new')?.addEventListener('click', () => {
    if (confirm('Deseja iniciar um novo documento em branco? As alterações não salvas serão perdidas.')) {
      canvas.objectsLayer.innerHTML = '';
      tools.clearSelection();
      tools.saveState();
      tools.updateObjectsTree();
    }
  });

  document.getElementById('menu-new')?.addEventListener('click', () => {
    if (confirm('Deseja iniciar um novo documento em branco? As alterações não salvas serão perdidas.')) {
      canvas.objectsLayer.innerHTML = '';
      tools.clearSelection();
      tools.saveState();
      tools.updateObjectsTree();
    }
  });

  // Salvar Projeto (.2tdraw) e Abrir
  document.getElementById('btn-quick-save')?.addEventListener('click', () => {
    exporter.saveProject(`2TDraw_Projeto_${Date.now()}`);
  });

  document.getElementById('btn-quick-open')?.addEventListener('click', () => {
    exporter.openProjectDialog();
  });

  document.getElementById('menu-open-file')?.addEventListener('click', () => {
    exporter.openProjectDialog();
  });

  document.getElementById('menu-save-project')?.addEventListener('click', () => {
    exporter.saveProject(`2TDraw_Projeto_${Date.now()}`);
  });

  document.getElementById('menu-save-svg')?.addEventListener('click', () => {
    exporter.exportSVG(`2TDraw_Vetor_${Date.now()}`);
  });

  document.getElementById('menu-export-png')?.addEventListener('click', () => {
    document.getElementById('btn-quick-export')?.click();
  });

  document.getElementById('btn-quick-print')?.addEventListener('click', () => {
    exporter.printDocument();
  });

  document.getElementById('menu-export-pdf')?.addEventListener('click', () => {
    exporter.printDocument();
  });

  document.getElementById('btn-quick-undo')?.addEventListener('click', () => tools.undo());
  document.getElementById('btn-quick-redo')?.addEventListener('click', () => tools.redo());

  // 5. Help & About Modals
  const helpModal = document.getElementById('help-modal');
  document.getElementById('menu-shortcuts-help')?.addEventListener('click', () => {
    if (helpModal) helpModal.style.display = 'flex';
  });
  document.getElementById('btn-close-help')?.addEventListener('click', () => {
    if (helpModal) helpModal.style.display = 'none';
  });
  document.getElementById('btn-close-help-confirm')?.addEventListener('click', () => {
    if (helpModal) helpModal.style.display = 'none';
  });

  document.getElementById('menu-about')?.addEventListener('click', () => {
    alert('2T Draw — Editor Gráfico Vetorial Profissional\nDesenvolvido para 2T Studio\nTodos os direitos reservados.');
  });

  // Fit page on initial load
  setTimeout(() => {
    canvas.zoomFit();
  }, 100);
});
