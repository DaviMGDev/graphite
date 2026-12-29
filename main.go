package main

import (
	"embed"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/dist
var assets embed.FS

const contentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' https: http: data: blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'"

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", contentSecurityPolicy)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}

func appDataDir() string {
	base, err := os.UserConfigDir()
	if err != nil || base == "" {
		home, _ := os.UserHomeDir()
		base = filepath.Join(home, "AppData", "Roaming")
	}
	return filepath.Join(base, "Graphite")
}

const cliVersion = "0.2.0"

func parseCLIArgs(args []string) []string {
	var paths []string
	afterDashDash := false
	for _, arg := range args {
		if !afterDashDash {
			switch arg {
			case "-h", "--help":
				attachParentConsole()
				fmt.Print("Graphite — Editor Markdown desktop local-first\n\nUso:\n  graphite [opções] [arquivos...]\n\nOpções:\n  -h, --help      Mostra esta ajuda\n  -v, --version   Mostra a versão do Graphite\n")
				os.Exit(0)
			case "-v", "--version":
				attachParentConsole()
				fmt.Printf("graphite %s\n", cliVersion)
				os.Exit(0)
			case "--":
				afterDashDash = true
				continue
			}
			if strings.HasPrefix(arg, "-") {
				attachParentConsole()
				fmt.Fprintf(os.Stderr, "graphite: opção desconhecida: %s\nUse --help para ver as opções disponíveis.\n", arg)
				os.Exit(2)
			}
		}
		if abs, err := filepath.Abs(arg); err == nil {
			paths = append(paths, abs)
		} else {
			paths = append(paths, arg)
		}
	}
	return paths
}

func main() {
	launchPaths := parseCLIArgs(os.Args[1:])
	store := NewStore(appDataDir())
	service := NewAppService(store)
	service.SetLaunchPaths(launchPaths)

	opts := application.Options{
		Name:        "Graphite",
		Description: "Editor Markdown desktop local-first com temas, ícones e fontes personalizáveis",
		Services: []application.Service{
			application.NewService(service),
		},
		Assets: application.AssetOptions{
			Handler:    application.AssetFileServerFS(assets),
			Middleware: securityHeaders,
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	}
	app := application.New(opts)

	window := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:             "main",
		Title:            "Graphite",
		Width:            1280,
		Height:           820,
		MinWidth:         900,
		MinHeight:        560,
		Frameless:        true,
		EnableFileDrop:   true,
		BackgroundColour: application.NewRGB(27, 28, 30),
		URL:              "/",
	})
	service.attach(app, window)
	window.OnWindowEvent(events.Common.WindowFilesDropped, func(e *application.WindowEvent) {
		files := e.Context().DroppedFiles()
		if len(files) > 0 {
			window.EmitEvent("graphite:files-dropped", files)
		}
	})

	// Give the frontend a moment to write its session (tabs, drafts) before the
	// window goes away. 0 = open, 1 = waiting for the renderer, 2 = close approved.
	var closing atomic.Int32
	approveClose := func() {
		if closing.CompareAndSwap(1, 2) {
			window.Close()
		}
	}
	service.setApproveClose(approveClose)
	window.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		switch closing.Load() {
		case 0:
			e.Cancel()
			closing.Store(1)
			window.EmitEvent("graphite:before-close")
			// Never trap the user if the renderer is unresponsive.
			time.AfterFunc(2500*time.Millisecond, approveClose)
		case 1:
			e.Cancel()
		}
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
