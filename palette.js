/**
 * 2T Draw — CorelDRAW Style Vertical Color Palette
 * Left-click = Set Fill Color
 * Right-click = Set Outline / Stroke Color
 * Swatches include: None (Transparent), CMYK print primaries,
 * Corel classic swatches, and 2T Neon Metallic palette.
 */

class CorelPalette {
  constructor(canvasEngine, toolsEngine) {
    this.canvas = canvasEngine;
    this.tools = toolsEngine;
    this.container = document.getElementById('swatches-container');
    
    this.currentFill = '#00e5ff'; // Default 2T Cyan
    this.currentStroke = '#000000'; // Default Black outline (visible on white canvas)
    
    this.colors = [
      'none',           // No fill / No stroke
      '#000000',        // Black
      '#1a1a1a',
      '#333333',
      '#4d4d4d',
      '#666666',
      '#808080',
      '#999999',
      '#b3b3b3',
      '#cccccc',
      '#e6e6e6',
      '#ffffff',        // White
      
      // 2T STUDIO NEON SPECIALS
      '#00e5ff',        // 2T Neon Cyan
      '#00b4d8',        // Cyan Deep
      '#05ffa1',        // Neon Green
      '#39ff14',        // Lime Acid
      '#ff2a6d',        // Neon Pink / Magenta
      '#ff007f',        // Electric Rose
      '#9b5de5',        // Neon Purple
      '#f15bb5',        // Bubblegum
      '#ffb703',        // Neon Gold / Yellow
      '#fb5607',        // Neon Orange
      
      // COREL CLASSIC / CMYK BASICS
      '#e60000',        // Pure Red
      '#cc0000',
      '#990000',
      '#ff8000',        // Orange
      '#ffcc00',        // Yellow
      '#00cc00',        // Green
      '#006600',        // Dark Green
      '#00cccc',        // Cyan
      '#0066cc',        // Blue
      '#0000cc',        // Royal Blue
      '#000066',        // Navy
      '#6600cc',        // Violet
      '#cc00cc',        // Magenta
      '#990066',        // Maroon
      '#663300',        // Brown
      '#8d5524',        // Tattoo Skin Tone 1
      '#c68642',        // Tattoo Skin Tone 2
      '#e0ac69',        // Tattoo Skin Tone 3
      '#f1c27d',        // Tattoo Skin Tone 4
      '#ffdbac'         // Tattoo Skin Tone 5
    ];
    
    this.renderSwatches();
    this.bindEvents();
    this.updateIndicators();
  }

  renderSwatches() {
    this.container.innerHTML = '';
    
    this.colors.forEach((hex) => {
      const swatch = document.createElement('div');
      swatch.className = 'color-swatch-item';
      
      if (hex === 'none') {
        swatch.classList.add('swatch-none');
        swatch.title = 'Sem Preenchimento / Sem Contorno (None)';
        swatch.dataset.color = 'none';
      } else {
        swatch.style.backgroundColor = hex;
        swatch.title = `${hex} (Esq: Preenchimento | Dir: Contorno)`;
        swatch.dataset.color = hex;
      }

      // Left-click: Fill
      swatch.addEventListener('click', (e) => {
        e.preventDefault();
        this.setFill(hex);
      });

      // Right-click: Stroke
      swatch.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.setStroke(hex);
      });

      this.container.appendChild(swatch);
    });
  }

  setFill(color) {
    this.currentFill = color;
    this.updateIndicators();
    
    if (this.tools && this.tools.editingTextElement) {
      this.tools.editingTextElement.setAttribute('fill', color);
      if (this.tools.inlineTextEditor) this.tools.inlineTextEditor.style.color = color;
    }

    // Apply immediately to selected objects
    if (this.tools && this.tools.selectedElements.length > 0) {
      this.tools.selectedElements.forEach(el => {
        if (color === 'none') {
          el.setAttribute('fill', 'none');
        } else {
          const tag = el.tagName.toLowerCase();
          const d = el.getAttribute('d') || '';
          const isOpenPath = (tag === 'path' && !d.toUpperCase().includes('Z'));
          // Se for uma linha/curva aberta, clique na paleta altera a cor do traço (stroke), nunca preenche com fundo sólido
          if (isOpenPath) {
            el.setAttribute('stroke', color);
            el.setAttribute('fill', 'none');
          } else {
            el.setAttribute('fill', color);
          }
        }
      });
      this.tools.saveState();
    }
  }

  setStroke(color) {
    this.currentStroke = color;
    this.updateIndicators();
    
    if (this.tools && this.tools.editingTextElement) {
      this.tools.editingTextElement.setAttribute('stroke', color);
    }

    // Apply immediately to selected objects
    if (this.tools && this.tools.selectedElements.length > 0) {
      this.tools.selectedElements.forEach(el => {
        if (color === 'none') {
          el.setAttribute('stroke', 'none');
        } else {
          el.setAttribute('stroke', color);
          if (!el.getAttribute('stroke-width') || el.getAttribute('stroke-width') === '0') {
            el.setAttribute('stroke-width', '2');
          }
        }
      });
      this.tools.saveState();
    }
  }

  updateIndicators() {
    // Toolbox swatch preview
    const tFill = document.getElementById('toolbox-fill-swatch');
    const tStroke = document.getElementById('toolbox-stroke-swatch');
    const sFill = document.getElementById('status-fill-indicator');
    const sStroke = document.getElementById('status-stroke-indicator');

    const applyStyle = (box, color) => {
      if (!box) return;
      if (color === 'none') {
        box.style.backgroundColor = '#fff';
        box.classList.add('swatch-none');
      } else {
        box.classList.remove('swatch-none');
        box.style.backgroundColor = color;
      }
    };

    applyStyle(tFill, this.currentFill);
    applyStyle(tStroke, this.currentStroke);
    applyStyle(sFill, this.currentFill);
    applyStyle(sStroke, this.currentStroke);
  }

  bindEvents() {
    const nativePicker = document.getElementById('native-color-picker');
    if (nativePicker) {
      nativePicker.addEventListener('input', (e) => {
        this.setFill(e.target.value);
      });
    }

    // Swatches inside toolbox can be clicked to swap
    const activeSwatches = document.querySelector('.active-color-swatches');
    if (activeSwatches) {
      activeSwatches.addEventListener('click', () => {
        // Swap fill and stroke
        const tmp = this.currentFill;
        this.currentFill = this.currentStroke;
        this.currentStroke = tmp;
        this.updateIndicators();
        
        if (this.tools && this.tools.selectedElements.length > 0) {
          this.setFill(this.currentFill);
          this.setStroke(this.currentStroke);
        }
      });
    }
  }
}
