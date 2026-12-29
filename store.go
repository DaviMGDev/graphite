package main

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxDocBytes     = 5 << 20
	maxZipBytes     = 2 << 20
	maxZipExpanded  = 4 << 20
	maxZipFiles     = 60
	maxThemeCSS     = 100 << 10
	maxCustomFont   = 15 << 20
	maxImageBytes   = 10 << 20
	maxSessionBytes = 32 << 20
	appVersion      = "0.2.0"
)

var (
	builtinThemeIDs = map[string]bool{"graphite": true, "fluent": true}
	builtinIconIDs  = map[string]bool{"sketch": true, "fluent": true}
	builtinFontIDs  = map[string]bool{"kalam": true, "inter": true, "jetbrains-mono": true}
	mdExtensions    = map[string]bool{".md": true, ".markdown": true, ".mdown": true, ".mkd": true}
	imageMimes      = map[string]string{".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp", ".avif": "image/avif"}

	idPattern       = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,31}$`)
	iconNamePattern = regexp.MustCompile(`^[a-z][a-z0-9-]{1,31}$`)
	tokenNameRegex  = regexp.MustCompile(`^--[a-z0-9-]{1,60}$`)
	// Reserved DOS device names are invalid as Windows file names.
	reservedNames = map[string]bool{
		"con": true, "prn": true, "aux": true, "nul": true,
		"com1": true, "com2": true, "com3": true, "com4": true, "com5": true, "com6": true, "com7": true, "com8": true, "com9": true,
		"lpt1": true, "lpt2": true, "lpt3": true, "lpt4": true, "lpt5": true, "lpt6": true, "lpt7": true, "lpt8": true, "lpt9": true,
	}
)

// Store contains all persistence and package-management logic. It has no
// dependency on Wails, which keeps it fully unit-testable.
type Store struct {
	DataDir string
}

func NewStore(dataDir string) *Store { return &Store{DataDir: dataDir} }

func defaultSettings() Settings {
	return Settings{
		Theme: "graphite", Mode: "dark", IconPack: "auto",
		Ligatures: true, InlineTitle: true, RecentFiles: []string{},
	}
}

func defaultSession() SessionState {
	return SessionState{Tabs: []SessionTab{}, Active: 0, ViewMode: "preview", SidebarOpen: true, SidebarPanel: "tabs"}
}

func (s *Store) ensureDirs() error {
	for _, dir := range []string{s.DataDir, filepath.Join(s.DataDir, "themes"), filepath.Join(s.DataDir, "iconpacks"), filepath.Join(s.DataDir, "fonts")} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) Bootstrap() Bootstrap {
	_ = s.ensureDirs()
	docs, _ := os.UserHomeDir()
	docs = filepath.Join(docs, "Documents")
	b := Bootstrap{
		Settings:     s.LoadSettings(),
		Themes:       s.ListThemes(),
		IconPacks:    s.ListIconPacks(),
		Fonts:        s.ListFonts(),
		Session:      s.LoadSession(),
		AppVersion:   appVersion,
		DataDir:      s.DataDir,
		DocumentsDir: docs,
	}
	return b
}

func atomicWrite(path string, data []byte) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".graphite-*.tmp")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	cleanup := func() {
		_ = tmp.Close()
		_ = os.Remove(tmpName)
	}
	if _, err = tmp.Write(data); err != nil {
		cleanup()
		return err
	}
	if err = tmp.Sync(); err != nil {
		cleanup()
		return err
	}
	if err = tmp.Close(); err != nil {
		_ = os.Remove(tmpName)
		return err
	}
	if err = os.Rename(tmpName, path); err != nil {
		_ = os.Remove(tmpName)
		return err
	}
	return nil
}

func readJSON(path string, dest any) (bool, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if err := json.Unmarshal(data, dest); err != nil {
		return false, err
	}
	return true, nil
}

func writeJSON(path string, v any) error {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	return atomicWrite(path, data)
}

// ---------- Settings ----------

func (s *Store) LoadSettings() Settings {
	settings := defaultSettings()
	_, _ = readJSON(filepath.Join(s.DataDir, "settings.json"), &settings)
	return s.normalizeSettings(settings)
}

func (s *Store) normalizeSettings(in Settings) Settings {
	out := in
	if !builtinThemeIDs[out.Theme] {
		if _, err := os.Stat(filepath.Join(s.DataDir, "themes", out.Theme, "theme.json")); err != nil {
			out.Theme = "graphite"
		}
	}
	if out.Mode != "light" && out.Mode != "dark" && out.Mode != "system" {
		out.Mode = "dark"
	}
	if out.IconPack != "auto" && !builtinIconIDs[out.IconPack] {
		if _, err := os.Stat(filepath.Join(s.DataDir, "iconpacks", out.IconPack, "pack.json")); err != nil {
			out.IconPack = "auto"
		}
	}
	out.FontUI = s.normalizeFontChoice(out.FontUI)
	out.FontMono = s.normalizeFontChoice(out.FontMono)
	out.AccentColor = strings.ToLower(strings.TrimSpace(out.AccentColor))
	if out.AccentColor != "" {
		validHex := len(out.AccentColor) == 7 && out.AccentColor[0] == '#'
		if validHex {
			for i := 1; i < 7; i++ {
				c := out.AccentColor[i]
				if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')) {
					validHex = false
					break
				}
			}
		}
		if !validHex {
			out.AccentColor = ""
		}
	}
	if out.RecentFiles == nil {
		out.RecentFiles = []string{}
	}
	seen := map[string]bool{}
	clean := make([]string, 0, 10)
	for _, p := range out.RecentFiles {
		p = strings.TrimSpace(p)
		if p == "" || len(p) > 1024 || seen[strings.ToLower(p)] {
			continue
		}
		seen[strings.ToLower(p)] = true
		clean = append(clean, p)
		if len(clean) == 10 {
			break
		}
	}
	out.RecentFiles = clean
	return out
}

func (s *Store) normalizeFontChoice(v string) string {
	if v == "" {
		return ""
	}
	if builtinFontIDs[v] {
		return v
	}
	if strings.HasPrefix(v, "custom:") {
		id := strings.TrimPrefix(v, "custom:")
		for _, f := range s.ListFonts() {
			if f.ID == id {
				return v
			}
		}
	}
	return ""
}

func (s *Store) SaveSettings(in Settings) (Settings, error) {
	if err := s.ensureDirs(); err != nil {
		return Settings{}, err
	}
	out := s.normalizeSettings(in)
	if err := writeJSON(filepath.Join(s.DataDir, "settings.json"), out); err != nil {
		return Settings{}, err
	}
	return out, nil
}

// ---------- Session ----------

func (s *Store) LoadSession() SessionState {
	session := defaultSession()
	_, _ = readJSON(filepath.Join(s.DataDir, "session.json"), &session)
	return normalizeSession(session)
}

func normalizeSession(in SessionState) SessionState {
	out := in
	if out.ViewMode != "source" && out.ViewMode != "preview" && out.ViewMode != "reading" {
		out.ViewMode = "preview"
	}
	if out.SidebarPanel != "tabs" && out.SidebarPanel != "files" && out.SidebarPanel != "outline" {
		out.SidebarPanel = "tabs"
	}
	if out.Tabs == nil {
		out.Tabs = []SessionTab{}
	}
	if len(out.Tabs) > 40 {
		out.Tabs = out.Tabs[:40]
	}
	for i := range out.Tabs {
		if len(out.Tabs[i].Draft) > maxDocBytes+1024 {
			out.Tabs[i].Draft = out.Tabs[i].Draft[:maxDocBytes]
		}
	}
	if out.Active < 0 || out.Active >= len(out.Tabs) {
		out.Active = 0
	}
	return out
}

func (s *Store) SaveSession(in SessionState) (SessionState, error) {
	if err := s.ensureDirs(); err != nil {
		return SessionState{}, err
	}
	out := normalizeSession(in)
	// Make sure drafts cannot grow the session file without bound.
	total := 0
	for _, t := range out.Tabs {
		total += len(t.Draft) + len(t.Path) + 64
	}
	if total > maxSessionBytes {
		return SessionState{}, errors.New("sessão grande demais para ser salva")
	}
	if err := writeJSON(filepath.Join(s.DataDir, "session.json"), out); err != nil {
		return SessionState{}, err
	}
	return out, nil
}

// ---------- Documents ----------

func hashBytes(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

func normalizeContent(raw []byte) (content, eol string, bom bool) {
	if bytes.HasPrefix(raw, []byte{0xEF, 0xBB, 0xBF}) {
		bom = true
		raw = raw[3:]
	}
	s := string(raw)
	crlf := strings.Count(s, "\r\n")
	withoutCRLF := strings.ReplaceAll(s, "\r\n", "")
	lfOnly := strings.Count(withoutCRLF, "\n")
	if crlf > 0 && crlf >= lfOnly {
		eol = "\r\n"
	} else {
		eol = "\n"
	}
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.ReplaceAll(s, "\r", "\n")
	return s, eol, bom
}

func encodeContent(content, eol string, bom bool) []byte {
	if eol == "\r\n" {
		content = strings.ReplaceAll(content, "\n", "\r\n")
	} else {
		content = strings.ReplaceAll(content, "\r\n", "\n")
	}
	if bom {
		return append([]byte{0xEF, 0xBB, 0xBF}, []byte(content)...)
	}
	return []byte(content)
}

func isMarkdownPath(path string) bool {
	return mdExtensions[strings.ToLower(filepath.Ext(path))]
}

func (s *Store) ReadFile(path string) (FileDoc, error) {
	path = filepath.Clean(path)
	info, err := os.Stat(path)
	if err != nil {
		return FileDoc{}, fmt.Errorf("não foi possível abrir o arquivo: %w", err)
	}
	if !info.Mode().IsRegular() {
		return FileDoc{}, errors.New("o caminho não é um arquivo comum")
	}
	if !isMarkdownPath(path) {
		return FileDoc{}, errors.New("o Graphite abre apenas arquivos Markdown (.md, .markdown, .mdown, .mkd)")
	}
	if info.Size() > maxDocBytes {
		return FileDoc{}, fmt.Errorf("arquivo grande demais (limite de %d MB)", maxDocBytes>>20)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return FileDoc{}, fmt.Errorf("não foi possível ler o arquivo: %w", err)
	}
	body := raw
	if bytes.HasPrefix(body, []byte{0xEF, 0xBB, 0xBF}) {
		body = body[3:]
	}
	if !utf8.Valid(body) || bytes.IndexByte(body, 0) >= 0 {
		return FileDoc{}, errors.New("o arquivo não está em UTF-8 válido")
	}
	content, eol, bom := normalizeContent(raw)
	return FileDoc{
		Path: path, Name: filepath.Base(path), Dir: filepath.Dir(path), Content: content,
		Hash: hashBytes(raw), ModTime: info.ModTime().UnixMilli(), Size: info.Size(), EOL: eol, BOM: bom,
	}, nil
}

func (s *Store) SaveFile(req SaveRequest) SaveResult {
	path := filepath.Clean(req.Path)
	if path == "." || path == "" || !filepath.IsAbs(path) {
		return SaveResult{Error: "caminho inválido para salvar"}
	}
	if !isMarkdownPath(path) {
		return SaveResult{Error: "o arquivo precisa ter extensão Markdown (.md)"}
	}
	if len(req.Content) > maxDocBytes {
		return SaveResult{Error: fmt.Sprintf("documento grande demais (limite de %d MB)", maxDocBytes>>20)}
	}
	if strings.ContainsRune(req.Content, 0) {
		return SaveResult{Error: "o conteúdo contém caracteres inválidos"}
	}
	existing, err := os.ReadFile(path)
	if err == nil {
		if !req.Force && (req.ExpectedHash == "" || hashBytes(existing) != req.ExpectedHash) {
			return SaveResult{Conflict: true, Error: "o arquivo foi alterado no disco desde a última leitura"}
		}
	} else if !errors.Is(err, fs.ErrNotExist) {
		return SaveResult{Error: "não foi possível verificar o arquivo: " + err.Error()}
	} else {
		if !req.Force && req.ExpectedHash != "" {
			return SaveResult{Missing: true, Error: "o arquivo não existe mais no disco"}
		}
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return SaveResult{Error: "não foi possível criar a pasta: " + err.Error()}
		}
	}
	eol := req.EOL
	if eol != "\r\n" {
		eol = "\n"
	}
	if err := atomicWrite(path, encodeContent(req.Content, eol, req.BOM)); err != nil {
		return SaveResult{Error: "falha ao salvar: " + err.Error()}
	}
	doc, err := s.ReadFile(path)
	if err != nil {
		return SaveResult{Error: err.Error()}
	}
	return SaveResult{OK: true, Doc: doc}
}

// ValidateBaseName checks a human-provided file base name on Windows and
// returns a trimmed name without extension or an explanatory error.
func ValidateBaseName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", errors.New("o nome não pode ficar vazio")
	}
	if len([]rune(name)) > 180 {
		return "", errors.New("o nome é longo demais")
	}
	if strings.HasSuffix(name, ".") || strings.HasSuffix(name, " ") {
		return "", errors.New("o nome não pode terminar com ponto ou espaço")
	}
	for _, r := range name {
		if r < 0x20 || strings.ContainsRune(`<>:"/\|?*`, r) {
			return "", errors.New(`o nome não pode conter < > : " / \ | ? * ou caracteres de controle`)
		}
	}
	firstSegment := strings.ToLower(strings.SplitN(name, ".", 2)[0])
	if reservedNames[firstSegment] {
		return "", errors.New("esse nome é reservado pelo Windows")
	}
	return name, nil
}

