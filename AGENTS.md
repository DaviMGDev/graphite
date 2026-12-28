# Regras do Projeto Graphite

1. **Entrega 100% completa (sem deixar itens pela metade):**
   - Nunca finalize um turno dizendo "tal item pedido não ficou pronto, faço no próximo turno".
   - Antes de responder ao usuário, confira cada requisito numerado da solicitação e confirme que todos foram implementados e verificados.

2. **Verificação visual obrigatória para GUI:**
   - Após qualquer mudança visual/layout/editor, compile e capture screenshots em DPI nativo (`SetProcessDpiAwarenessContext(-4)`) cobrindo cada estado afetado (menus abertos, modais, temas diferentes, modos diferentes, checkboxes, tabela, frontmatter, edição de bloco).
   - Inspecione cada screenshot com `read_file` (`MediaResolution: "high"`). Se encontrar qualquer defeito (truncamento, scroll horizontal indevido, borda dupla, ícone parecido, texto invisível, desalinhamento), corrija, recompile e recapture antes de concluir.

3. **Auditoria de UX/Design com subagente:**
   - Antes de implementar mudanças não-triviais de UI ou interação, dispare um subagente de auditoria (`research`) para revisar CSS, layout, cascatas de tema, acessibilidade e interações (drag/drop, seleção, teclado) e evitar decisões de design ruins ou controles desnecessários.

4. **Bom senso de UI desktop:**
   - Textos de UI (menus, botões, rótulos) nunca devem truncar nem gerar scrollbar horizontal.
   - Prefira interações diretas e intuitivas (ex.: arrastar alça para mover bloco(s), arrastar mouse para selecionar células como em planilha, menu de contexto com botão direito) em vez de barras/docks extras ocupando espaço.
   - Caminhos exibidos na UI devem ser curtos (`pasta/arquivo.md`), nunca caminhos absolutos completos (`C:\Users\...`) — deixe o caminho completo apenas no tooltip (`title`).
