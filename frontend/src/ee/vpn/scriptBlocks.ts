// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** The enrollment script's commented blocks (`# ───── N. Title ─────`), for block-by-block copy. */
export interface ScriptBlock { n: number; title: string; text: string }

const HEAD = /^# ───── (\d+)\. (.+?) ─────$/m;

export function scriptBlocks(script: string): ScriptBlock[] {
  return script.split(/^(?=# ───── \d+\. )/m).slice(1).map((text) => {
    const m = HEAD.exec(text)!;
    return { n: Number(m[1]), title: m[2], text: text.replace(/\n+$/, '\n') };
  });
}

/** Offer the script as a file (no server round trip: it is already in the page). */
export function downloadScript(script: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([script], { type: 'text/x-shellscript' }));
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
