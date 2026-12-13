"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, FileText, Film, Link2, Loader2, Upload, X } from "lucide-react";
import { Button, Disclosure, Notice, TextField, cn } from "@/components/by";
import { addSource, removeSource } from "@/lib/intake";
import { DOC_ACCEPT, MEDIA_ACCEPT, linkKind, normaliseUrl, refuseFile } from "@/lib/intake-extract";
import { shareFile } from "@/lib/intake-upload";
import { IntakeCard, OptionalTag } from "./intake-shell";

const DOC_HINTS = ["Client tracker", "Media buying SOP", "Call script", "Pricing / offer doc", "Sample report"];

const size = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function sourceIcon(s) {
  if (s.kind === "link") return Link2;
  if (s.section === "creative") return Film;
  return /\.(csv|xlsx)$/i.test(s.name || "") ? FileSpreadsheet : FileText;
}

function SourceRow({ s, onRemove, removing }) {
  const Icon = sourceIcon(s);
  const title = s.kind === "link" ? s.label || linkKind(s.url) : s.name;
  const meta = s.kind === "link" ? s.url : [s.label, size(s.bytes)].filter(Boolean).join(" · ");
  return (
    <li className="flex items-start gap-3 rounded-by-md border border-by-line bg-by-surface px-3 py-2.5">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-by-md bg-by-accent-soft text-by-accent [&_svg]:size-4">
        <Icon aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-by-body font-medium">{title}</span>
        <span className="block truncate text-by-body-sm text-by-muted">{meta}</span>
        {s.note && <span className="mt-1 block text-by-body-sm text-by-warning">{s.note}</span>}
      </span>
      <Button kind="ghost" size="sm" iconOnly aria-label={`Remove ${title}`} onClick={onRemove} loading={removing}>
        <X aria-hidden="true" />
      </Button>
    </li>
  );
}

