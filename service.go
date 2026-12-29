package main

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// AppService is the bridge exposed to the frontend through Wails bindings.
// All filesystem access goes through this service and Store.
type AppService struct {
	store       *Store
	app         *application.App
	window      *application.WebviewWindow
	launchPaths []string

	approveClose func()
}

func NewAppService(store *Store) *AppService {
	return &AppService{store: store}
}

func (a *AppService) SetLaunchPaths(paths []string) {
	a.launchPaths = paths
}

func (a *AppService) attach(app *application.App, window *application.WebviewWindow) {
	a.app = app
	a.window = window
}

func (a *AppService) setApproveClose(fn func()) {
	a.approveClose = fn
}

// ApproveClose lets a pending window close proceed. The frontend calls it once
// its session and drafts have been written in response to graphite:before-close.
func (a *AppService) ApproveClose() {
	if a.approveClose != nil {
		a.approveClose()
	}
}

// GetBootstrap returns everything the frontend needs on startup.
func (a *AppService) GetBootstrap() Bootstrap {
	b := a.store.Bootstrap()
	b.LaunchPaths = a.launchPaths
	return b
}

func (a *AppService) SaveSettings(settings Settings) (Settings, error) {
	return a.store.SaveSettings(settings)
}

func (a *AppService) SaveSession(session SessionState) (SessionState, error) {
	return a.store.SaveSession(session)
}

func (a *AppService) ReadFile(path string) (FileDoc, error) {
	return a.store.ReadFile(path)
}

func (a *AppService) SaveFile(req SaveRequest) SaveResult {
	return a.store.SaveFile(req)
}

func (a *AppService) RenameFile(path, newBase string) (FileDoc, error) {
	return a.store.RenameFile(path, newBase)
}

func (a *AppService) ListFolderFiles(dir string) []FileEntry {
	return a.store.ListFolderFiles(dir)
}

func (a *AppService) ResolveRelativeFile(basePath, href string) (string, error) {
	return a.store.ResolveRelativeFile(basePath, href)
}

func (a *AppService) DeleteTheme(id string) error {
	return a.store.DeleteTheme(id)
}

func (a *AppService) DeleteIconPack(id string) error {
	return a.store.DeleteIconPack(id)
}

func (a *AppService) DeleteFont(id string) error {
	return a.store.DeleteFont(id)
}

func (a *AppService) ReadFont(id string) (string, error) {
	return a.store.ReadFontBase64(id)
}

func (a *AppService) ReadImageDataURL(basePath, src string) (string, error) {
	return a.store.ReadImageDataURL(basePath, src)
}

func (a *AppService) ImportDroppedImage(basePath, sourcePath string) (string, error) {
	return a.store.ImportDroppedImage(basePath, sourcePath)
}

func (a *AppService) SaveClipboardImage(basePath, mimeType, base64Data string) (string, error) {
	return a.store.SaveClipboardImage(basePath, mimeType, base64Data)
}

func (a *AppService) OpenExternal(rawURL string) error {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return errors.New("URL inválida")
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https":
		if u.Host == "" {
			return errors.New("URL inválida")
		}
	case "mailto":
	default:
		return errors.New("apenas links http, https e mailto podem ser abertos")
	}
	if a.app == nil || a.app.Browser == nil {
		return errors.New("navegador externo indisponível")
	}
	return a.app.Browser.OpenURL(u.String())
}

func (a *AppService) dialog() (*application.OpenFileDialogStruct, error) {
	if a.app == nil {
		return nil, errors.New("diálogo indisponível")
	}
	return a.app.Dialog.OpenFile(), nil
}

// OpenFilesDialog opens the native multi-select dialog and returns absolute paths.
func (a *AppService) OpenFilesDialog() ([]string, error) {
	d, err := a.dialog()
	if err != nil {
		return []string{}, err
	}
	d.SetTitle("Abrir arquivo Markdown").
		AddFilter("Markdown", "*.md;*.markdown;*.mdown;*.mkd").
		AddFilter("Todos os arquivos", "*.*").
		CanChooseFiles(true).
		CanChooseDirectories(false)
	if a.window != nil {
		d.AttachToWindow(a.window)
	}
	paths, err := d.PromptForMultipleSelection()
	if err != nil {
		// Cancelling a native dialog is not an error for the caller.
		return []string{}, nil
	}
	return paths, nil
}

