<div align="center">

<img src="frontend/public/logo-256.png" alt="Graphite" width="96" />

# Graphite

**Editor Markdown desktop *local-first* em blocos, rápido, offline e personalizável.**

![Go](https://img.shields.io/badge/Go-1.24%2B-00ADD8?style=flat-square&logo=go&logoColor=white)
![Wails v3](https://img.shields.io/badge/Wails-v3-DF0000?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-10%2F11%20(WebView2)-0078D4?style=flat-square&logo=windows&logoColor=white)
![Licença MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-lightgrey?style=flat-square)

[Download (Releases)](https://github.com/DaviMGDev/graphite/releases) · [Recursos](#recursos-principais) · [Atalhos](#atalhos-de-teclado) · [CLI](#uso-via-cli) · [Desenvolvimento](#desenvolvimento)

<br />

<img src="docs/screenshots/hero-graphite-dark.png" alt="Graphite — Editor Markdown" width="100%" />

</div>

---

## Recursos principais

### Editor e blocos

- **Edição por bloco** — clique para editar, arraste para reordenar e use `/` para inserir elementos.
- **Seleção múltipla** — arraste em retângulo com *auto-scroll* para mover, copiar ou excluir vários blocos.
- **Tabelas estilo planilha** — seleção de células por arraste, copiar/colar TSV, menu de contexto e botões `+` nas bordas.
- **Checklists e Frontmatter** — checkboxes clicáveis sem abrir edição e cartões dobráveis de YAML.
- **Três modos de visualização** — Preview em blocos (`Ctrl+1`), Fonte Markdown (`Ctrl+2`) e Leitura limpa (`Ctrl+3`) com **Sumário** (`Ctrl+\`) acessível.

### Markdown, código e mídia

- **GFM e HTML interativo** — GitHub Flavored Markdown completo e HTML embutido sanitizado (`<details>/<summary>`, controles nativos).
- **Matemática e diagramas** — fórmulas **KaTeX** (`$...$` / `$$...$$`) e gráficos **Mermaid** renderizados offline.
- **Realce de código** — *syntax highlighting* de alto contraste (`powershell`, `dockerfile`, `tsx`, `py`, `rs`, etc.), ligaduras e botão **Copiar**.
- **Wikilinks e imagens** — links internos `[[nota]]` e imagens locais ou `https://` com `no-referrer` e CSP sem scripts externos.

### Produtividade

- **Paleta de Comandos** (`Ctrl+P`) — busca *fuzzy* sem acentos com *preview* ao vivo de temas e cores.
- **Localizar e Substituir** (`Ctrl+F` / `Ctrl+H`) — suporte a regex, palavra inteira, destaque nativo e Undo atômico.
- **Abas e sessão** — até 40 abas acopladas, histórico Desfazer/Refazer por aba e **Auto-save** opcional.
- **Menu rápido persistente** — alterne modo, sumário, tema e auto-save sem fechar o menu a cada clique.

### Aparência e CLI

- **Temas embutidos** — **Graphite** (monocromático neobrutalista) e **Fluent** (inspirado no Windows 11 Mica).
- **Modo e cor primária** — Claro, Escuro ou Sistema, além de cor de destaque customizável com contraste WCAG automático.
- **Extensível** — importe temas (`.zip`), pacotes de ícones (`.zip`) e fontes (`.ttf`, `.otf`, `.woff2`).
- **CLI integrada** — abra arquivos direto do terminal com `graphite arquivo.md`.

---

## Capturas de tela

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/find-replace.png" alt="Localizar e Substituir (Ctrl+H)" />
      <br /><sub><b>Localizar e Substituir</b> — <code>Ctrl+F</code> / <code>Ctrl+H</code> com destaque via <code>CSS.highlights</code></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/palette.png" alt="Paleta de Comandos (Ctrl+P)" />
      <br /><sub><b>Paleta de Comandos</b> — busca fuzzy e <i>preview</i> ao vivo de temas e cores</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/screenshots/settings-appearance.png" alt="Configurações de Aparência e Cor Primária" width="82%" />
      <br /><sub><b>Configurações</b> — temas Graphite e Fluent, modo Sistema e cor primária customizável</sub>
    </td>
  </tr>
</table>

---

## Atalhos de teclado

| Atalho | Ação |
| --- | --- |
| `Ctrl+P` / `Ctrl+K` | Paleta de comandos |
| `Ctrl+F` | Localizar |
| `Ctrl+H` | Localizar e substituir |
| `F3` / `Shift+F3` | Próxima / ocorrência anterior |
| `Ctrl+N` | Nova aba |
| `Ctrl+O` | Abrir arquivo(s) |
| `Ctrl+S` / `Ctrl+Shift+S` | Salvar / Salvar como |
| `Ctrl+W` | Fechar aba |
| `Ctrl+Z` / `Ctrl+Y` | Desfazer / Refazer |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+3` | Preview (Blocos) / Fonte / Leitura |
| `Ctrl+\` | Mostrar ou ocultar sumário |
| `/` | Menu de comandos no editor |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Próxima / aba anterior |
| `Ctrl+,` | Configurações |

---

## Uso via CLI

```powershell
graphite                  # abre o Graphite (restaurando a última sessão)
graphite README.md        # abre um arquivo específico
graphite a.md b.md        # abre múltiplos arquivos em abas
graphite --version        # exibe a versão instalada
graphite --help           # exibe a ajuda da CLI
```

---

## Instalação

> Requer **Windows 10/11 (64 bits)** com **Microsoft Edge WebView2**.

- **Instalador (recomendado):** baixe `graphite-amd64-installer.exe` na página de [releases](https://github.com/DaviMGDev/graphite/releases). A instalação é por usuário (`%LOCALAPPDATA%\Programs\Graphite`), sem exigir privilégios de administrador.
- **Portátil:** baixe `graphite-amd64.exe` e execute onde preferir. Os dados continuam compartilhados em `%APPDATA%\Graphite`.

*Os binários ainda não possuem assinatura digital comercial; o SmartScreen pode exibir um aviso na primeira execução. Os checksums SHA-256 acompanham cada release.*

---

<details>
<summary><b>Personalização avançada (pacotes <code>.zip</code> e locais de dados)</b></summary>

<br />

| Conteúdo | Local |
| --- | --- |
| Configurações e sessão | `%APPDATA%\Graphite\settings.json`, `session.json` |
| Temas importados | `%APPDATA%\Graphite\themes` |
| Pacotes de ícones | `%APPDATA%\Graphite\iconpacks` |
| Fontes importadas | `%APPDATA%\Graphite\fonts` |

### Tema (`.zip`)

Inclua `theme.json` na raiz do zip (ou dentro de uma única pasta) e, opcionalmente, `theme.css` (escopado com `@scope`, sem recursos remotos):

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

### Pacote de ícones (`.zip`)

Inclua `pack.json` e SVGs 24×24 monocromáticos (`stroke="currentColor"` ou `fill="currentColor"`):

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

### Fontes

Importe arquivos `.ttf`, `.otf` ou `.woff2` (até 15 MB) em **Configurações → Tipografia**.

</details>

---

## Desenvolvimento

Pré-requisitos: **Go 1.24+**, **Node.js 20+**, **Wails v3 (`wails3`)** e, opcionalmente, **NSIS (`makensis`)** para gerar o instalador Windows.

```powershell
# dependências do frontend
cd frontend
npm install
cd ..

# modo desenvolvimento com recarga automática
wails3 dev

# testes do backend
go test ./...

# build de produção (bin/graphite.exe)
wails3 build

# instalador Windows por usuário (requer NSIS)
wails3 task windows:package INSTALL_SCOPE=user
```

### Arquitetura

- **Backend (Go + Wails v3):** persistência local, diálogos nativos e CLI (`main.go`, `store.go`, `service.go`, `cli_windows.go`).
- **Frontend (TypeScript + Vite):** editor em blocos, busca, paleta, menus e temas (`app.ts`, `blocks.ts`, `find.ts`, `palette.ts`, `menu.ts`, `settings.ts`, `themes.ts`, `markdown.ts`).

---

## Licença

[MIT](LICENSE) © 2026 DaviMGDev. Avisos de bibliotecas de terceiros em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
