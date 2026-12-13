"use client";

import { useState } from "react";
import { Globe, Loader2, AlertCircle, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/primitives/dialog";
import { Button } from "@/components/primitives/button";

/** Why a load failed, in words, and whether opening the URL in a tab can get the JSON. */
interface LoadError {
  text: string;
  /** The URL to offer in a new tab (the browser can show what a page can't read). */
  openUrl?: string;
}

/** A failed response: what its status means for the person loading it. */
function statusError(status: number, statusText: string, url: string): LoadError {
  const code = `${status}${statusText ? ` ${statusText}` : ""}`;
  if (status === 401 || status === 403)
    return { text: `The server refused the request (${code}). It needs a sign-in or a token, which this dialog can't send. Open it in a tab where you're signed in, then copy the JSON and paste it here.`, openUrl: url };
  if (status === 404) return { text: `Nothing at that address (${code}). Check the URL.` };
  return { text: `The server answered with an error (${code}).`, openUrl: url };
}

interface FetchUrlDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLoaded: (text: string, name: string) => void;
}

export function FetchUrlDialog({ open, onOpenChange, onLoaded }: FetchUrlDialogProps) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<LoadError | null>(null);

  const handleFetch = async () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      setError({ text: "Enter a valid http(s) URL" });
      return;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      setError({ text: "Only http and https URLs are supported" });
      return;
    }
    setError(null);
    setLoading(true);
    try {
      let res: Response;
      try {
        res = await fetch(trimmed, { headers: { Accept: "application/json" } });
      } catch {
        // The browser gives no detail here on purpose. Almost always the site
        // doesn't allow other pages to read it (CORS); otherwise it's
        // unreachable (offline, VPN-only, a typo in the host).
        setError({
          text: "Your browser blocked this. The site doesn't let other pages read its data (CORS), or it can't be reached from here. Open it in a new tab, then copy the JSON and paste it here.",
          openUrl: parsed.href,
        });
        return;
      }
      if (!res.ok) {
        setError(statusError(res.status, res.statusText, parsed.href));
        return;
      }
      const text = await res.text();
      const name = parsed.pathname.split("/").pop() || parsed.hostname;
      onLoaded(text, name);
      onOpenChange(false);
      setUrl("");
      toast.success(`Loaded ${name}`);
    } catch (err) {
      setError({ text: err instanceof Error ? err.message : "Couldn't read the response." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setError(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe size={14} className="text-text-muted" />
            Fetch JSON from URL
          </DialogTitle>
          <DialogDescription>
            Load JSON from an address that allows other sites to read it. The
            request goes straight from your browser — nothing is proxied
            through a server.
          </DialogDescription>
        </DialogHeader>

        <div className="px-5 pb-5 space-y-3">
          <input
            type="url"
            value={url}
            onChange={(e) => { setUrl(e.target.value); if (error) setError(null); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !loading) { e.preventDefault(); void handleFetch(); }
            }}
            placeholder="https://api.example.com/data.json"
            spellCheck={false}
            autoFocus
            className="w-full h-10 rounded-lg border border-border bg-surface px-3 font-mono text-sm text-text placeholder:text-text-faint outline-none focus:border-brand transition-colors"
          />

          {error && (
            <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
              <span className="flex items-start gap-2">
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <span>{error.text}</span>
              </span>
              {error.openUrl && (
                <Button asChild variant="secondary" size="sm" className="ml-[22px]">
                  <a href={error.openUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={14} aria-hidden />
                    Open in new tab
                  </a>
                </Button>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleFetch()}
              disabled={loading || !url.trim()}
            >
              {loading && <Loader2 size={14} className="animate-spin" />}
              {loading ? "Fetching…" : "Fetch"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
