package main

import (
	"embed"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/dist
var assets embed.FS

const contentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'"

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

func main() {
	store := NewStore(appDataDir())
	service := NewAppService(store)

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
		BackgroundColour: application.NewRGB(27, 28, 30),
		URL:              "/",
	})
	service.attach(app, window)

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
