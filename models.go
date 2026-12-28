package main

// FileDoc is a Markdown document loaded from disk. Content is always
// normalised to LF; EOL and BOM preserve the original file encoding on save.
type FileDoc struct {
	Path    string `json:"path"`
	Name    string `json:"name"`
	Dir     string `json:"dir"`
	Content string `json:"content"`
	Hash    string `json:"hash"`
	ModTime int64  `json:"modTime"`
	Size    int64  `json:"size"`
	EOL     string `json:"eol"`
	BOM     bool   `json:"bom"`
}

type FileEntry struct {
	Path string `json:"path"`
	Rel  string `json:"rel"`
	Name string `json:"name"`
}

type SaveRequest struct {
	Path         string `json:"path"`
	Content      string `json:"content"`
	ExpectedHash string `json:"expectedHash"`
	EOL          string `json:"eol"`
	BOM          bool   `json:"bom"`
	Force        bool   `json:"force"`
}

type SaveResult struct {
	OK       bool    `json:"ok"`
	Conflict bool    `json:"conflict"`
	Missing  bool    `json:"missing"`
	Error    string  `json:"error"`
	Doc      FileDoc `json:"doc"`
}

type Settings struct {
	Theme       string   `json:"theme"`
	Mode        string   `json:"mode"`
	IconPack    string   `json:"iconPack"`
	FontUI      string   `json:"fontUi"`
	FontMono    string   `json:"fontMono"`
	Ligatures   bool     `json:"ligatures"`
	InlineTitle bool     `json:"inlineTitle"`
	AutoSave    bool     `json:"autoSave"`
	AccentColor string   `json:"accentColor"`
	RecentFiles []string `json:"recentFiles"`
}

type SessionTab struct {
	Path  string `json:"path"`
	Title string `json:"title"`
	Draft string `json:"draft"`
	Dirty bool   `json:"dirty"`
}

type SessionState struct {
	Tabs         []SessionTab `json:"tabs"`
	Active       int          `json:"active"`
	ViewMode     string       `json:"viewMode"`
	SidebarOpen  bool         `json:"sidebarOpen"`
	SidebarPanel string       `json:"sidebarPanel"`
}

type ThemeInfo struct {
	ID              string   `json:"id"`
	Name            string   `json:"name"`
	Version         string   `json:"version"`
	Description     string   `json:"description"`
	Builtin         bool     `json:"builtin"`
	Modes           []string `json:"modes"`
	DefaultMode     string   `json:"defaultMode"`
	DefaultIconPack string   `json:"defaultIconPack"`
	CSS             string   `json:"css"`
	Swatch          []string `json:"swatch"`
}

type IconPackInfo struct {
	ID      string            `json:"id"`
	Name    string            `json:"name"`
	Builtin bool              `json:"builtin"`
	Icons   map[string]string `json:"icons"`
}

type FontInfo struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	FileName string `json:"fileName"`
	Ext      string `json:"ext"`
	Size     int64  `json:"size"`
}

type Bootstrap struct {
	Settings     Settings       `json:"settings"`
	Themes       []ThemeInfo    `json:"themes"`
	IconPacks    []IconPackInfo `json:"iconPacks"`
	Fonts        []FontInfo     `json:"fonts"`
	Session      SessionState   `json:"session"`
	LaunchPaths  []string       `json:"launchPaths"`
	AppVersion   string         `json:"appVersion"`
	DataDir      string         `json:"dataDir"`
	DocumentsDir string         `json:"documentsDir"`
}

type themeManifest struct {
	SchemaVersion   int                          `json:"schemaVersion"`
	ID              string                       `json:"id"`
	Name            string                       `json:"name"`
	Version         string                       `json:"version"`
	Description     string                       `json:"description"`
	Modes           []string                     `json:"modes"`
	DefaultMode     string                       `json:"defaultMode"`
	DefaultIconPack string                       `json:"defaultIconPack"`
	Swatch          []string                     `json:"swatch"`
	Tokens          map[string]map[string]string `json:"tokens"`
	CustomCSS       string                       `json:"customCss,omitempty"`
}

type iconPackManifest struct {
	SchemaVersion int               `json:"schemaVersion"`
	ID            string            `json:"id"`
	Name          string            `json:"name"`
	Icons         map[string]string `json:"icons"`
}

type fontsIndex struct {
	Fonts []FontInfo `json:"fonts"`
}

type themeRecord struct {
	Manifest themeManifest `json:"manifest"`
	CSS      string        `json:"css"`
}
