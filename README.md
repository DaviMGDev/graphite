# Graphite

Editor Markdown para desktop, **local-first**, feito em Go + Wails v3. Arquivos
reais no disco, janela nativa e visualização offline com tabelas, matemática
(KaTeX), diagramas Mermaid, realce de código e links entre notas.

> **Download:** veja a página de [releases](https://github.com/DaviMGDev/graphite/releases).
> Requer Windows 10/11 de 64 bits com Microsoft Edge WebView2.

## Recursos

- **Fluxo de arquivos estilo Bloco de Notas** — sem pasta ou workspace
  obrigatório. Abra arquivos `.md` de onde quiser, arraste abas, use
  “Salvar como” quando precisar.
- **Abas e sessão restaurada** — até 40 abas; ao reabrir, o Graphite restaura
  abas, visualização, painéis e rascunhos não salvos.
- **Autosave de rascunhos e proteção contra perda de dados** — alterações não
  salvas viram rascunho da sessão. Se o arquivo mudou no disco ou foi
  removido, o salvamento pede confirmação antes de sobrescrever ou recriar.
- **Visualizar / Fonte / Leitura** — `Ctrl+1`, `Ctrl+2`, `Ctrl+3` (ou
  `Ctrl+PageUp/PageDown` para alternar abas).
- **Markdown completo** — GitHub Flavored Markdown, tabelas com rolagem,
  listas de tarefas, blocos de código com realce e botão “Copiar”, citações,
  imagens locais relativas ao documento, títulos com âncoras e estrutura
  navegável.
- **Matemática e diagramas** — fórmulas em `$...$` e `$$...$$` renderizadas com
  KaTeX; diagramas em blocos ```` ```mermaid ```` renderizados localmente.
- **Wikilinks** — `[[nome-da-nota]]` ou `[[alvo|rótulo]]` abrem outra aba aberta
  ou um arquivo da mesma pasta; links relativos `.md` também funcionam.
- **Temas** — **Graphite Sketch** (visual “desenhado à mão”, em claro e escuro)
  e **Fluent** (limpo, inspirado no Windows 11). Importe seus próprios temas
  como pacotes `.zip`.
- **Pacotes de ícones** — ícones semânticos em dois estilos embutidos
  (Sketch e Fluent) e pacotes personalizados importáveis via `.zip`.
- **Tipografia** — Kalam, Inter e JetBrains Mono embutidas; importe fontes
  TTF, OTF ou WOFF2. **Ligaduras tipográficas** (`->`, `=>`, `!=`, `===`)
  ligadas por padrão no editor de código e nos blocos de código, com opção
  para desligar.
- **Interface em português do Brasil**, offline, com política de segurança
  restritiva (CSP) e sem envio de documentos para a rede. Imagens remotas em
  pré-visualizações são bloqueadas; apenas imagens locais relativas à pasta do
  documento são carregadas.

## Atalhos de teclado

| Atalho | Ação |
| --- | --- |
| `Ctrl+N` | Nova aba |
| `Ctrl+O` | Abrir arquivo(s) |
| `Ctrl+S` | Salvar |
| `Ctrl+Shift+S` | Salvar como |
| `Ctrl+W` | Fechar aba |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Próxima / aba anterior |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+3` | Visualizar / Fonte / Leitura |
| `Ctrl+\` | Mostrar ou ocultar painel lateral |
| `Ctrl+,` | Configurações |

## Instalação

### Instalador

Baixe `graphite-amd64-installer.exe` na release mais recente e execute. A
instalação é **por usuário** (`%LOCALAPPDATA%\Programs\Graphite`), sem pedir
privilégios de administrador, e cria atalhos na área de trabalho e no menu
Iniciar. O desinstalador fica disponível em “Aplicativos instalados”.

### Versão portátil

Baixe `graphite-amd64.exe` (ou compile você mesmo) e execute onde quiser. Os
dados do aplicativo continuam em `%APPDATA%\Graphite`, de modo que instalação
e portátil compartilham configurações, temas e sessão.

> Os binários não são assinados com certificado comercial; o SmartScreen pode
> exibir um aviso na primeira execução. Os checksums SHA-256 acompanham cada
> release.

## Onde ficam os dados

| Conteúdo | Local |
| --- | --- |
| Configurações e sessão | `%APPDATA%\Graphite\settings.json`, `session.json` |
| Temas importados | `%APPDATA%\Graphite\themes` |
| Pacotes de ícones importados | `%APPDATA%\Graphite\iconpacks` |
| Fontes importadas | `%APPDATA%\Graphite\fonts` |

Desinstalar o aplicativo remove o programa, mas **não** apaga seus dados
(configurações, temas e fontes importados) nem seus documentos.

## Criando temas, ícones e fontes

### Tema (`.zip`)

Inclua `theme.json` na raiz do zip (ou dentro de uma única pasta) e,
opcionalmente, `theme.css`.

```json
{
  "schemaVersion": 1,
  "id": "papel-azul",
  "name": "Papel Azul",
  "version": "1.0.0",
  "description": "Meu tema personalizado",
  "modes": ["dark", "light"],
  "defaultMode": "dark",
  "defaultIconPack": "fluent",
  "swatch": ["#60a5fa", "#1e293b"],
  "tokens": {
    "dark": { "--bg-app": "#111827", "--text-primary": "#f8fafc" },
    "light": { "--bg-app": "#f8fafc", "--text-primary": "#0f172a" }
  }
}
```

Consulte a tela **Configurações → Aparência** do aplicativo para a lista de
tokens disponíveis. O CSS opcional é isolado ao tema (`@scope`) e não pode
carregar recursos remotos.

### Pacote de ícones (`.zip`)

Inclua `pack.json` e arquivos SVG 24×24 monocromáticos
(`stroke="currentColor"` ou `fill="currentColor"`):

```json
{
  "schemaVersion": 1,
  "id": "meu-pack",
  "name": "Meu Pacote",
  "icons": {
    "tabs": "icons/tabs.svg",
    "save": "icons/save.svg"
  }
}
```

Nomes semânticos incluem `tabs`, `files`, `outline`, `save`, `open`,
`settings`, `search`, `preview`, `source`, `reading`, `new-file`, `close`,
`trash`, `palette`, `type` e `icons`. Scripts, eventos e links externos nos
SVGs são rejeitados.

### Fontes

Importe arquivos `.ttf`, `.otf` ou `.woff2` em
**Configurações → Tipografia** (limite de 15 MB por arquivo). Fontes
personalizadas ficam disponíveis para a interface e para o editor/código.

## Desenvolvimento

Pré-requisitos:

- Go 1.24+
- Wails v3 (`wails3`)
- Node.js 20+ e npm

```powershell
# dependências do frontend
cd frontend
npm install
cd ..

# desenvolvimento com recarga automática
wails3 dev

# testes do backend
go test ./...

# build de produção (frontend + bin/graphite.exe)
wails3 build

# instalador NSIS por usuário + checksums
wails3 task windows:package INSTALL_SCOPE=user
Get-FileHash bin\graphite-amd64.exe, bin\graphite-amd64-installer.exe -Algorithm SHA256
```

Estrutura principal:

- `main.go` — janela nativa, CSP, dados e inicialização do Wails.
- `store.go` — persistência segura (settings, sessão, Markdown, temas, ícones,
  fontes). Sem dependência do Wails; coberto por `store_test.go`.
- `service.go` — bindings expostos ao frontend e diálogos nativos.
- `frontend/src/app.ts` — abas, arquivos, sessão, pré-visualização e atalhos.
- `frontend/src/themes.ts` — temas embutidos Graphite Sketch e Fluent.
- `frontend/src/settings.ts` — tela de configurações.
- `frontend/src/markdown.ts` — Markdown, KaTeX, Mermaid, wikilinks e sanitização.

## Limitações conhecidas

- Tabelas são renderizadas, mas ainda não têm edição interativa célula a
  célula.
- A visualização de imagens usa apenas arquivos locais relativos à pasta do
  documento; URL remotas são bloqueadas de propósito.
- O instalador e os binários não são assinados digitalmente.

## Licença

[MIT](LICENSE) © 2026 DaviMGDev. Avisos de terceiros em
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
