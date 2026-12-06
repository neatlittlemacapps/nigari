package main

import (
	"context"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"golang.org/x/crypto/acme/autocert"

	"nigari/server"
)

//go:embed all:web/dist
var distFS embed.FS

// The second frontend (spec 031), built beside web/ and served only with
// NIGARI_NEXT=1. web-next/dist/.gitkeep keeps a checkout that has not built
// it compilable; nextFrontend refuses the setting on such a binary.
//
//go:embed all:web-next/dist
var nextFS embed.FS

// The notices travel with the binary, not only with the repository. Somebody
// who installs nigari with one command never sees GitHub, and "the notice
// accompanies what you ship" is the one duty almost every licence here imposes.
//
//go:embed THIRD-PARTY-NOTICES.md
var noticesMD string

func main() {
	// Before anything reads a variable or opens a file: an old SALT_ name
	// left in a service file must stop the start, not be ignored (spec 011).
	ignored, envRefusal := server.CheckOldEnv(os.Environ())
	if envRefusal != nil {
		log.Print(envRefusal)
		os.Exit(2)
	}
	for _, line := range ignored {
		log.Print(line)
	}

	dataDir := server.EnvOr("DATA", "./data")

	// CLI subcommands for operations (backup/restore). No server needed.
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "backup":
			dest := "nigari-backup.tar.gz"
			if len(os.Args) > 2 {
				dest = os.Args[2]
			}
			if err := server.Backup(dataDir, dest); err != nil {
				log.Fatalf("backup: %v", err)
			}
			fmt.Printf("Backup written to %s\n", dest)
			return
		case "restore":
			if len(os.Args) < 3 {
				log.Fatal("usage: nigari restore <backup.tar.gz>")
			}
			report, err := server.Restore(dataDir, os.Args[2])
			if err != nil {
				log.Fatalf("restore: %v", err)
			}
			fmt.Printf("Restored %s into %s\n%s\n", os.Args[2], dataDir, report)
			return
		case "version":
			// The release, and the newest upgrade step it knows: what an
			// operator compares with "upgrade step N" in a refusal (spec 008).
			fmt.Printf("%s (upgrade step %d)\n", server.Version, server.NewestStep())
			return
		case "fix-notion-rows":
			// One-time: strip Notion's repeated "# title + Property: value"
			// preamble from existing database-row bodies (run with the server
			// stopped — it takes the sole SQLite connection).
			n, err := server.FixNotionRows(dataDir)
			if err != nil {
				log.Fatalf("fix-notion-rows: %v", err)
			}
			fmt.Printf("Cleaned %d row bodies\n", n)
			return
		default:
			fmt.Fprintf(os.Stderr, "unknown command %q\n", os.Args[1])
			fmt.Fprintln(os.Stderr, "usage: nigari [backup [file] | restore <file> | version | fix-notion-rows]")
			os.Exit(2)
		}
	}

	addr := server.EnvOr("ADDR", ":8420")
	certFile := server.Env("TLS_CERT")
	keyFile := server.Env("TLS_KEY")

	dist, err := fs.Sub(distFS, "web/dist")
	if err != nil {
		log.Fatalf("embedded frontend missing: %v", err)
	}

	// Before New: a refused setting must stop the start before the database
	// is opened or upgraded, so nothing about the data changes (spec 031).
	next, err := nextFrontend(server.Env("NEXT"), nextFS)
	if err != nil {
		log.Print(err)
		os.Exit(2)
	}

	srv, err := server.New(dataDir, dist)
	if err == nil {
		srv.SetNotices(noticesMD)
	}
	var refusal *server.UpgradeRefusal
	if errors.As(err, &refusal) {
		serveRefusal(refusal, addr, certFile, keyFile)
		return
	}
	if err != nil {
		log.Fatalf("startup: %v", err)
	}
	// The server's own reads (share-page stylesheet, print icons, MCP logo)
	// come from the current build whichever frontend "/" serves.
	if next != nil {
		srv.ServeFrontend(next)
		log.Print("serving the new frontend (NIGARI_NEXT=1)")
	}
	srv.SetAddr(addr)
	// A persistent Cloudflare tunnel enabled in the settings comes back up on
	// its own after every restart — public access is part of the product.
	srv.AutostartTunnel()

	httpSrv := &http.Server{Addr: addr, Handler: srv}

	// Serve in the background; the main goroutine waits for a termination signal
	// so we can drain in-flight requests and checkpoint the DB before exiting.
	serveErr := make(chan error, 1)
	go func() {
		// Built-in HTTPS (admin setting): Let's Encrypt via autocert — no
		// reverse proxy needed. Requires ports 80+443 and public DNS.
		if domain, enabled := srv.PublicHTTPSConfig(); enabled && domain != "" && certFile == "" {
			m := &autocert.Manager{
				Prompt:     autocert.AcceptTOS,
				HostPolicy: autocert.HostWhitelist(domain),
				Cache:      autocert.DirCache(filepath.Join(dataDir, "certs")),
			}
			// :80 answers the ACME challenge and redirects everything else.
			go func() {
				if err := http.ListenAndServe(":80", m.HTTPHandler(nil)); err != nil {
					log.Printf("http-01 listener: %v", err)
				}
			}()
			httpSrv.Addr = ":443"
			httpSrv.TLSConfig = m.TLSConfig()
			log.Printf("nigari %s listening on :443 (auto-HTTPS for %s, data: %s)", server.Version, domain, dataDir)
			serveErr <- httpSrv.ListenAndServeTLS("", "")
			return
		}
		if certFile != "" && keyFile != "" {
			log.Printf("nigari %s listening on %s (TLS, data: %s)", server.Version, addr, dataDir)
			serveErr <- httpSrv.ListenAndServeTLS(certFile, keyFile)
		} else {
			log.Printf("nigari %s listening on %s (data: %s)", server.Version, addr, dataDir)
			serveErr <- httpSrv.ListenAndServe()
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)

	select {
	case err := <-serveErr:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	case sig := <-stop:
		log.Printf("received %s, shutting down…", sig)
		// Cloudflare first: the edge has to hear that this connector is leaving,
		// otherwise it keeps routing to a dead process and the public domain is
		// down for minutes after every restart. Autostart stays enabled — this
		// is a restart, not the admin switching public access off.
		srv.SignalTunnelStop()
		ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
		defer cancel()
		if err := httpSrv.Shutdown(ctx); err != nil {
			log.Printf("graceful shutdown: %v", err)
		}
		// Only collect now — the SIGTERM already ran during the drain. Together
		// the stop stays under systemd's TimeoutStopSec (20s).
		srv.AwaitTunnelStop(4 * time.Second)
		if err := srv.Close(); err != nil {
			log.Printf("db close: %v", err)
		}
		log.Print("stopped cleanly")
	}
}

