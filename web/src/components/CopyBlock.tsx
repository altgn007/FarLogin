import { useState } from 'react';

/** A read-only code block with a "Copy" button. */
export function CopyBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be denied (e.g. plain HTTP); the text is still selectable.
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-zinc-800">
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-3 py-1.5">
        <span className="text-xs text-zinc-400">{label}</span>
        <button
          type="button"
          onClick={() => void copy()}
          className="rounded px-2 py-0.5 text-xs text-zinc-300 transition hover:bg-zinc-800 hover:text-emerald-400"
        >
          {copied ? 'Copied ✓' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto bg-[#0c0c0f] p-3 font-mono text-xs leading-relaxed text-zinc-200">
        {text}
      </pre>
    </div>
  );
}
