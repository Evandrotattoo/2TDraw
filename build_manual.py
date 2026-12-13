# -*- coding: utf-8 -*-
"""
Gerador Oficial do Manual do Usuário 2T DRAW
Criação automatizada de PDF de alta fidelidade com ReportLab
"""

import os
import sys
from reportlab.lib.pagesizes import A4
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Image as RLImage, Table, TableStyle, PageBreak, HRFlowable, KeepTogether
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, total_pages):
        if self._pageNumber == 1:
            # Capa não recebe cabeçalho/rodapé
            return

        self.saveState()
        self.setFont("Helvetica-Bold", 8)
        self.setFillColor(colors.HexColor("#475569"))

        # Cabeçalho
        self.drawString(50, 800, "2T DRAW — GUIA OFICIAL DO USUÁRIO")
        self.drawRightString(545, 800, "SOFTWARE VETORIAL PARA TATTOO & DESIGN")
        self.setStrokeColor(colors.HexColor("#cbd5e1"))
        self.setLineWidth(0.6)
        self.line(50, 792, 545, 792)

        # Rodapé
        self.line(50, 48, 545, 48)
        self.setFont("Helvetica", 8)
        self.drawString(50, 36, "Copyright © 2T Studio — Todos os direitos reservados.")
        page_str = f"Página {self._pageNumber} de {total_pages}"
        self.drawRightString(545, 36, page_str)
        self.restoreState()