function DropZone({ accept, hint, label, onFiles, busy }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!busy && e.dataTransfer.files?.length) onFiles([...e.dataTransfer.files]);
      }}
      className={cn(
        "flex flex-col items-center gap-2 rounded-by-lg border border-dashed px-4 py-8 text-center transition-colors",
        over ? "border-by-accent bg-by-accent-soft" : "border-by-accent-line bg-by-accent-soft/40",
      )}
    >
      <span className="grid size-9 place-items-center rounded-by-md bg-by-surface text-by-accent [&_svg]:size-4">
        {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
      </span>
      <p className="text-by-body-lg">
        {busy ? "Reading your files…" : (
          <>Drag files here, or{" "}
            <button type="button" className="font-semibold text-by-accent underline-offset-2 hover:underline" onClick={() => input.current?.click()}>
              choose files
            </button>
          </>
        )}
      </p>
      <p className="text-by-body-sm text-by-muted">{hint}</p>
      <input
        ref={input}
        type="file"
        multiple
        accept={accept}
        aria-label={label}
        className="sr-only"
        onChange={(e) => {
          const files = [...(e.target.files || [])];
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </div>
  );
}

function LinkAdder({ placeholder, withLabel = false, onAdd }) {
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const add = async () => {
    const full = normaliseUrl(url);
    if (!full) return setBad(true);
    setBusy(true);
    try {
      await onAdd({ url: full, label: label.trim() });
      setUrl("");
      setLabel("");
      setBad(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <div className={cn("grid gap-2", withLabel ? "sm:grid-cols-[1fr_180px_auto]" : "grid-cols-[1fr_auto]")}>
        <TextField
          aria-label="Link"
          value={url}
          placeholder={placeholder}
          inputMode="url"
          onChange={(e) => { setUrl(e.target.value); setBad(false); }}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
          error={bad ? "That doesn't look like a link" : undefined}
        />
        {withLabel && <TextField aria-label="Label" value={label} placeholder="Label (optional)" onChange={(e) => setLabel(e.target.value)} />}
        <Button kind="secondary" onClick={add} loading={busy} disabled={!url.trim()}>Add link</Button>
      </div>
    </div>
  );
}

/**
 * Docs & sheets (and, folded, Videos, Looms & creative) for the Share step. Files are read in the
 * browser, kept in private storage and added to the intake; links are added as they are.
 */
export function SourcesSection({ intake, setIntake }) {
  const [busy, setBusy] = useState(null); // "docs" | "creative" | null
  const [removing, setRemoving] = useState(null);
  const [problems, setProblems] = useState([]);
  const sources = intake.sources || [];
  const docs = sources.filter((s) => s.section === "docs");
  const creative = sources.filter((s) => s.section === "creative");

  const upload = async (files, section) => {
    const kind = section === "creative" ? "creative" : "docs";
    const refused = files.map((f) => refuseFile(f, kind)).filter(Boolean);
    const ok = files.filter((f) => !refuseFile(f, kind));
    setProblems(refused);
    if (!ok.length) return;
    setBusy(section);
    try {
      for (const file of ok) {
        try {
          setIntake(await shareFile(file, { section }));
        } catch (e) {
          setProblems((p) => [...p, e?.message ? `${file.name}: ${e.message}` : `Couldn't add '${file.name}'. Please try again.`]);
        }
      }
    } finally {
      setBusy(null);
    }
  };

  const addLink = (section) => async ({ url, label }) => {
    try {
      setIntake(await addSource({ kind: "link", section, url, label }));
      setProblems([]);
    } catch (e) {
      setProblems([e?.message || "Couldn't add that link. Please try again."]);
    }
  };

  const remove = async (id) => {
    setRemoving(id);
    try {
      setIntake(await removeSource(id));
    } catch (e) {
      setProblems([e?.message || "Couldn't remove that. Please try again."]);
    } finally {
      setRemoving(null);
    }
  };

  return (
    <IntakeCard title="Docs & sheets">
      <ul aria-label="Useful things to share" className="-mt-1 mb-4 flex flex-wrap gap-1.5">
        {DOC_HINTS.map((h) => (
          <li key={h} className="rounded-by-sm bg-by-line-soft px-2 py-1 text-by-caption font-medium text-by-text-2">{h}</li>
        ))}
      </ul>

      <DropZone accept={DOC_ACCEPT} hint="PDF, DOCX, TXT, CSV, XLSX · up to 20MB each" label="Upload docs and sheets"
        onFiles={(f) => upload(f, "docs")} busy={busy === "docs"} />
      <p className="mt-2 text-by-body-sm text-by-muted">Private or sensitive doc? Upload the file here. Nothing needs to be made public.</p>

      <div className="mt-4">
        <LinkAdder placeholder="Paste a Google Doc, Sheet, Notion or Drive folder link" onAdd={addLink("docs")} />
        <p className="mt-2 text-by-body-sm text-by-muted">
          Links only open if they&rsquo;re set to &lsquo;Anyone with the link&rsquo;. For private docs, upload the file instead and leave
          your sharing settings alone. Drive folders are fine: we&rsquo;ll open them before your kickoff call.
        </p>
      </div>

      {docs.length > 0 && (
        <ul aria-label="Docs and links you've shared" className="mt-4 flex flex-col gap-2">
          {docs.map((s) => <SourceRow key={s.id} s={s} removing={removing === s.id} onRemove={() => remove(s.id)} />)}
        </ul>
      )}

      {problems.length > 0 && (
        <Notice tone="danger" className="mt-4">
          {problems.length === 1 ? problems[0] : <ul className="list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        </Notice>
      )}

      <div className="mt-5 border-t border-by-line pt-1">
        <Disclosure
          defaultOpen={creative.length > 0}
          label={<span className="flex items-center gap-2"><span className="font-semibold text-by-text">Videos, Looms &amp; creative</span><OptionalTag /></span>}
        >
          <div className="flex flex-col gap-4 pt-3">
            <LinkAdder withLabel placeholder="Paste a Loom, YouTube, Drive or Frame.io link" onAdd={addLink("creative")} />
            <DropZone accept={MEDIA_ACCEPT} hint="PNG, JPG, WebP, GIF, MP4, MOV · up to 50MB each" label="Upload creative files"
              onFiles={(f) => upload(f, "creative")} busy={busy === "creative"} />
            {creative.length > 0 && (
              <ul aria-label="Creative you've shared" className="flex flex-col gap-2">
                {creative.map((s) => <SourceRow key={s.id} s={s} removing={removing === s.id} onRemove={() => remove(s.id)} />)}
              </ul>
            )}
          </div>
        </Disclosure>
      </div>
    </IntakeCard>
  );
}