// nextFrontend decides which build "/" serves (spec 031). Only "1" turns the
// second frontend on: a typo or "true" must never expose an unfinished
// interface on a real instance. Turned on in a binary built without it, the
// start stops with a sentence instead of serving an empty page.
func nextFrontend(setting string, embedded fs.FS) (fs.FS, error) {
	if setting != "1" {
		return nil, nil
	}
	next, err := fs.Sub(embedded, "web-next/dist")
	if err == nil {
		_, err = fs.Stat(next, "index.html")
	}
	if err != nil {
		return nil, errors.New("NIGARI_NEXT=1, but this binary was built without the new frontend (web-next/dist is empty). Build it with make build, or unset NIGARI_NEXT.")
	}
	return next, nil
}

// serveRefusal keeps a refused start reachable: the sentence goes to the log,
// and the usual address answers every request with it until nigari is
// stopped (FR-019), instead of the process exiting and leaving a browser with
// nothing but "connection refused".
func serveRefusal(r *server.UpgradeRefusal, addr, certFile, keyFile string) {
	log.Printf("nigari %s did not start (%s): %s", server.Version, r.Code, r.Sentence)
	httpSrv := &http.Server{Addr: addr, Handler: server.RefusalHandler(r)}
	go func() {
		var err error
		if certFile != "" && keyFile != "" {
			err = httpSrv.ListenAndServeTLS(certFile, keyFile)
		} else {
			err = httpSrv.ListenAndServe()
		}
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()
	log.Printf("serving the refusal on %s until nigari is stopped", addr)
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop
	httpSrv.Close()
	os.Exit(1)
}