// SaveAsDialog shows the native Save As dialog and returns the chosen path.
func (a *AppService) SaveAsDialog(defaultName, startDir string) (string, error) {
	if a.app == nil {
		return "", errors.New("diálogo indisponível")
	}
	name := strings.TrimSpace(defaultName)
	if name == "" {
		name = "Sem título.md"
	}
	name = filepath.Base(strings.ReplaceAll(name, "\\", "/"))
	if !isMarkdownPath(name) {
		name += ".md"
	}
	d := a.app.Dialog.SaveFile()
	d.SetOptions(&application.SaveFileDialogOptions{Title: "Salvar como"})
	d.AddFilter("Markdown", "*.md;*.markdown;*.mdown;*.mkd").
		SetFilename(name)
	if startDir != "" {
		if info, err := os.Stat(startDir); err == nil && info.IsDir() {
			d.SetDirectory(startDir)
		}
	}
	if a.window != nil {
		d.AttachToWindow(a.window)
	}
	path, err := d.PromptForSingleSelection()
	if err != nil || strings.TrimSpace(path) == "" {
		return "", nil
	}
	if !isMarkdownPath(path) {
		path += ".md"
	}
	return filepath.Clean(path), nil
}

func (a *AppService) readChosenZip() ([]byte, string, error) {
	if a.app == nil {
		return nil, "", errors.New("diálogo indisponível")
	}
	d := a.app.Dialog.OpenFile().SetTitle("Escolher pacote .zip").
		AddFilter("Pacote Graphite (.zip)", "*.zip").
		CanChooseFiles(true).CanChooseDirectories(false)
	if a.window != nil {
		d.AttachToWindow(a.window)
	}
	path, err := d.PromptForSingleSelection()
	if err != nil || path == "" {
		return nil, "", errors.New("seleção cancelada")
	}
	info, err := os.Stat(path)
	if err != nil {
		return nil, "", errors.New("não foi possível ler o pacote")
	}
	if info.Size() > maxZipBytes {
		return nil, "", fmt.Errorf("pacote grande demais (limite de %d MB)", maxZipBytes>>20)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, "", errors.New("não foi possível ler o pacote")
	}
	return data, path, nil
}

func (a *AppService) ImportThemeDialog() (ThemeInfo, error) {
	data, _, err := a.readChosenZip()
	if err != nil {
		return ThemeInfo{}, err
	}
	return a.store.ImportThemeZip(data)
}

func (a *AppService) ImportIconPackDialog() (IconPackInfo, error) {
	data, _, err := a.readChosenZip()
	if err != nil {
		return IconPackInfo{}, err
	}
	return a.store.ImportIconPackZip(data)
}

func (a *AppService) ImportFontDialog() (FontInfo, error) {
	if a.app == nil {
		return FontInfo{}, errors.New("diálogo indisponível")
	}
	d := a.app.Dialog.OpenFile().SetTitle("Importar fonte").
		AddFilter("Fontes (TTF, OTF, WOFF2)", "*.ttf;*.otf;*.woff2").
		CanChooseFiles(true).CanChooseDirectories(false)
	if a.window != nil {
		d.AttachToWindow(a.window)
	}
	path, err := d.PromptForSingleSelection()
	if err != nil || path == "" {
		return FontInfo{}, errors.New("seleção cancelada")
	}
	info, err := os.Stat(path)
	if err != nil || info.IsDir() {
		return FontInfo{}, errors.New("arquivo de fonte inválido")
	}
	if info.Size() > maxCustomFont {
		return FontInfo{}, fmt.Errorf("fonte grande demais (limite de %d MB)", maxCustomFont>>20)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return FontInfo{}, errors.New("não foi possível ler a fonte")
	}
	return a.store.ImportFontData(filepath.Base(path), strings.ToLower(filepath.Ext(path)), data)
}
