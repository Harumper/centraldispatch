// ANSI escape code parser that maps color codes to Tailwind CSS classes.

export interface AnsiSegment {
  text: string;
  className: string;
}

/** Map of ANSI color codes to Tailwind classes. */
const ANSI_COLOR_MAP: Record<number, string> = {
  // Standard colors
  30: 'text-gray-500',     // black
  31: 'text-red-400',      // red
  32: 'text-green-400',    // green
  33: 'text-yellow-400',   // yellow
  34: 'text-blue-400',     // blue
  35: 'text-purple-400',   // magenta
  36: 'text-cyan-400',     // cyan
  37: 'text-gray-200',     // white
  // Bright colors
  90: 'text-gray-500',     // bright black / gray
  91: 'text-red-300',      // bright red
  92: 'text-green-300',    // bright green
  93: 'text-yellow-300',   // bright yellow
  94: 'text-blue-300',     // bright blue
  95: 'text-purple-300',   // bright magenta
  96: 'text-cyan-300',     // bright cyan
  97: 'text-gray-100',     // bright white
};

/**
 * Parse a single ANSI escape sequence (e.g. "1;32") and return the
 * combined Tailwind class string for the active styles.
 */
function parseAnsiCodes(raw: string): string {
  const codes = raw.split(';').map(Number);
  const classes: string[] = [];

  for (const code of codes) {
    if (code === 0) {
      // Reset — return empty so the caller uses the default style
      return '';
    }
    if (code === 1) {
      classes.push('font-bold');
    }
    const colorClass = ANSI_COLOR_MAP[code];
    if (colorClass) {
      classes.push(colorClass);
    }
  }

  return classes.join(' ');
}

/**
 * Split a string containing ANSI escape codes into segments,
 * each with the text content and the Tailwind className to apply.
 *
 * Regex matches ESC[ (or just bare [) followed by numeric params and 'm'.
 * We support both real \x1b[ sequences and bare bracket sequences that
 * appear when the escape char has been stripped.
 */
export function parseAnsi(input: string): AnsiSegment[] {
  // Match: optional ESC char + '[' + semicolon-separated numbers + 'm'
  const ANSI_RE = /(?:\x1b\[|\[)([0-9;]*)m/g;

  const segments: AnsiSegment[] = [];
  let currentClass = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = ANSI_RE.exec(input)) !== null) {
    // Text before this escape sequence
    if (match.index > lastIndex) {
      const text = input.slice(lastIndex, match.index);
      if (text) {
        segments.push({ text, className: currentClass });
      }
    }

    // Update current style from the escape code
    const newClass = parseAnsiCodes(match[1]);
    currentClass = newClass; // reset or set

    lastIndex = match.index + match[0].length;
  }

  // Remaining text after the last escape sequence
  if (lastIndex < input.length) {
    segments.push({ text: input.slice(lastIndex), className: currentClass });
  }

  // If no ANSI codes were found, return the whole string as one segment
  if (segments.length === 0) {
    segments.push({ text: input, className: '' });
  }

  return segments;
}

/** Quick check: does a string contain any ANSI-like codes? */
export function hasAnsiCodes(input: string): boolean {
  return /(?:\x1b\[|\[)[0-9;]*m/.test(input);
}