func (s *Store) RenameFile(path, newBase string) (FileDoc, error) {
	path = filepath.Clean(path)
	if !isMarkdownPath(path) {
		return FileDoc{}, errors.New("arquivo atual não é Markdown")
	}
	if _, err := os.Stat(path); err != nil {
		return FileDoc{}, errors.New("o arquivo não existe mais no disco")
	}
	name, err := ValidateBaseName(newBase)
	if err != nil {
		return FileDoc{}, err
	}
	// The inline title is a base name (dots included); always keep the current extension.
	ext := filepath.Ext(path)
	target := filepath.Join(filepath.Dir(path), name+ext)
	samePath := strings.EqualFold(target, path)
	if samePath && target == path {
		return s.ReadFile(path)
	}
	if !samePath {
		entries, err := os.ReadDir(filepath.Dir(path))
		if err != nil {
			return FileDoc{}, err
		}
		for _, entry := range entries {
			if !entry.IsDir() && strings.EqualFold(entry.Name(), filepath.Base(target)) {
				return FileDoc{}, fmt.Errorf("já existe um arquivo chamado %s", filepath.Base(target))
			}
		}
	}
	if samePath {
		// Case-only rename on case-insensitive filesystems needs an intermediate name.
		tmp := filepath.Join(filepath.Dir(path), ".graphite-rename-"+randomToken(6))
		if err := os.Rename(path, tmp); err != nil {
			return FileDoc{}, fmt.Errorf("não foi possível renomear: %w", err)
		}
		if err := os.Rename(tmp, target); err != nil {
			_ = os.Rename(tmp, path)
			return FileDoc{}, fmt.Errorf("não foi possível renomear: %w", err)
		}
	} else if err := os.Rename(path, target); err != nil {
		return FileDoc{}, fmt.Errorf("não foi possível renomear: %w", err)
	}
	return s.ReadFile(target)
}

