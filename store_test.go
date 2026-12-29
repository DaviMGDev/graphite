package main

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func newTestStore(t *testing.T) *Store {
	t.Helper()
	s := NewStore(filepath.Join(t.TempDir(), "appdata"))
	if err := s.ensureDirs(); err != nil {
		t.Fatal(err)
	}
	return s
}

func makeZip(t *testing.T, files map[string][]byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, data := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write(data); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestSaveReadRoundTripPreservesEOLAndBOM(t *testing.T) {
	s := newTestStore(t)
	dir := t.TempDir()
	path := filepath.Join(dir, "nota.md")
	res := s.SaveFile(SaveRequest{Path: path, Content: "# Título\n\nlinha 1\nlinha 2\n", EOL: "\r\n", BOM: true, Force: true})
	if !res.OK {
		t.Fatalf("save failed: %+v", res)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(raw, []byte{0xEF, 0xBB, 0xBF}) {
		t.Fatal("BOM was not preserved")
	}
	if !bytes.Contains(raw, []byte("\r\n")) || bytes.Contains(bytes.ReplaceAll(raw, []byte("\r\n"), nil), []byte("\n")) {
		t.Fatalf("expected only CRLF, got %q", raw)
	}
	doc, err := s.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if doc.Content != "# Título\n\nlinha 1\nlinha 2\n" || doc.EOL != "\r\n" || !doc.BOM {
		t.Fatalf("unexpected doc metadata: %+v", doc)
	}
	// Saving the normalized content back must yield identical bytes.
	rawHash := hashBytes(raw)
	res = s.SaveFile(SaveRequest{Path: path, Content: doc.Content, ExpectedHash: doc.Hash, EOL: doc.EOL, BOM: doc.BOM})
	if !res.OK {
		t.Fatalf("second save failed: %+v", res)
	}
	raw2, _ := os.ReadFile(path)
	if hashBytes(raw2) != rawHash {
		t.Fatal("round-trip changed file bytes")
	}
}

func TestSaveConflictMissingAndForce(t *testing.T) {
	s := newTestStore(t)
	path := filepath.Join(t.TempDir(), "a.md")
	res := s.SaveFile(SaveRequest{Path: path, Content: "um", Force: true})
	if !res.OK {
		t.Fatal(res.Error)
	}
	oldHash := res.Doc.Hash
	if err := os.WriteFile(path, []byte("externo"), 0o644); err != nil {
		t.Fatal(err)
	}
	conflict := s.SaveFile(SaveRequest{Path: path, Content: "meu", ExpectedHash: oldHash})
	if conflict.OK || !conflict.Conflict {
		t.Fatalf("expected conflict, got %+v", conflict)
	}
	if got, _ := os.ReadFile(path); string(got) != "externo" {
		t.Fatal("conflicting save must not overwrite the file")
	}
	// Even with an empty expected hash, a non-forced save to an existing file must conflict.
	if r := s.SaveFile(SaveRequest{Path: path, Content: "sem-confirmacao"}); !r.Conflict {
		t.Fatalf("expected conflict without force, got %+v", r)
	}
	forced := s.SaveFile(SaveRequest{Path: path, Content: "meu", Force: true})
	if !forced.OK {
		t.Fatalf("forced save failed: %+v", forced.Error)
	}
	if got, _ := os.ReadFile(path); string(got) != "meu" {
		t.Fatalf("forced save content = %q", got)
	}
	_ = os.Remove(path)
	missing := s.SaveFile(SaveRequest{Path: path, Content: "novo", ExpectedHash: forced.Doc.Hash})
	if missing.OK || !missing.Missing {
		t.Fatalf("expected missing, got %+v", missing)
	}
	if recreated := s.SaveFile(SaveRequest{Path: path, Content: "novo", Force: true}); !recreated.OK {
		t.Fatalf("recreate failed: %+v", recreated.Error)
	}
}

func TestImportDroppedAndClipboardImages(t *testing.T) {
	s := newTestStore(t)
	docDir := t.TempDir()
	docPath := filepath.Join(docDir, "nota.md")
	extDir := t.TempDir()
	imgBytes := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}
	extImg := filepath.Join(extDir, "foto teste.png")
	if err := os.WriteFile(extImg, imgBytes, 0o644); err != nil {
		t.Fatal(err)
	}

	// External image copied into docDir/assets/
	rel, err := s.ImportDroppedImage(docPath, extImg)
	if err != nil {
		t.Fatalf("ImportDroppedImage saved doc failed: %v", err)
	}
	if !strings.HasPrefix(rel, "assets/") || !strings.HasSuffix(rel, ".png") {
		t.Fatalf("unexpected rel path: %q", rel)
	}
	if _, err := os.Stat(filepath.Join(docDir, filepath.FromSlash(rel))); err != nil {
		t.Fatalf("copied image missing: %v", err)
	}

	// Image already inside docDir returns relative path without duplicating
	localImg := filepath.Join(docDir, "local.png")
	if err := os.WriteFile(localImg, imgBytes, 0o644); err != nil {
		t.Fatal(err)
	}
	relLocal, err := s.ImportDroppedImage(docPath, localImg)
	if err != nil || relLocal != "local.png" {
		t.Fatalf("expected local.png, got %q (%v)", relLocal, err)
	}

	// Unsaved draft image copied into appdata/attachments/ and readable via ReadImageDataURL
	relDraft, err := s.ImportDroppedImage("", extImg)
	if err != nil {
		t.Fatalf("ImportDroppedImage draft failed: %v", err)
	}
	if !strings.HasPrefix(relDraft, "attachments/") {
		t.Fatalf("expected attachments/ prefix, got %q", relDraft)
	}
	dataURL, err := s.ReadImageDataURL("", relDraft)
	if err != nil || !strings.HasPrefix(dataURL, "data:image/png;base64,") {
		t.Fatalf("ReadImageDataURL draft failed: %q (%v)", dataURL, err)
	}

	// Clipboard image for saved doc & unsaved draft
	b64 := base64.StdEncoding.EncodeToString(imgBytes)
	relClipDoc, err := s.SaveClipboardImage(docPath, "image/png", b64)
	if err != nil || !strings.HasPrefix(relClipDoc, "assets/") {
		t.Fatalf("SaveClipboardImage saved doc failed: %q (%v)", relClipDoc, err)
	}
	relClipDraft, err := s.SaveClipboardImage("", "image/png", b64)
	if err != nil || !strings.HasPrefix(relClipDraft, "attachments/") {
		t.Fatalf("SaveClipboardImage draft failed: %q (%v)", relClipDraft, err)
	}
	if _, err := s.ReadImageDataURL("", relClipDraft); err != nil {
		t.Fatalf("ReadImageDataURL clipboard draft failed: %v", err)
	}
	// Fallback from saved doc to attachments/ if saved after pasting into draft
	if _, err := s.ReadImageDataURL(docPath, relClipDraft); err != nil {
		t.Fatalf("ReadImageDataURL fallback failed: %v", err)
	}
}

func TestSaveValidation(t *testing.T) {
	s := newTestStore(t)
	if r := s.SaveFile(SaveRequest{Path: "relativo.md", Content: "x"}); r.OK || r.Error == "" {
		t.Fatalf("relative path must fail: %+v", r)
	}
	abs := filepath.Join(t.TempDir(), "a.txt")
	if r := s.SaveFile(SaveRequest{Path: abs, Content: "x", Force: true}); r.OK || !strings.Contains(r.Error, "extensão") {
		t.Fatalf("non-markdown must fail: %+v", r)
	}
	bad := filepath.Join(t.TempDir(), "bin.md")
	if err := os.WriteFile(bad, []byte{0xff, 0xfe, 0x00}, 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := s.ReadFile(bad); err == nil {
		t.Fatal("invalid UTF-8 must be rejected")
	}
}

func TestValidateBaseName(t *testing.T) {
	valid := []string{"Notas", "Notas.v2", "arquitetura-final", "áção", "a b c"}
	for _, name := range valid {
		if _, err := ValidateBaseName(name); err != nil {
			t.Errorf("%q should be valid: %v", name, err)
		}
	}
	if got, err := ValidateBaseName("  Notas  "); err != nil || got != "Notas" {
		t.Errorf("surrounding spaces should be trimmed, got %q %v", got, err)
	}
	invalid := []string{"", "   ", "a/b", `a\b`, "a:b", "a*b", "a?b", "a\"b", "a<b", "a>b", "a|b", "fim.", "CON", "con.txt", "NUL", "com1", "LPT9.md", "abc\x01"}
	for _, name := range invalid {
		if _, err := ValidateBaseName(name); err == nil {
			t.Errorf("%q should be invalid", name)
		}
	}
}

func TestRenameFile(t *testing.T) {
	s := newTestStore(t)
	dir := t.TempDir()
	oldPath := filepath.Join(dir, "Nota.md")
	res := s.SaveFile(SaveRequest{Path: oldPath, Content: "conteúdo", Force: true})
	if !res.OK {
		t.Fatal(res.Error)
	}
	if r := s.SaveFile(SaveRequest{Path: filepath.Join(dir, "Outra.md"), Content: "x", Force: true}); !r.OK {
		t.Fatal(r.Error)
	}
	if _, err := s.RenameFile(oldPath, "outra"); err == nil {
		t.Fatal("rename must detect case-insensitive collision")
	}
	doc, err := s.RenameFile(oldPath, "Notas.v2")
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(doc.Path) != "Notas.v2.md" || doc.Content != "conteúdo" {
		t.Fatalf("unexpected rename result: %+v", doc)
	}
	if _, err := os.Stat(oldPath); !os.IsNotExist(err) {
		t.Fatal("old path still exists")
	}
	// Case-only rename must succeed.
	doc2, err := s.RenameFile(doc.Path, "notas.v2")
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(doc2.Path) != "notas.v2.md" {
		t.Fatalf("case-only rename failed: %+v", doc2.Path)
	}
	if _, err := os.Stat(doc2.Path); err != nil {
		t.Fatal("renamed file missing")
	}
	if _, err := s.RenameFile(doc2.Path, "  "); err == nil {
		t.Fatal("empty rename must fail")
	}
}

func TestListFolderFilesAndResolveRelative(t *testing.T) {
	s := newTestStore(t)
	dir := t.TempDir()
	for rel, content := range map[string]string{
		"a.md":                  "a",
		"sub/b.markdown":        "b",
		".hidden/c.md":          "c",
		"node_modules/d.md":     "d",
		"sub/ignore.txt":        "x",
		"sub/deep/e.mkd":        "e",
		"sub/deep/readme.text":  "x",
		"sub/deep/readme2.mdx":  "x",
	} {
		p := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	files := s.ListFolderFiles(dir)
	got := []string{}
	for _, f := range files {
		got = append(got, f.Rel)
	}
	want := []string{"a.md", "sub/b.markdown", "sub/deep/e.mkd"}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("list = %v, want %v", got, want)
	}
	base := filepath.Join(dir, "a.md")
	if p, err := s.ResolveRelativeFile(base, "sub/b.markdown#secao"); err != nil || filepath.Base(p) != "b.markdown" {
		t.Fatalf("resolve relative failed: %q %v", p, err)
	}
	for _, bad := range []string{"../fora.md", "file:///C:/x.md", "https://example.com/a.md", "/etc/passwd.md", "sub/ignore.txt", "sub/nao-existe.md"} {
		if _, err := s.ResolveRelativeFile(base, bad); err == nil {
			t.Errorf("%q should be rejected", bad)
		}
	}
}

func TestReadImageDataURL(t *testing.T) {
	s := newTestStore(t)
	dir := t.TempDir()
	sub := filepath.Join(dir, "img")
	if err := os.MkdirAll(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(sub, "foto.png"), []byte{0x89, 'P', 'N', 'G'}, 0o644); err != nil {
		t.Fatal(err)
	}
	base := filepath.Join(dir, "doc.md")
	url, err := s.ReadImageDataURL(base, "img/foto.png")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(url, "data:image/png;base64,") {
		t.Fatalf("unexpected data url: %q", url)
	}
	decoded, _ := base64.StdEncoding.DecodeString(strings.TrimPrefix(url, "data:image/png;base64,"))
	if string(decoded) != "\x89PNG" {
		t.Fatalf("image bytes changed: %q", decoded)
	}
	if err := os.WriteFile(filepath.Join(dir, "evil.svg"), []byte("<svg/>"), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"../fora.png", "https://example.com/a.png", "data:image/png;base64,AAAA", "/etc/passwd", "evil.svg", "nao-existe.png", ""} {
		if _, err := s.ReadImageDataURL(base, bad); err == nil {
			t.Errorf("%q should be rejected", bad)
		}
	}
	if _, err := s.ReadImageDataURL("", "img/foto.png"); err == nil {
		t.Error("unsaved documents cannot load local images")
	}
}

func TestThemeImportValidationAndDelete(t *testing.T) {
	s := newTestStore(t)
	manifest := `{"schemaVersion":1,"id":"papel-azul","name":"Papel Azul","version":"1.0.0","modes":["dark","light"],"defaultMode":"dark","defaultIconPack":"fluent","swatch":["#123456","#abcdef"],"tokens":{"dark":{"--bg-app":"#111827","--text-primary":"#f8fafc"},"light":{"--bg-app":"#f8fafc","--text-primary":"#0f172a"}},"customCss":".md-block{border-radius:2px}"}`
	data := makeZip(t, map[string][]byte{"tema/theme.json": []byte(manifest), "tema/theme.css": []byte(".doc-inline-title{letter-spacing:1px}")})
	info, err := s.ImportThemeZip(data)
	if err != nil {
		t.Fatal(err)
	}
	if info.ID != "papel-azul" || info.DefaultIconPack != "fluent" || !strings.Contains(info.CSS, `[data-theme="papel-azul"][data-mode="dark"]`) {
		t.Fatalf("unexpected theme info: %+v", info)
	}
	if !strings.Contains(info.CSS, "@scope") || !strings.Contains(info.CSS, "letter-spacing") {
		t.Fatalf("custom css missing/scoping absent: %s", info.CSS)
	}
	list := s.ListThemes()
	if len(list) != 1 || list[0].ID != "papel-azul" {
		t.Fatalf("list themes = %+v", list)
	}
	if settings := s.LoadSettings(); settings.Theme != "graphite" {
		t.Fatal("default theme must be graphite")
	}
	if _, err := s.SaveSettings(Settings{Theme: "papel-azul", Mode: "light"}); err != nil {
		t.Fatal(err)
	}
	if got := s.LoadSettings(); got.Theme != "papel-azul" || got.Mode != "light" {
		t.Fatalf("custom theme not selectable: %+v", got)
	}
	if _, err := s.ImportThemeZip(data); err == nil {
		t.Fatal("duplicate theme import must fail")
	}
	if err := s.DeleteTheme("papel-azul"); err != nil {
		t.Fatal(err)
	}
	if got := s.LoadSettings(); got.Theme != "graphite" {
		t.Fatalf("deleting active custom theme must fall back to graphite, got %q", got.Theme)
	}
}

func TestThemeImportRejectsDangerousAndMalformedPackages(t *testing.T) {
	s := newTestStore(t)
	baseTokens := `"tokens":{"dark":{"--bg-app":"#111827"}}`
	cases := []struct {
		name  string
		files map[string][]byte
	}{
		{"missing manifest", map[string][]byte{"x.txt": []byte("x")}},
		{"bad schema", map[string][]byte{"theme.json": []byte(`{"schemaVersion":2,"id":"abc","name":"X","modes":["dark"],"tokens":{"dark":{"--bg-app":"#fff"}}}`)}},
		{"builtin id", map[string][]byte{"theme.json": []byte(`{"schemaVersion":1,"id":"graphite","name":"X","modes":["dark"],` + baseTokens + `}`)}},
		{"bad id", map[string][]byte{"theme.json": []byte(`{"schemaVersion":1,"id":"Meu Tema!","name":"X","modes":["dark"],` + baseTokens + `}`)}},
		{"inject token", map[string][]byte{"theme.json": []byte(`{"schemaVersion":1,"id":"meu-tema","name":"X","modes":["dark"],"tokens":{"dark":{"--bg-app":"red;}</style><script>alert(1)</script>"}}}`)}},
		{"remote css", map[string][]byte{"theme.json": []byte(`{"schemaVersion":1,"id":"meu-tema","name":"X","modes":["dark"],` + baseTokens + `}`), "theme.css": []byte(`body{background:url(https://evil.example/x.png)}`)}},
		{"import css", map[string][]byte{"theme.json": []byte(`{"schemaVersion":1,"id":"meu-tema","name":"X","modes":["dark"],` + baseTokens + `}`), "theme.css": []byte(`@import "https://evil.example/x.css";`)}},
		{"zip slip", map[string][]byte{"theme.json": []byte(`{"schemaVersion":1,"id":"meu-tema","name":"X","modes":["dark"],` + baseTokens + `}`), "../evil.txt": []byte("x")}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			data := makeZip(t, tc.files)
			if _, err := s.ImportThemeZip(data); err == nil {
				t.Fatalf("expected rejection for %s", tc.name)
			}
		})
	}
	if len(s.ListThemes()) != 0 {
		t.Fatal("failed imports left themes behind")
	}
}

func TestIconPackImportSanitizesSVG(t *testing.T) {
	s := newTestStore(t)
	goodSVG := `<svg viewBox="0 0 24 24" onload="alert(1)"><script>alert(2)</script><path d="M2 2L22 22" stroke="currentColor" fill="none" onclick="x()"/></svg>`
	// A dangerous element must reject the whole pack rather than silently importing.
	badPack := makeZip(t, map[string][]byte{
		"pack.json": []byte(`{"schemaVersion":1,"id":"meu-pack","name":"Meu Pack","icons":{"tabs":"tabs.svg"}}`),
		"tabs.svg":  []byte(goodSVG),
	})
	if _, err := s.ImportIconPackZip(badPack); err == nil {
		t.Fatal("script/onload/onclick SVG must be rejected")
	}
	safeSVG := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" onload="alert(1)"><g fill="none" stroke="currentColor" stroke-width="2" onclick="bad()"><path d="M3 3H21V21H3Z"/></g></svg>`
	pack := makeZip(t, map[string][]byte{
		"pack.json": []byte(`{"schemaVersion":1,"id":"meu-pack","name":"Meu Pack","icons":{"tabs":"tabs.svg"}}`),
		"tabs.svg":  []byte(safeSVG),
	})
	info, err := s.ImportIconPackZip(pack)
	if err != nil {
		t.Fatal(err)
	}
	icon := info.Icons["tabs"]
	if strings.Contains(strings.ToLower(icon), "onload") || strings.Contains(strings.ToLower(icon), "onclick") || strings.Contains(strings.ToLower(icon), "script") {
		t.Fatalf("sanitization failed: %s", icon)
	}
	if !strings.Contains(icon, "<svg") || !strings.Contains(icon, "xmlns=") || !strings.Contains(icon, "viewBox=") || !strings.Contains(icon, `d="M3 3H21V21H3Z"`) {
		t.Fatalf("sanitized icon lost required content: %s", icon)
	}
	if got := s.ListIconPacks(); len(got) != 1 || got[0].ID != "meu-pack" {
		t.Fatalf("list icon packs = %+v", got)
	}
	if _, err := s.ImportIconPackZip(pack); err == nil {
		t.Fatal("duplicate icon pack must fail")
	}
	if err := s.DeleteIconPack("meu-pack"); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteIconPack("sketch"); err == nil {
		t.Fatal("deleting built-in icon pack must fail")
	}
	// Bad manifest references / ids
	for _, manifest := range []string{
		`{"schemaVersion":1,"id":"x","name":"X","icons":{"tabs":"../secret.svg"}}`,
		`{"schemaVersion":1,"id":"fluent","name":"X","icons":{"tabs":"tabs.svg"}}`,
		`{"schemaVersion":1,"id":"meu-pack","name":"X","icons":{"Bad Name!":"tabs.svg"}}`,
	} {
		z := makeZip(t, map[string][]byte{"pack.json": []byte(manifest), "tabs.svg": []byte(safeSVG)})
		if _, err := s.ImportIconPackZip(z); err == nil {
			t.Errorf("manifest should be rejected: %s", manifest)
		}
	}
}

func TestFontImportReadDelete(t *testing.T) {
	s := newTestStore(t)
	ttf := append([]byte{0x00, 0x01, 0x00, 0x00}, bytes.Repeat([]byte{0x41}, 64)...)
	info, err := s.ImportFontData("Minha Fonte.ttf", ".ttf", ttf)
	if err != nil {
		t.Fatal(err)
	}
	if info.ID == "" || info.Name != "Minha Fonte" || info.Ext != ".ttf" {
		t.Fatalf("unexpected font info: %+v", info)
	}
	data, err := s.ReadFontBase64(info.ID)
	if err != nil {
		t.Fatal(err)
	}
	decoded, _ := base64.StdEncoding.DecodeString(data)
	if !bytes.Equal(decoded, ttf) {
		t.Fatal("font bytes changed")
	}
	info2, err := s.ImportFontData("Minha Fonte.ttf", ".ttf", ttf)
	if err != nil {
		t.Fatal(err)
	}
	if info2.ID == info.ID {
		t.Fatal("duplicate font import must generate a new id")
	}
	if _, err := s.ImportFontData("x.ttf", ".ttf", []byte("not a font")); err == nil {
		t.Fatal("invalid font signature must be rejected")
	}
	if _, err := s.ImportFontData("x.exe", ".exe", ttf); err == nil {
		t.Fatal("unsupported extension must be rejected")
	}
	if _, err := s.SaveSettings(Settings{FontUI: "custom:" + info.ID, FontMono: "custom:missing"}); err != nil {
		t.Fatal(err)
	}
	got := s.LoadSettings()
	if got.FontUI != "custom:"+info.ID || got.FontMono != "" {
		t.Fatalf("font settings normalization failed: %+v", got)
	}
	if err := s.DeleteFont(info.ID); err != nil {
		t.Fatal(err)
	}
	if got := s.LoadSettings(); got.FontUI != "" {
		t.Fatalf("deleted font must be cleared from settings, got %q", got.FontUI)
	}
}

func TestSettingsAndSessionPersistence(t *testing.T) {
	s := newTestStore(t)
	recent := []string{}
	for i := 0; i < 15; i++ {
		recent = append(recent, filepath.Join("C:\\", "nota"+string(rune('a'+i))+".md"))
	}
	recent = append(recent, recent[0])
	got, err := s.SaveSettings(Settings{Theme: "nao-existe", Mode: "roxo", IconPack: "nao-existe", FontUI: "nao", FontMono: "jetbrains-mono", Ligatures: false, InlineTitle: false, RecentFiles: recent})
	if err != nil {
		t.Fatal(err)
	}
	if got.Theme != "graphite" || got.Mode != "dark" || got.IconPack != "auto" || got.FontUI != "" || got.FontMono != "jetbrains-mono" {
		t.Fatalf("normalization unexpected: %+v", got)
	}
	if len(got.RecentFiles) != 10 {
		t.Fatalf("recent files should be capped at 10, got %d", len(got.RecentFiles))
	}
	if loaded := s.LoadSettings(); loaded.Theme != "graphite" || loaded.Ligatures || loaded.InlineTitle || len(loaded.RecentFiles) != 10 {
		t.Fatalf("settings not persisted: %+v", loaded)
	}
	sess, err := s.SaveSession(SessionState{
		Tabs: []SessionTab{
			{Path: "C:\\a.md", Draft: "rascunho", Dirty: true},
			{Title: "Sem título 1", Draft: "novo", Dirty: true},
		},
		Active: 99, ViewMode: "invalido", SidebarOpen: false, SidebarPanel: "files",
	})
	if err != nil {
		t.Fatal(err)
	}
	if sess.Active != 0 || sess.ViewMode != "preview" || sess.SidebarOpen || sess.SidebarPanel != "files" {
		t.Fatalf("session not normalized: %+v", sess)
	}
	loadedSess := s.LoadSession()
	if len(loadedSess.Tabs) != 2 || loadedSess.Tabs[0].Draft != "rascunho" || loadedSess.Tabs[1].Path != "" {
		t.Fatalf("session not persisted: %+v", loadedSess)
	}
	if boot := s.Bootstrap(); boot.AppVersion != appVersion || boot.ThemeCountForTest() != 0 {
		t.Fatalf("bootstrap unexpected: %+v", boot)
	}
}

// ThemeCountForTest exists only in tests to keep Bootstrap assertions readable.
func (b Bootstrap) ThemeCountForTest() int { return len(b.Themes) }
