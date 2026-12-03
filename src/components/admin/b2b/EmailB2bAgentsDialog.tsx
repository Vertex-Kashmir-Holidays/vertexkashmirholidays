"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, Loader2, MessageCircle, Paperclip, Send, X } from "lucide-react";
import {
  B2B_ATTACHMENT_ACCEPT,
  B2B_ATTACHMENT_MAX_BYTES,
  B2B_ATTACHMENT_TYPES,
  B2B_MESSAGE_TEMPLATES,
  type B2bMessageTemplate,
} from "@/lib/b2b/communication";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/organisms/dialog";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Agents ticked in the list (any status). */
  selected: { id: string; label: string }[];
  /** How many agents are ACTIVE — the audience for "all". */
  activeCount: number;
  /** Tagged B2B request — sends to that request's agent only, opening with
   *  the request's details. */
  request?: { id: string; label: string; agentLabel: string };
  /** Called after a successful send (e.g. to refresh the history). */
  onSent?: () => void;
}

const fileToBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const inputCls =
  "w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25";

/**
 * Compose an information email to B2B agents — every active agent, or just the
 * ones ticked in the list (POST /api/admin/b2b-agents/email). Each agent gets
 * their own copy in the standard branded template, addressed by name.
 */
export function EmailB2bAgentsDialog({
  open,
  onOpenChange,
  selected,
  activeCount,
  request,
  onSent,
}: Props) {
  const [audience, setAudience] = useState<"all" | "selected">("all");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  // WhatsApp: one prefilled chat per agent, opened by staff one at a time.
  const [waChats, setWaChats] = useState<{ id: string; label: string; href: string | null }[] | null>(null);

  // Templates built from live data (e.g. "Updated package rates" from the
  // active rate card) — loaded when the dialog opens, listed first.
  const [liveTemplates, setLiveTemplates] = useState<B2bMessageTemplate[]>([]);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/admin/b2b-agents/templates")
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((d: { templates?: B2bMessageTemplate[] }) => {
        if (!cancelled) setLiveTemplates(d.templates ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);
  const templates = [...liveTemplates, ...B2B_MESSAGE_TEMPLATES];

  function applyTemplate(key: string) {
    const t = templates.find((x) => x.key === key);
    if (!t) return;
    setSubject(t.subject);
    setMessage(t.message);
  }

  function pickFile(f: File | null) {
    if (!f) return setFile(null);
    if (!(B2B_ATTACHMENT_TYPES as readonly string[]).includes(f.type)) {
      toast.error("Attach a PDF, image, Word or Excel file.");
      return;
    }
    if (f.size > B2B_ATTACHMENT_MAX_BYTES) {
      toast.error("The attachment must be under 3 MB.");
      return;
    }
    setFile(f);
  }

  // Opening with agents ticked defaults to those; otherwise to everyone.
  useEffect(() => {
    if (open) {
      setAudience(selected.length > 0 ? "selected" : "all");
      setWaChats(null);
    }
  }, [open, selected.length]);

  const count = request ? 1 : audience === "selected" ? selected.length : activeCount;
  const canSend = !sending && count > 0 && subject.trim().length >= 3 && message.trim().length >= 10;

  // Same audience and message as the email, as WhatsApp chats to open.
  async function prepareWhatsApp() {
    if (!canSend) return;
    setSending(true);
    try {
      const res = await fetch("/api/admin/b2b-agents/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(request
            ? { requestId: request.id }
            : audience === "selected"
              ? { agentIds: selected.map((s) => s.id) }
              : {}),
          subject: subject.trim(),
          message: message.trim(),
          ...(file ? { attachmentName: file.name } : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        chats?: { id: string; label: string; href: string | null }[];
      };
      if (!res.ok || !json.chats) throw new Error(json.error ?? "Could not prepare the WhatsApp messages.");
      setWaChats(json.chats);
      onSent?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not prepare the WhatsApp messages.");
    } finally {
      setSending(false);
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setSending(true);
    try {
      const res = await fetch("/api/admin/b2b-agents/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(request
            ? { requestId: request.id }
            : audience === "selected"
              ? { agentIds: selected.map((s) => s.id) }
              : {}),
          subject: subject.trim(),
          message: message.trim(),
          ...(file
            ? { attachment: { name: file.name, type: file.type, data: await fileToBase64(file) } }
            : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        sent?: number;
        failed?: number;
      };
      if (!res.ok) throw new Error(json.error ?? "Could not send the email.");
      if (json.failed) {
        toast.warning(`Sent to ${json.sent} agent(s); ${json.failed} could not be delivered.`);
      } else {
        toast.success(`Email sent to ${json.sent} agent${json.sent === 1 ? "" : "s"}.`);
      }
      setSubject("");
      setMessage("");
      setFile(null);
      onOpenChange(false);
      onSent?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the email.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !sending && onOpenChange(o)}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{request ? "Follow up with the agent" : "Email B2B agents"}</DialogTitle>
        </DialogHeader>
        <DialogDescription>
          Each agent gets their own copy, addressed by name, in the standard Vertex email template.
          Agents never see who else received it.
        </DialogDescription>

        {waChats ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Open each chat — the message is filled in, just press Send in WhatsApp.
              {file ? " Attach the file there yourself; WhatsApp links can't carry files." : ""}
            </p>
            <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {waChats.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate font-semibold text-foreground">{c.label}</span>
                  {c.href ? (
                    <a
                      href={c.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white hover:brightness-95"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open chat
                    </a>
                  ) : (
                    <span className="shrink-0 text-xs text-muted-foreground">No phone number</span>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWaChats(null)}
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubject("");
                  setMessage("");
                  setFile(null);
                  onOpenChange(false);
                }}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:brightness-110"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={send} className="space-y-4">
          {request ? (
            <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Tagged request</p>
              <p className="font-semibold text-foreground">{request.label}</p>
              <p className="text-xs text-muted-foreground">
                To {request.agentLabel} — the email opens with this request&apos;s details.
              </p>
            </div>
          ) : (
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Send to
            </legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="audience"
                checked={audience === "all"}
                onChange={() => setAudience("all")}
              />
              All active agents ({activeCount})
            </label>
            <label
              className={`flex items-start gap-2 text-sm ${selected.length === 0 ? "text-muted-foreground" : ""}`}
            >
              <input
                type="radio"
                name="audience"
                className="mt-1"
                disabled={selected.length === 0}
                checked={audience === "selected"}
                onChange={() => setAudience("selected")}
              />
              <span>
                Selected agents ({selected.length})
                {selected.length === 0 ? (
                  <span className="block text-xs">Tick agents in the list to send to just them.</span>
                ) : (
                  <span className="block text-xs text-muted-foreground">
                    {selected
                      .slice(0, 6)
                      .map((s) => s.label)
                      .join(", ")}
                    {selected.length > 6 ? ` and ${selected.length - 6} more` : ""}
                  </span>
                )}
              </span>
            </label>
          </fieldset>
          )}

          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Start from
            </span>
            <select
              className={inputCls + " mt-1"}
              value=""
              onChange={(e) => applyTemplate(e.target.value)}
            >
              <option value="">Blank message</option>
              {templates.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Title
            </span>
            <input
              className={inputCls + " mt-1"}
              value={subject}
              maxLength={150}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Winter 2026 rates are now available"
            />
          </label>

          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Description
            </span>
            <textarea
              className={inputCls + " mt-1"}
              rows={8}
              maxLength={5000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                "Write the message. Leave a blank line between paragraphs.\n\nThe email opens with “Dear <agent's name>,” and closes with the B2B Partnerships Team sign-off, so you don't need to add either."
              }
            />
          </label>

          <div>
            <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Attachment (optional)
            </span>
            {file ? (
              <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{file.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {(file.size / 1024 / 1024).toFixed(1)} MB
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  aria-label="Remove attachment"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-sm text-muted-foreground hover:bg-muted">
                <Paperclip className="h-4 w-4" />
                Add a file — PDF, image, Word or Excel, up to 3 MB
                <input
                  type="file"
                  accept={B2B_ATTACHMENT_ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    pickFile(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={sending}
              onClick={() => onOpenChange(false)}
              className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canSend}
              onClick={prepareWhatsApp}
              title="Send the same message on WhatsApp"
              className="inline-flex items-center gap-2 rounded-xl border border-[#25D366] px-4 py-2 text-sm font-bold text-[#128C7E] transition hover:bg-[#25D366]/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#25D366]"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </button>
            <button
              type="submit"
              disabled={!canSend}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send to {count} agent{count === 1 ? "" : "s"}
            </button>
          </div>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