func randomToken(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return strconv.FormatInt(time.Now().UnixNano(), 36)
	}
	return hex.EncodeToString(b)
}

// ListFolderFiles returns Markdown files inside dir, recursively, skipping
// hidden folders and node_modules. It never follows directory symlinks.
func (s *Store) ListFolderFiles(dir string) []FileEntry {
	dir = filepath.Clean(dir)
	info, err := os.Stat(dir)
	if err != nil || !info.IsDir() {
		return []FileEntry{}
	}
	out := make([]FileEntry, 0)
	const maxFiles = 2000
	_ = filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if len(out) >= maxFiles {
			return fs.SkipAll
		}
		if d.IsDir() {
			if path == dir {
				return nil
			}
			name := d.Name()
			if strings.HasPrefix(name, ".") || name == "node_modules" {
				return filepath.SkipDir
			}
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 || !d.Type().IsRegular() {
			return nil
		}
		if !isMarkdownPath(path) {
			return nil
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil {
			return nil
		}
		out = append(out, FileEntry{Path: path, Rel: filepath.ToSlash(rel), Name: d.Name()})
		return nil
	})
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Rel) < strings.ToLower(out[j].Rel)
	})
	return out
}

// ResolveRelativeFile resolves a relative Markdown link against the active
// document, refusing absolute paths, schemes and escapes from the base folder.
func (s *Store) ResolveRelativeFile(basePath, href string) (string, error) {
	href = strings.TrimSpace(href)
	if i := strings.IndexAny(href, "#?"); i >= 0 {
		href = href[:i]
	}
	if href == "" {
		return "", errors.New("link vazio")
	}
	if decoded, err := decodePath(href); err == nil {
		href = decoded
	}
	if strings.Contains(href, "://") || strings.HasPrefix(href, "mailto:") || filepath.IsAbs(href) || strings.HasPrefix(href, "/") || strings.HasPrefix(href, `\`) {
		return "", errors.New("link não é relativo")
	}
	href = strings.ReplaceAll(href, "/", string(filepath.Separator))
	baseDir := filepath.Clean(filepath.Dir(basePath))
	target := filepath.Clean(filepath.Join(baseDir, href))
	if !isWithin(baseDir, target) || !isMarkdownPath(target) {
		return "", errors.New("link fora da pasta do documento")
	}
	if _, err := os.Stat(target); err != nil {
		return "", errors.New("arquivo vinculado não encontrado")
	}
	return target, nil
}

// ReadImageDataURL loads a raster image referenced by a relative path from the
// folder of basePath (or app attachments dir for unsaved drafts) and returns
// it as a data URL. Remote URLs, absolute paths, data URLs and escapes are rejected.
func (s *Store) ReadImageDataURL(basePath, src string) (string, error) {
	src = strings.TrimSpace(src)
	if src == "" {
		return "", errors.New("imagem sem caminho")
	}
	if strings.HasPrefix(strings.ToLower(src), "data:") {
		return "", errors.New("data URL não é permitida")
	}
	if decoded, err := decodePath(src); err == nil {
		src = decoded
	}
	low := strings.ToLower(src)
	if strings.Contains(low, "://") || strings.HasPrefix(low, "//") || filepath.IsAbs(src) || strings.HasPrefix(src, "/") || strings.HasPrefix(src, `\`) {
		return "", errors.New("a imagem precisa usar um caminho relativo")
	}
	slashSrc := strings.ReplaceAll(src, `\`, "/")
	var target string
	if strings.TrimSpace(basePath) == "" {
		if !strings.HasPrefix(slashSrc, "attachments/") {
			return "", errors.New("salve o documento para carregar imagens locais")
		}
		attDir := filepath.Clean(s.attachmentsDir())
		target = filepath.Clean(filepath.Join(attDir, strings.TrimPrefix(slashSrc, "attachments/")))
		if !isWithin(attDir, target) {
			return "", errors.New("imagem fora da pasta de anexos")
		}
	} else {
		baseDir := filepath.Clean(filepath.Dir(basePath))
		target = filepath.Clean(filepath.Join(baseDir, strings.ReplaceAll(src, "/", string(filepath.Separator))))
		if !isWithin(baseDir, target) {
			return "", errors.New("imagem fora da pasta do documento")
		}
		if _, err := os.Stat(target); err != nil && strings.HasPrefix(slashSrc, "attachments/") {
			attDir := filepath.Clean(s.attachmentsDir())
			fallback := filepath.Clean(filepath.Join(attDir, strings.TrimPrefix(slashSrc, "attachments/")))
			if isWithin(attDir, fallback) {
				target = fallback
			}
		}
	}
	mime, ok := imageMimes[strings.ToLower(filepath.Ext(target))]
	if !ok {
		return "", errors.New("formato de imagem não suportado")
	}
	info, err := os.Stat(target)
	if err != nil || !info.Mode().IsRegular() {
		return "", errors.New("imagem não encontrada")
	}
	if info.Size() > maxImageBytes {
		return "", fmt.Errorf("imagem grande demais (limite de %d MB)", maxImageBytes>>20)
	}
	data, err := os.ReadFile(target)
	if err != nil {
		return "", errors.New("não foi possível ler a imagem")
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data), nil
}

func (s *Store) attachmentsDir() string {
	return filepath.Join(s.DataDir, "attachments")
}

var nonFileSlug = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)

func uniqueDestPath(dir, stem, ext string) string {
	cleanStem := strings.Trim(nonFileSlug.ReplaceAllString(strings.TrimSpace(stem), "-"), "-.")
	if cleanStem == "" {
		cleanStem = "imagem"
	}
	candidate := filepath.Join(dir, cleanStem+ext)
	if _, err := os.Stat(candidate); errors.Is(err, os.ErrNotExist) {
		return candidate
	}
	for i := 2; i < 10000; i++ {
		next := filepath.Join(dir, fmt.Sprintf("%s-%d%s", cleanStem, i, ext))
		if _, err := os.Stat(next); errors.Is(err, os.ErrNotExist) {
			return next
		}
	}
	return filepath.Join(dir, fmt.Sprintf("%s-%d%s", cleanStem, time.Now().UnixNano(), ext))
}

func (s *Store) ImportDroppedImage(basePath, sourcePath string) (string, error) {
	sourcePath = strings.TrimSpace(sourcePath)
	if sourcePath == "" {
		return "", errors.New("caminho de imagem vazio")
	}
	cleanSrc := filepath.Clean(sourcePath)
	ext := strings.ToLower(filepath.Ext(cleanSrc))
	if _, ok := imageMimes[ext]; !ok {
		return "", errors.New("formato de imagem não suportado")
	}
	info, err := os.Stat(cleanSrc)
	if err != nil || !info.Mode().IsRegular() {
		return "", errors.New("imagem não encontrada")
	}
	if info.Size() > maxImageBytes {
		return "", fmt.Errorf("imagem grande demais (limite de %d MB)", maxImageBytes>>20)
	}
	if strings.TrimSpace(basePath) != "" {
		baseDir := filepath.Clean(filepath.Dir(basePath))
		if isWithin(baseDir, cleanSrc) {
			rel, err := filepath.Rel(baseDir, cleanSrc)
			if err == nil {
				return filepath.ToSlash(rel), nil
			}
		}
		destDir := filepath.Join(baseDir, "assets")
		if err := os.MkdirAll(destDir, 0o755); err != nil {
			return "", errors.New("não foi possível criar pasta assets")
		}
		stem := strings.TrimSuffix(filepath.Base(cleanSrc), filepath.Ext(cleanSrc))
		dst := uniqueDestPath(destDir, stem, ext)
		data, err := os.ReadFile(cleanSrc)
		if err != nil {
			return "", errors.New("não foi possível ler a imagem")
		}
		if err := os.WriteFile(dst, data, 0o644); err != nil {
			return "", errors.New("não foi possível salvar a imagem")
		}
		return "assets/" + filepath.Base(dst), nil
	}
	destDir := s.attachmentsDir()
	if err := os.MkdirAll(destDir, 0o755); err != nil {
		return "", errors.New("não foi possível criar pasta de anexos")
	}
	stem := strings.TrimSuffix(filepath.Base(cleanSrc), filepath.Ext(cleanSrc))
	dst := uniqueDestPath(destDir, stem, ext)
	data, err := os.ReadFile(cleanSrc)
	if err != nil {
		return "", errors.New("não foi possível ler a imagem")
	}
	if err := os.WriteFile(dst, data, 0o644); err != nil {
		return "", errors.New("não foi possível salvar a imagem")
	}
	return "attachments/" + filepath.Base(dst), nil
}

var mimeToExt = map[string]string{
	"image/png":     ".png",
	"image/jpeg":    ".jpg",
	"image/jpg":     ".jpg",
	"image/webp":    ".webp",
	"image/gif":     ".gif",
	"image/bmp":     ".bmp",
	"image/svg+xml": ".svg",
	"image/avif":    ".avif",
}

func (s *Store) SaveClipboardImage(basePath, mimeType, base64Data string) (string, error) {
	mimeType = strings.ToLower(strings.TrimSpace(mimeType))
	if mimeType == "" {
		mimeType = "image/png"
	}
	ext, ok := mimeToExt[mimeType]
	if !ok {
		return "", errors.New("formato de imagem não suportado")
	}
	raw := strings.TrimSpace(base64Data)
	if idx := strings.Index(raw, ","); idx >= 0 && strings.HasPrefix(strings.ToLower(raw[:idx]), "data:") {
		raw = raw[idx+1:]
	}
	data, err := base64.StdEncoding.DecodeString(raw)
	if err != nil || len(data) == 0 {
		return "", errors.New("dados de imagem inválidos")
	}
	if int64(len(data)) > maxImageBytes {
		return "", fmt.Errorf("imagem grande demais (limite de %d MB)", maxImageBytes>>20)
	}
	stem := "imagem-" + time.Now().Format("20060102-150405")
	if strings.TrimSpace(basePath) != "" {
		destDir := filepath.Join(filepath.Clean(filepath.Dir(basePath)), "assets")
		if err := os.MkdirAll(destDir, 0o755); err != nil {
			return "", errors.New("não foi possível criar pasta assets")
		}
		dst := uniqueDestPath(destDir, stem, ext)
		if err := os.WriteFile(dst, data, 0o644); err != nil {
			return "", errors.New("não foi possível salvar a imagem")
		}
		return "assets/" + filepath.Base(dst), nil
	}
	destDir := s.attachmentsDir()
	if err := os.MkdirAll(destDir, 0o755); err != nil {
		return "", errors.New("não foi possível criar pasta de anexos")
	}
	dst := uniqueDestPath(destDir, stem, ext)
	if err := os.WriteFile(dst, data, 0o644); err != nil {
		return "", errors.New("não foi possível salvar a imagem")
	}
	return "attachments/" + filepath.Base(dst), nil
}

func decodePath(s string) (string, error) {
	// Minimal percent-decoding without pulling net/url for a single path.
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == '%' && i+2 < len(s) {
			v, err := strconv.ParseUint(s[i+1:i+3], 16, 8)
			if err == nil {
				b.WriteByte(byte(v))
				i += 2
				continue
			}
		}
		b.WriteByte(s[i])
	}
	return b.String(), nil
}

func isWithin(base, target string) bool {
	rel, err := filepath.Rel(base, target)
	if err != nil {
		return false
	}
	return rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel)
}

// ---------- Themes ----------

func themeCSS(m themeManifest, customCSS string) string {
	var b strings.Builder
	for _, mode := range m.Modes {
		tokens := m.Tokens[mode]
		keys := make([]string, 0, len(tokens))
		for k := range tokens {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		fmt.Fprintf(&b, "[data-theme=%q][data-mode=%q]{", m.ID, mode)
		for _, k := range keys {
			fmt.Fprintf(&b, "%s:%s;", k, tokens[k])
		}
		b.WriteString("}\n")
	}
	if strings.TrimSpace(customCSS) != "" {
		fmt.Fprintf(&b, "@scope ([data-theme=%q]) {\n%s\n}\n", m.ID, customCSS)
	}
	return b.String()
}

func validateTokenValue(v string) bool {
	if len(v) > 240 || strings.TrimSpace(v) == "" {
		return false
	}
	low := strings.ToLower(v)
	for _, bad := range []string{"url(", "@import", "expression(", "javascript:", "<", ">", ";", "{", "}", "\\"} {
		if strings.Contains(low, bad) {
			return false
		}
	}
	return true
}

func validateCustomCSS(css string) error {
	if len(css) > maxThemeCSS {
		return errors.New("CSS do tema grande demais (limite de 100 KB)")
	}
	low := strings.ToLower(css)
	for _, bad := range []string{"@import", "url(", "expression(", "javascript:", "</style", "<script", "behavior:"} {
		if strings.Contains(low, bad) {
			return fmt.Errorf("CSS do tema contém construção não permitida: %s", bad)
		}
	}
	return nil
}

func validateThemeManifest(m themeManifest) error {
	if m.SchemaVersion != 1 {
		return errors.New("theme.json: schemaVersion precisa ser 1")
	}
	if !idPattern.MatchString(m.ID) {
		return errors.New("theme.json: id inválido (use letras minúsculas, números e hífen; 2 a 32 caracteres)")
	}
	if builtinThemeIDs[m.ID] {
		return errors.New("theme.json: esse id pertence a um tema interno")
	}
	m.Name = strings.TrimSpace(m.Name)
	if m.Name == "" || len([]rune(m.Name)) > 60 {
		return errors.New("theme.json: name é obrigatório (até 60 caracteres)")
	}
	if strings.TrimSpace(m.Version) == "" {
		m.Version = "1.0.0"
	}
	if len(m.Modes) == 0 {
		return errors.New("theme.json: modes precisa listar ao menos 'dark' ou 'light'")
	}
	for _, mode := range m.Modes {
		if mode != "dark" && mode != "light" {
			return errors.New("theme.json: modes aceita apenas 'dark' e 'light'")
		}
		tokens, ok := m.Tokens[mode]
		if !ok || len(tokens) == 0 {
			return errors.New("theme.json: tokens precisa definir variáveis para o modo " + mode)
		}
		if len(tokens) > 160 {
			return errors.New("theme.json: quantidade de tokens acima do limite")
		}
		for k, v := range tokens {
			if !tokenNameRegex.MatchString(k) {
				return fmt.Errorf("theme.json: token inválido %q", k)
			}
			if !validateTokenValue(v) {
				return fmt.Errorf("theme.json: valor inválido para o token %s", k)
			}
		}
	}
	if m.DefaultMode == "" {
		m.DefaultMode = m.Modes[0]
	}
	found := false
	for _, mode := range m.Modes {
		if mode == m.DefaultMode {
			found = true
		}
	}
	if !found {
		return errors.New("theme.json: defaultMode precisa estar em modes")
	}
	if m.DefaultIconPack == "" {
		m.DefaultIconPack = "sketch"
	}
	if !idPattern.MatchString(m.DefaultIconPack) {
		return errors.New("theme.json: defaultIconPack inválido")
	}
	if len(m.Swatch) > 6 {
		m.Swatch = m.Swatch[:6]
	}
	for _, c := range m.Swatch {
		if len(c) > 40 || strings.ContainsAny(c, "<>;{}") {
			return errors.New("theme.json: swatch inválido")
		}
	}
	return nil
}

func readZipFromBytes(data []byte) (*zip.Reader, error) {
	if len(data) > maxZipBytes {
		return nil, fmt.Errorf("pacote grande demais (limite de %d MB)", maxZipBytes>>20)
	}
	return zip.NewReader(bytes.NewReader(data), int64(len(data)))
}

// readZipFile reads one allowed file from a zip, protecting against oversized
// entries. Directory entries are ignored.
func readZipFile(zr *zip.Reader, name string) ([]byte, bool, error) {
	for _, f := range zr.File {
		if strings.EqualFold(strings.ReplaceAll(f.Name, "\\", "/"), name) {
			if f.FileInfo().IsDir() {
				return nil, false, nil
			}
			if f.UncompressedSize64 > maxZipExpanded {
				return nil, false, errors.New("arquivo interno grande demais")
			}
			rc, err := f.Open()
			if err != nil {
				return nil, false, err
			}
			defer rc.Close()
			data, err := io.ReadAll(io.LimitReader(rc, maxZipExpanded+1))
			if err != nil {
				return nil, false, err
			}
			if len(data) > maxZipExpanded {
				return nil, false, errors.New("arquivo interno grande demais")
			}
			return data, true, nil
		}
	}
	return nil, false, nil
}

func listZipNames(zr *zip.Reader) ([]string, error) {
	if len(zr.File) > maxZipFiles {
		return nil, errors.New("pacote contém arquivos demais")
	}
	names := make([]string, 0, len(zr.File))
	var total uint64
	for _, f := range zr.File {
		clean := strings.ReplaceAll(f.Name, "\\", "/")
		if strings.HasPrefix(clean, "/") || strings.Contains(clean, "..") {
			return nil, errors.New("pacote contém caminho inválido")
		}
		total += f.UncompressedSize64
		if total > maxZipExpanded {
			return nil, errors.New("pacote descompactado grande demais")
		}
		names = append(names, clean)
	}
	return names, nil
}

func (s *Store) ImportThemeZip(data []byte) (ThemeInfo, error) {
	zr, err := readZipFromBytes(data)
	if err != nil {
		return ThemeInfo{}, err
	}
	if _, err := listZipNames(zr); err != nil {
		return ThemeInfo{}, err
	}
	manifestPath := "theme.json"
	// Accept a single top-level wrapper folder containing theme.json.
	if _, ok, _ := readZipFile(zr, manifestPath); !ok {
		for _, f := range zr.File {
			clean := strings.ReplaceAll(f.Name, "\\", "/")
			if strings.HasSuffix(strings.ToLower(clean), "/theme.json") && strings.Count(clean, "/") == 1 {
				manifestPath = clean
				break
			}
		}
	}
	manifestBytes, ok, err := readZipFile(zr, manifestPath)
	if err != nil || !ok {
		return ThemeInfo{}, errors.New("pacote inválido: theme.json não encontrado")
	}
	var m themeManifest
	if err := json.Unmarshal(manifestBytes, &m); err != nil {
		return ThemeInfo{}, errors.New("theme.json inválido: " + err.Error())
	}
	if err := validateThemeManifest(m); err != nil {
		return ThemeInfo{}, err
	}
	cssPath := strings.TrimSuffix(manifestPath, "theme.json") + "theme.css"
	cssBytes, hasCSS, err := readZipFile(zr, cssPath)
	if err != nil {
		return ThemeInfo{}, err
	}
	customCSS := m.CustomCSS
	if hasCSS {
		customCSS = string(cssBytes)
	}
	if err := validateCustomCSS(customCSS); err != nil {
		return ThemeInfo{}, err
	}
	if err := s.ensureDirs(); err != nil {
		return ThemeInfo{}, err
	}
	dir := filepath.Join(s.DataDir, "themes", m.ID)
	if _, err := os.Stat(dir); err == nil {
		return ThemeInfo{}, fmt.Errorf("já existe um tema com o id %q; remova-o antes de importar novamente", m.ID)
	}
	m.CustomCSS = ""
	m.Tokens = filterTokens(m.Tokens)
	record := themeRecord{Manifest: m, CSS: customCSS}
	if err := writeJSON(filepath.Join(dir, "theme.json"), record); err != nil {
		_ = os.RemoveAll(dir)
		return ThemeInfo{}, err
	}
	return s.themeInfo(record), nil
}

func filterTokens(in map[string]map[string]string) map[string]map[string]string {
	// Re-marshal only validated entries, trimming whitespace for stability.
	out := make(map[string]map[string]string, len(in))
	for mode, tokens := range in {
		clean := make(map[string]string, len(tokens))
		for k, v := range tokens {
			clean[k] = strings.TrimSpace(v)
		}
		out[mode] = clean
	}
	return out
}

func (s *Store) themeInfo(record themeRecord) ThemeInfo {
	m := record.Manifest
	swatch := m.Swatch
	if swatch == nil {
		swatch = []string{}
	}
	return ThemeInfo{
		ID: m.ID, Name: m.Name, Version: m.Version, Description: m.Description, Builtin: false,
		Modes: m.Modes, DefaultMode: m.DefaultMode, DefaultIconPack: m.DefaultIconPack,
		CSS: themeCSS(m, record.CSS), Swatch: swatch,
	}
}

func (s *Store) ListThemes() []ThemeInfo {
	dir := filepath.Join(s.DataDir, "themes")
	entries, err := os.ReadDir(dir)
	if err != nil {
		return []ThemeInfo{}
	}
	out := make([]ThemeInfo, 0)
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		var record themeRecord
		ok, err := readJSON(filepath.Join(dir, e.Name(), "theme.json"), &record)
		if err != nil || !ok {
			continue
		}
		if err := validateThemeManifest(record.Manifest); err != nil || record.Manifest.ID != e.Name() {
			continue
		}
		if err := validateCustomCSS(record.CSS); err != nil {
			continue
		}
		out = append(out, s.themeInfo(record))
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out
}

func (s *Store) DeleteTheme(id string) error {
	if builtinThemeIDs[id] || !idPattern.MatchString(id) {
		return errors.New("tema inválido")
	}
	dir := filepath.Join(s.DataDir, "themes", id)
	if _, err := os.Stat(dir); err != nil {
		return errors.New("tema não encontrado")
	}
	return os.RemoveAll(dir)
}

// ---------- Icon packs ----------

func sanitizeSVG(raw []byte) (string, error) {
	if len(raw) > 80<<10 {
		return "", errors.New("SVG grande demais")
	}
	dec := xml.NewDecoder(bytes.NewReader(raw))
	dec.Strict = true
	var b strings.Builder
	allowed := map[string]bool{"svg": true, "g": true, "path": true, "circle": true, "rect": true, "line": true, "polyline": true, "polygon": true, "ellipse": true}
	allowedAttrs := map[string]bool{
		"viewbox": true, "xmlns": true, "width": true, "height": true, "fill": true, "stroke": true,
		"stroke-width": true, "stroke-linecap": true, "stroke-linejoin": true, "stroke-miterlimit": true,
		"stroke-dasharray": true, "stroke-dashoffset": true, "stroke-opacity": true, "fill-opacity": true,
		"fill-rule": true, "clip-rule": true, "opacity": true, "d": true, "cx": true, "cy": true, "r": true,
		"rx": true, "ry": true, "x": true, "y": true, "x1": true, "y1": true, "x2": true, "y2": true,
		"points": true, "transform": true, "id": true,
	}
	depth := 0
	seenSVG := false
	for {
		tok, err := dec.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return "", errors.New("SVG inválido")
		}
		switch t := tok.(type) {
		case xml.StartElement:
			name := strings.ToLower(t.Name.Local)
			if !allowed[name] {
				return "", fmt.Errorf("elemento não permitido no ícone: %s", name)
			}
			if name == "svg" {
				if seenSVG || depth != 0 {
					return "", errors.New("SVG inválido")
				}
				seenSVG = true
			}
			if depth > 16 {
				return "", errors.New("SVG aninhado demais")
			}
			b.WriteString("<" + name)
			for _, a := range t.Attr {
				an := strings.ToLower(a.Name.Local)
				if strings.Contains(an, ":") || strings.HasPrefix(an, "on") || an == "style" || an == "class" || !allowedAttrs[an] {
					continue
				}
				val := strings.TrimSpace(a.Value)
				low := strings.ToLower(val)
				if strings.Contains(low, "url(") || strings.Contains(low, "javascript:") || strings.Contains(an, "href") {
					continue
				}
				if len(val) > 60000 {
					return "", errors.New("atributo de ícone grande demais")
				}
				outName := an
			if an == "viewbox" {
				outName = "viewBox"
			}
			b.WriteString(" " + outName + "=\"" + escapeXMLAttr(val) + "\"")
			}
			if name == "svg" && !strings.Contains(strings.ToLower(b.String()), "xmlns=") {
				// rebuilt below by injecting xmlns
			}
			b.WriteString(">")
			depth++
		case xml.EndElement:
			name := strings.ToLower(t.Name.Local)
			b.WriteString("</" + name + ">")
			depth--
			if depth < 0 {
				return "", errors.New("SVG inválido")
			}
		case xml.CharData:
			if strings.TrimSpace(string(t)) != "" {
				return "", errors.New("texto não permitido em ícone SVG")
			}
		}
	}
	if !seenSVG || depth != 0 {
		return "", errors.New("SVG inválido")
	}
	out := b.String()
	lower := strings.ToLower(out)
	if strings.HasPrefix(lower, "<svg") && !strings.Contains(lower[:minInt(len(lower), 300)], "xmlns=") {
		out = "<svg xmlns=\"http://www.w3.org/2000/svg\"" + out[4:]
	}
	if !strings.Contains(strings.ToLower(out[:minInt(len(out), 400)]), "viewbox=") {
		out = strings.Replace(out, "<svg", "<svg viewBox=\"0 0 24 24\"", 1)
	}
	return out, nil
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func escapeXMLAttr(s string) string {
	r := strings.NewReplacer("&", "&amp;", `"`, "&quot;", "<", "&lt;", ">", "&gt;")
	return r.Replace(s)
}

func (s *Store) ImportIconPackZip(data []byte) (IconPackInfo, error) {
	zr, err := readZipFromBytes(data)
	if err != nil {
		return IconPackInfo{}, err
	}
	if _, err := listZipNames(zr); err != nil {
		return IconPackInfo{}, err
	}
	prefix := ""
	manifestBytes, ok, _ := readZipFile(zr, "pack.json")
	if !ok {
		for _, f := range zr.File {
			clean := strings.ReplaceAll(f.Name, "\\", "/")
			if strings.HasSuffix(strings.ToLower(clean), "/pack.json") && strings.Count(clean, "/") == 1 {
				prefix = clean[:len(clean)-len("pack.json")]
				manifestBytes, ok, _ = readZipFile(zr, clean)
				break
			}
		}
	}
	if !ok {
		return IconPackInfo{}, errors.New("pacote inválido: pack.json não encontrado")
	}
	var m iconPackManifest
	if err := json.Unmarshal(manifestBytes, &m); err != nil {
		return IconPackInfo{}, errors.New("pack.json inválido: " + err.Error())
	}
	if m.SchemaVersion != 1 || !idPattern.MatchString(m.ID) || builtinIconIDs[m.ID] {
		return IconPackInfo{}, errors.New("pack.json: schemaVersion precisa ser 1 e o id precisa ser válido e não interno")
	}
	if strings.TrimSpace(m.Name) == "" || len([]rune(m.Name)) > 60 {
		return IconPackInfo{}, errors.New("pack.json: name é obrigatório")
	}
	if len(m.Icons) == 0 || len(m.Icons) > 80 {
		return IconPackInfo{}, errors.New("pack.json: icons precisa ter entre 1 e 80 ícones")
	}
	icons := make(map[string]string, len(m.Icons))
	for name, file := range m.Icons {
		if !iconNamePattern.MatchString(name) {
			return IconPackInfo{}, fmt.Errorf("pack.json: nome de ícone inválido %q", name)
		}
		cleanFile := strings.ReplaceAll(file, "\\", "/")
		if cleanFile == "" || strings.Contains(cleanFile, "..") || strings.HasPrefix(cleanFile, "/") {
			return IconPackInfo{}, errors.New("pack.json: caminho de ícone inválido")
		}
		raw, ok, err := readZipFile(zr, prefix+cleanFile)
		if err != nil {
			return IconPackInfo{}, err
		}
		if !ok {
			return IconPackInfo{}, fmt.Errorf("ícone não encontrado no pacote: %s", file)
		}
		svg, err := sanitizeSVG(raw)
		if err != nil {
			return IconPackInfo{}, fmt.Errorf("%s: %w", name, err)
		}
		icons[name] = svg
	}
	if err := s.ensureDirs(); err != nil {
		return IconPackInfo{}, err
	}
	dir := filepath.Join(s.DataDir, "iconpacks", m.ID)
	if _, err := os.Stat(dir); err == nil {
		return IconPackInfo{}, fmt.Errorf("já existe um pacote de ícones com o id %q", m.ID)
	}
	m.Icons = nil
	if err := writeJSON(filepath.Join(dir, "pack.json"), m); err != nil {
		_ = os.RemoveAll(dir)
		return IconPackInfo{}, err
	}
	if err := writeJSON(filepath.Join(dir, "icons.json"), icons); err != nil {
		_ = os.RemoveAll(dir)
		return IconPackInfo{}, err
	}
	return IconPackInfo{ID: m.ID, Name: m.Name, Icons: icons}, nil
}

func (s *Store) ListIconPacks() []IconPackInfo {
	dir := filepath.Join(s.DataDir, "iconpacks")
	entries, err := os.ReadDir(dir)
	if err != nil {
		return []IconPackInfo{}
	}
	out := make([]IconPackInfo, 0)
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		var m iconPackManifest
		var icons map[string]string
		ok, err := readJSON(filepath.Join(dir, e.Name(), "pack.json"), &m)
		if err != nil || !ok || m.ID != e.Name() {
			continue
		}
		ok, err = readJSON(filepath.Join(dir, e.Name(), "icons.json"), &icons)
		if err != nil || !ok {
			continue
		}
		if icons == nil {
			icons = map[string]string{}
		}
		out = append(out, IconPackInfo{ID: m.ID, Name: m.Name, Icons: icons})
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out
}

func (s *Store) DeleteIconPack(id string) error {
	if builtinIconIDs[id] || !idPattern.MatchString(id) {
		return errors.New("pacote de ícones inválido")
	}
	dir := filepath.Join(s.DataDir, "iconpacks", id)
	if _, err := os.Stat(dir); err != nil {
		return errors.New("pacote de ícones não encontrado")
	}
	return os.RemoveAll(dir)
}

// ---------- Fonts ----------

func (s *Store) fontsIndexPath() string { return filepath.Join(s.DataDir, "fonts", "fonts.json") }

func (s *Store) ListFonts() []FontInfo {
	var idx fontsIndex
	_, _ = readJSON(s.fontsIndexPath(), &idx)
	if idx.Fonts == nil {
		return []FontInfo{}
	}
	// Drop entries whose file disappeared.
	out := make([]FontInfo, 0, len(idx.Fonts))
	for _, f := range idx.Fonts {
		if _, err := os.Stat(filepath.Join(s.DataDir, "fonts", f.FileName)); err == nil {
			out = append(out, f)
		}
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out
}

func validateFontData(ext string, data []byte) error {
	if len(data) == 0 {
		return errors.New("arquivo de fonte vazio")
	}
	if len(data) > maxCustomFont {
		return fmt.Errorf("fonte grande demais (limite de %d MB)", maxCustomFont>>20)
	}
	ext = strings.ToLower(ext)
	ok := false
	switch ext {
	case ".ttf":
		ok = bytes.HasPrefix(data, []byte{0x00, 0x01, 0x00, 0x00}) || bytes.HasPrefix(data, []byte("true")) || bytes.HasPrefix(data, []byte("ttcf"))
	case ".otf":
		ok = bytes.HasPrefix(data, []byte("OTTO")) || bytes.HasPrefix(data, []byte("ttcf"))
	case ".woff2":
		ok = bytes.HasPrefix(data, []byte("wOF2"))
	}
	if !ok {
		return errors.New("assinatura de fonte inválida (use TTF, OTF ou WOFF2)")
	}
	return nil
}

func slugID(name string) string {
	var b strings.Builder
	lastDash := false
	for _, r := range strings.ToLower(name) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			lastDash = false
		} else if !lastDash {
			b.WriteByte('-')
			lastDash = true
		}
	}
	s := strings.Trim(b.String(), "-")
	if len(s) > 24 {
		s = strings.Trim(s[:24], "-")
	}
	if s == "" {
		s = "font"
	}
	if len(s) < 2 {
		s += "-font"
	}
	return s
}