def create_manual(output_pdf_path, logo_path):
    doc = SimpleDocTemplate(
        output_pdf_path,
        pagesize=A4,
        leftMargin=50,
        rightMargin=50,
        topMargin=55,
        bottomMargin=55
    )

    styles = getSampleStyleSheet()

    # Cores de identidade
    c_primary = colors.HexColor("#0f172a")     # Slate dark
    c_accent = colors.HexColor("#0891b2")      # Cyan escuro
    c_cyan_bright = colors.HexColor("#06b6d4") # Cyan vibrante
    c_text = colors.HexColor("#1e293b")        # Slate text
    c_muted = colors.HexColor("#64748b")       # Cinza muted
    c_bg_light = colors.HexColor("#f8fafc")    # Fundo suave
    c_border = colors.HexColor("#e2e8f0")      # Borda

    # Estilos customizados
    title_cover = ParagraphStyle(
        'CoverTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=32,
        leading=38,
        textColor=colors.HexColor("#0f172a"),
        alignment=1
    )

    subtitle_cover = ParagraphStyle(
        'CoverSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=14,
        leading=20,
        textColor=c_accent,
        alignment=1
    )

    desc_cover = ParagraphStyle(
        'CoverDesc',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=16,
        textColor=c_muted,
        alignment=1
    )

    h1 = ParagraphStyle(
        'H1',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=18,
        leading=24,
        textColor=c_primary,
        spaceBefore=14,
        spaceAfter=6,
        keepWithNext=True
    )

    h2 = ParagraphStyle(
        'H2',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=12,
        leading=17,
        textColor=c_accent,
        spaceBefore=10,
        spaceAfter=4,
        keepWithNext=True
    )

    body = ParagraphStyle(
        'Body',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9.5,
        leading=14.5,
        textColor=c_text,
        spaceAfter=6
    )

    tip_box = ParagraphStyle(
        'TipBox',
        parent=styles['Normal'],
        fontName='Helvetica-Oblique',
        fontSize=9,
        leading=13.5,
        textColor=colors.HexColor("#0e7490"),
        backColor=colors.HexColor("#ecfeff"),
        borderColor=c_cyan_bright,
        borderWidth=1,
        borderPadding=8,
        spaceBefore=6,
        spaceAfter=8,
        borderRadius=4
    )

    story = []

    # ==========================
    # PÁGINA 1: CAPA
    # ==========================
    story.append(Spacer(1, 40))
    if os.path.exists(logo_path):
        story.append(RLImage(logo_path, width=140, height=140))
    story.append(Spacer(1, 24))

    story.append(Paragraph("2T <font color='#0891b2'>DRAW</font>", title_cover))
    story.append(Spacer(1, 8))
    story.append(Paragraph("MANUAL OFICIAL DO USUÁRIO & GUIA DE PRODUÇÃO", subtitle_cover))
    story.append(Spacer(1, 6))
    story.append(Paragraph("Editor Gráfico Vetorial Profissional voltado para Ilustração, Decalques de Tatuagem e Design Técnico", desc_cover))

    story.append(Spacer(1, 35))

    badge_data = [
        [
            Paragraph("<b>Versão do Software:</b> Edição Profissional", body),
            Paragraph("<b>Distribuição:</b> Instalador & Versão Portátil", body)
        ],
        [
            Paragraph("<b>Compatibilidade:</b> Windows 10 / 11 (64-bit)", body),
            Paragraph("<b>Padrão de Cores:</b> RGB / CMYK Vetorial / 300 DPI", body)
        ],
        [
            Paragraph("<b>Especialidade:</b> Decalques & Estúdio de Traço", body),
            Paragraph("<b>Suporte de Impressão:</b> Pôster / Mosaico Gigante A4", body)
        ]
    ]
    badge_table = Table(badge_data, colWidths=[240, 245])
    badge_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#f1f5f9")),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor("#cbd5e1")),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor("#e2e8f0")),
        ('TOPPADDING', (0,0), (-1,-1), 7),
        ('BOTTOMPADDING', (0,0), (-1,-1), 7),
        ('LEFTPADDING', (0,0), (-1,-1), 12),
        ('RIGHTPADDING', (0,0), (-1,-1), 12),
    ]))
    story.append(badge_table)

    story.append(Spacer(1, 45))
    story.append(Paragraph("<b>2T Studio Corporation — Linha Criativa Profissional</b><br/>Documento de referência técnica para artistas, tatuadores e designers gráficos.", desc_cover))
    story.append(PageBreak())

    # ==========================
    # PÁGINA 2: SUMÁRIO & APRESENTAÇÃO
    # ==========================
    story.append(Paragraph("1. Visão Geral e Apresentação do 2T Draw", h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=2, spaceAfter=8))
    story.append(Paragraph(
        "O <b>2T Draw</b> foi projetado para suprir a demanda por um software ágil, moderno e focado em precisão matemática vetorial. "
        "Combinando a familiaridade ergonômica de grandes suítes gráficas (como CorelDRAW e Adobe Illustrator) com ferramentas "
        "exclusivas dedicadas ao público da tatuagem e desenho técnico — como o <b>Estúdio de Traço e Decalque</b>, <b>Espelhamento Dinâmico em V</b> "
        "e <b>Impressão em Mosaico A4</b> — o 2T Draw entrega independência total na criação gráfica profissional.",
        body
    ))

    story.append(Paragraph("2. Formas de Distribuição: Instalador vs Portátil", h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=2, spaceAfter=8))
    
    dist_data = [
        [
            Paragraph("<b>Tipo de Pacote</b>", h2),
            Paragraph("<b>Descrição e Instruções de Uso</b>", h2)
        ],
        [
            Paragraph("<b>Instalador Oficial</b><br/>(Instalador_2TDraw_Setup.exe)", body),
            Paragraph("Recomendado para computadores fixos de estúdio. Cria atalhos na Área de Trabalho e no Menu Iniciar, associações automáticas e desinstalador limpo no Painel de Controle do Windows.", body)
        ],
        [
            Paragraph("<b>Versão Portátil</b><br/>(Pasta 2TDraw (Portatil))", body),
            Paragraph("Pode ser executada diretamente de um <b>Pendrive</b> ou disco externo sem necessidade de privilégios de administrador. Basta clicar duas vezes em <b>2TDraw.exe</b> para abrir imediatamente.", body)
        ]
    ]
    t_dist = Table(dist_data, colWidths=[160, 325])
    t_dist.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor("#e0f2fe")),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor("#94a3b8")),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor("#cbd5e1")),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(t_dist)

    story.append(Spacer(1, 12))
    story.append(Paragraph("3. Anatomia da Área de Trabalho", h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=2, spaceAfter=8))
    story.append(Paragraph("A interface do 2T Draw é dividida em 5 zonas estratégicas de alta produtividade:", body))

    ui_zones = [
        "<b>1. Barra de Menus Superior (Corel-Style):</b> Acesso universal a Arquivo (Novo, Salvar, Exportar, Mosaico), Editar (Desfazer, Copiar, Duplicar) e Exibir (Zoom, Réguas, Grade).",
        "<b>2. Barra de Propriedades Dinâmica:</b> Modifica-se automaticamente conforme a ferramenta ativa. Exibe dimensões (W, H), coordenadas (X, Y), espessura de contorno, tipo de ponta e bloqueio de proporção.",
        "<b>3. Barra Lateral de Ferramentas (Caixa de Ferramentas):</b> Contém Seleção (V), Edição de Nós (F10), Mão Livre (F5), Caneta Bézier, Formas Geométricas, Texto e o Estúdio de Traço.",
        "<b>4. Prancheta Central Interativa com Réguas:</b> Suporta zoom infinito por scroll do mouse, pan com botão do meio / espaço e medição em milímetros milimétricos com guias de alinhamento magnéticas.",
        "<b>5. Paleta de Cores e Camadas (Direita e Rodapé):</b> Cores rápidas de preenchimento (clique esquerdo) e contorno (clique direito), além da pilha de camadas organizadas por ordem de renderização."
    ]
    for z in ui_zones:
        story.append(Paragraph(f"• {z}", body))

    story.append(PageBreak())

    # ==========================
    # PÁGINA 3: FERRAMENTAS PRINCIPAIS
    # ==========================
    story.append(Paragraph("4. Seleção, Transformação e Manipulação de Imagens", h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=2, spaceAfter=8))
    story.append(Paragraph(
        "A <b>Ferramenta de Seleção (V)</b> permite manipular um ou múltiplos objetos simultaneamente na prancheta:",
        body
    ))
    story.append(Paragraph("• <b>Seleção Múltipla:</b> Clique e arraste na área livre para abrir uma caixa de seleção, ou segure <i>Shift</i> e clique sobre cada objeto desejado.", body))
    story.append(Paragraph("• <b>Mover em Bloco:</b> Ao marcar múltiplos elementos (sejam vetores ou imagens bitmap importadas), arraste qualquer um deles e todo o grupo acompanhará o movimento perfeitamente.", body))
    story.append(Paragraph("• <b>Redimensionamento Livre vs Proporcional:</b> "
                           "Puxe as alças laterais ou verticais para esticar livremente o elemento. Para travar o aspecto original, "
                           "clique no ícone de <b>Cadeado</b> na barra de propriedades ou segure <i>Shift</i> durante o redimensionamento.", body))
    story.append(Paragraph("• <b>Giro e Rotação:</b> Um segundo clique no objeto selecionado transforma as alças em controles de rotação circular precisa.", body))

    story.append(Spacer(1, 10))
    story.append(Paragraph("5. Edição de Nós e Curvas Bézier (F10)", h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=2, spaceAfter=8))
    story.append(Paragraph(
        "A <b>Ferramenta de Forma / Nós (F10)</b> é o coração da vetorização de alta precisão:",
        body
    ))
    story.append(Paragraph("• <b>Adicionar Nó:</b> Dê um clique duplo em qualquer segmento de linha para criar um novo nó de controle.", body))
    story.append(Paragraph("• <b>Excluir Nó:</b> Clique duas vezes em um nó existente ou selecione-o e pressione <i>Delete</i>.", body))
    story.append(Paragraph("• <b>Unir Nós de Múltiplos Objetos:</b> Selecione dois traços abertos, ative o F10, clique e arraste para envolver os nós das pontas que deseja unificar e clique no botão <b>Unir Nós</b> na barra de propriedades.", body))
    story.append(Paragraph("• <b>Fechar Caminho:</b> O botão <b>Fechar Curva</b> conecta automaticamente a ponta inicial à ponta final, transformando o traço em uma forma sólida preenchível.", body))
    story.append(Paragraph("• <b>Tipos de Nó:</b> Alterne instantaneamente entre <i>Cúspide</i> (arestas afiadas e alças assimétricas independentes), <i>Suave</i> (tangente fluida) e <i>Simétrico</i> (alças com mesmo raio).", body))
    story.append(Paragraph("<i>Dica: O tamanho dos nós se adapta automaticamente ao zoom da tela, garantindo visão desobstruída mesmo em detalhes microscópicos da arte.</i>", tip_box))

    story.append(Spacer(1, 10))
    story.append(Paragraph("6. Ferramentas de Desenho e Tipografia", h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=2, spaceAfter=8))
    story.append(Paragraph("• <b>Caneta Bézier:</b> Clique para criar vértices retos ou clique e arraste para desenhar curvas perfeitas com controle dinâmico de alças.", body))
    story.append(Paragraph("• <b>Mão Livre / Lápis (F5):</b> Desenho fluido como no papel tradicional, com suavização matemática inteligente contra tremulações.", body))
    story.append(Paragraph("• <b>Formas Primitivas:</b> Retângulos (com cantos arredondados ajustáveis), Círculos/Elipses perfeitos, Polígonos de N lados e Estrelas configuráveis.", body))
    story.append(Paragraph("• <b>Tipografia Vetorial:</b> Inclui biblioteca embutida com mais de 15 fontes de destaque (Montserrat, Oswald, Permanent Marker, Great Vibes, Dancing Script, Press Start 2P, etc.), permitindo converter textos em curvas vetoriais editáveis.", body))

    story.append(PageBreak())

    # ==========================
    # PÁGINA 4: ESTÚDIO DE TRAÇO & DECALQUE E IMPRESSÃO
    # ==========================
    story.append(Paragraph("7. Estúdio de Traço e Decalque (Exclusivo para Tattoo)", h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=2, spaceAfter=8))
    story.append(Paragraph(
        "Desenvolvido sob medida para tatuadores e ilustradores que precisam extrair linhas limpas de decalque a partir de fotografias ou rascunhos:",
        body
    ))
    story.append(Paragraph("• <b>Filtros de Extração de Linhas:</b> Converte imagens sombreadas em traços puros de contorno com ajustes de Limiar (Threshold), Espessura de Traço e Redução de Ruído.", body))
    story.append(Paragraph("• <b>Pré-Visualização em Alta Definição:</b> Alterne entre 3 fundos de contraste na janela de pré-visualização para checar cada detalhe:", body))
    story.append(Paragraph("  - <b>Papel Branco:</b> Simula com precisão o papel hectográfico transferível impresso.", body))
    story.append(Paragraph("  - <b>Tom de Pele:</b> Permite avaliar o contraste real que o decalque terá diretamente sobre a derme do cliente.", body))
    story.append(Paragraph("  - <b>Xadrez Transparente:</b> Para checar áreas vazadas e transparências sem interferência externa.", body))
    story.append(Paragraph("• <b>Espelhamento Dinâmico em V:</b> Ferramenta indispensável para decalques de peito, costas ou rostos simétricos. Permite desenhar metade do projeto enquanto o software reflete os nós em tempo real sem distorções de arraste.", body))

    story.append(Spacer(1, 10))
    story.append(Paragraph("8. Impressão em Mosaico / Pôster (Decalques Gigantes)", h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=2, spaceAfter=8))
    story.append(Paragraph(
        "Para trabalhos de grande escala (como fechamentos de costas, braços ou pernas inteiras) que não cabem em uma folha A4 comum, "
        "o 2T Draw conta com o motor de <b>Impressão em Mosaico (Tiled Print)</b>:",
        body
    ))
    story.append(Paragraph("• <b>Divisão Automática:</b> O software calcula quantas folhas A4 (ex: 2x2, 3x3 ou 4x2) são necessárias para atingir a medida real do decalque em centímetros (1:1).", body))
    story.append(Paragraph("• <b>Guias de Encaixe e Marcas de Registro:</b> Cada página impressa contém marcas de corte e referências numéricas (Linha X, Coluna Y) facilitando a colagem com fita crepe pelo tatuador.", body))
    story.append(Paragraph("• <b>Sobreposição de Margem (Overlap):</b> Garante que não haja perda de traço entre uma folha e outra.", body))

    story.append(Spacer(1, 10))
    story.append(Paragraph("9. Formatos de Exportação e Salvamento", h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=2, spaceAfter=8))
    
    export_table_data = [
        [Paragraph("<b>Formato</b>", h2), Paragraph("<b>Finalidade Recomendada</b>", h2), Paragraph("<b>Atalho</b>", h2)],
        [Paragraph("<b>.2TDRAW</b>", body), Paragraph("Arquivo nativo de projeto com camadas, histórico de nós e estados intactos.", body), Paragraph("Ctrl + S", body)],
        [Paragraph("<b>.SVG</b>", body), Paragraph("Vetor universal para plotters de corte, máquinas laser ou edição em outros programas.", body), Paragraph("Ctrl+Shift+S", body)],
        [Paragraph("<b>.PNG (300 DPI)</b>", body), Paragraph("Imagem de altíssima definição pronta para impressoras térmicas e estêncil.", body), Paragraph("Ctrl + E", body)],
        [Paragraph("<b>.PDF / Impressão</b>", body), Paragraph("Saída direta para impressoras térmicas sem perda de escala métrica.", body), Paragraph("Ctrl + P", body)]
    ]
    t_export = Table(export_table_data, colWidths=[90, 310, 85])
    t_export.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor("#f1f5f9")),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor("#94a3b8")),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor("#cbd5e1")),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(t_export)

    story.append(PageBreak())

    # ==========================
    # PÁGINA 5: ATALHOS DE TECLADO ESSENCIAIS
    # ==========================
    story.append(Paragraph("10. Guia Rápido de Atalhos de Teclado", h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=2, spaceAfter=8))
    story.append(Paragraph("Memorizar estes atalhos acelera o fluxo de trabalho em mais de 300%:", body))

    shortcuts_data = [
        [Paragraph("<b>Atalho</b>", h2), Paragraph("<b>Ação no 2T Draw</b>", h2), Paragraph("<b>Categoria</b>", h2)],
        [Paragraph("<b>V</b>", body), Paragraph("Ativa a Ferramenta de Seleção / Ponteiro", body), Paragraph("Ferramentas", body)],
        [Paragraph("<b>F10</b>", body), Paragraph("Ativa a Ferramenta de Edição de Nós / Curvas", body), Paragraph("Ferramentas", body)],
        [Paragraph("<b>F5</b>", body), Paragraph("Ativa a Ferramenta Mão Livre / Lápis", body), Paragraph("Ferramentas", body)],
        [Paragraph("<b>B</b>", body), Paragraph("Ativa a Caneta Bézier", body), Paragraph("Ferramentas", body)],
        [Paragraph("<b>T</b>", body), Paragraph("Ativa a Ferramenta de Texto", body), Paragraph("Ferramentas", body)],
        [Paragraph("<b>Ctrl + N</b>", body), Paragraph("Criar Novo Documento / Limpar Prancheta", body), Paragraph("Arquivo", body)],
        [Paragraph("<b>Ctrl + O</b>", body), Paragraph("Abrir Arquivo (.2tdraw, .svg, imagem)", body), Paragraph("Arquivo", body)],
        [Paragraph("<b>Ctrl + S</b>", body), Paragraph("Salvar Projeto Atual (.2tdraw)", body), Paragraph("Arquivo", body)],
        [Paragraph("<b>Ctrl + Shift + S</b>", body), Paragraph("Exportar em Vetor SVG", body), Paragraph("Arquivo", body)],
        [Paragraph("<b>Ctrl + E</b>", body), Paragraph("Exportar Imagem PNG em 300 DPI", body), Paragraph("Arquivo", body)],
        [Paragraph("<b>Ctrl + P</b>", body), Paragraph("Imprimir Página Única", body), Paragraph("Impressão", body)],
        [Paragraph("<b>Ctrl + Z</b>", body), Paragraph("Desfazer última alteração", body), Paragraph("Edição", body)],
        [Paragraph("<b>Ctrl + Y</b>", body), Paragraph("Refazer alteração desfeita", body), Paragraph("Edição", body)],
        [Paragraph("<b>Ctrl + D</b>", body), Paragraph("Duplicar objeto selecionado com deslocamento", body), Paragraph("Edição", body)],
        [Paragraph("<b>Ctrl + A</b>", body), Paragraph("Selecionar todos os objetos da prancheta", body), Paragraph("Edição", body)],
        [Paragraph("<b>Delete</b>", body), Paragraph("Excluir nós ou objetos selecionados", body), Paragraph("Edição", body)],
        [Paragraph("<b>F4</b>", body), Paragraph("Ajustar visualização para enquadrar a página", body), Paragraph("Exibir / Zoom", body)],
        [Paragraph("<b>Ctrl + 1</b>", body), Paragraph("Visualizar em Zoom 100% (tamanho real)", body), Paragraph("Exibir / Zoom", body)],
        [Paragraph("<b>Scroll do Mouse</b>", body), Paragraph("Zoom dinâmico centrado na posição do cursor", body), Paragraph("Navegação", body)],
        [Paragraph("<b>Botão do Meio / Espaço</b>", body), Paragraph("Arrastar prancheta (Pan em tempo real)", body), Paragraph("Navegação", body)],
        [Paragraph("<b>Clique Direito na Paleta</b>", body), Paragraph("Define a Cor do Contorno da forma", body), Paragraph("Estilos / Cores", body)],
        [Paragraph("<b>Clique Esquerdo na Paleta</b>", body), Paragraph("Define a Cor de Preenchimento da forma", body), Paragraph("Estilos / Cores", body)]
    ]

    t_shortcuts = Table(shortcuts_data, colWidths=[120, 260, 105])
    t_shortcuts.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor("#0f172a")),
        ('TEXTCOLOR', (0,0), (-1,0), colors.white),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor("#94a3b8")),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor("#cbd5e1")),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor("#f8fafc")]),
        ('TOPPADDING', (0,0), (-1,-1), 4.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4.5),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(t_shortcuts)

    story.append(Spacer(1, 15))
    story.append(Paragraph(
        "<b>Suporte e Atualizações:</b> O 2T Draw foi desenvolvido pela 2T Studio. "
        "Para atualizações ou novas solicitações, consulte os canais oficiais do estúdio.",
        tip_box
    ))

    # Constrói o PDF com rodapés e numeração calculada
    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"Manual em PDF gerado com sucesso em: {output_pdf_path}")

if __name__ == '__main__':
    base_dir = r"C:\Users\Tattoo\Desktop\2TDraw"
    logo = os.path.join(base_dir, "logo.png")
    out_pdf = os.path.join(base_dir, "Manual_do_Usuario_2TDraw.pdf")
    create_manual(out_pdf, logo)