func (s *Store) ImportFontData(originalName, ext string, data []byte) (FontInfo, error) {
	ext = strings.ToLower(ext)
	if ext != ".ttf" && ext != ".otf" && ext != ".woff2" {
		return FontInfo{}, errors.New("formato não suportado; use .ttf, .otf ou .woff2")
	}
	if err := validateFontData(ext, data); err != nil {
		return FontInfo{}, err
	}
	if err := s.ensureDirs(); err != nil {
		return FontInfo{}, err
	}
	var idx fontsIndex
	_, _ = readJSON(s.fontsIndexPath(), &idx)
	used := map[string]bool{}
	for _, f := range idx.Fonts {
		used[f.ID] = true
	}
	base := strings.TrimSuffix(filepath.Base(originalName), filepath.Ext(originalName))
	base = strings.TrimSpace(base)
	if base == "" {
		base = "Fonte"
	}
	if len([]rune(base)) > 60 {
		base = string([]rune(base)[:60])
	}
	id := slugID(base)
	for used[id] {
		id = slugID(base) + "-" + randomToken(2)
	}
	fileName := id + ext
	dest := filepath.Join(s.DataDir, "fonts", fileName)
	if err := atomicWrite(dest, data); err != nil {
		return FontInfo{}, err
	}
	info := FontInfo{ID: id, Name: base, FileName: fileName, Ext: ext, Size: int64(len(data))}
	idx.Fonts = append(idx.Fonts, info)
	if err := writeJSON(s.fontsIndexPath(), idx); err != nil {
		_ = os.Remove(dest)
		return FontInfo{}, err
	}
	return info, nil
}

func (s *Store) ReadFontBase64(id string) (string, error) {
	for _, f := range s.ListFonts() {
		if f.ID == id {
			data, err := os.ReadFile(filepath.Join(s.DataDir, "fonts", f.FileName))
			if err != nil {
				return "", err
			}
			return base64.StdEncoding.EncodeToString(data), nil
		}
	}
	return "", errors.New("fonte não encontrada")
}

func (s *Store) DeleteFont(id string) error {
	var idx fontsIndex
	if ok, _ := readJSON(s.fontsIndexPath(), &idx); !ok {
		return errors.New("fonte não encontrada")
	}
	found := false
	kept := idx.Fonts[:0]
	for _, f := range idx.Fonts {
		if f.ID == id {
			found = true
			_ = os.Remove(filepath.Join(s.DataDir, "fonts", f.FileName))
			continue
		}
		kept = append(kept, f)
	}
	if !found {
		return errors.New("fonte não encontrada")
	}
	idx.Fonts = kept
	return writeJSON(s.fontsIndexPath(), idx)
}
