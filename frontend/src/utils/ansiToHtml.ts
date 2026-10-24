// SPDX-License-Identifier: AGPL-3.0-or-later
// ANSI escape code parser that maps color codes to Tailwind CSS classes.

export interface AnsiSegment {
  text: string;
  className: string;
}

const ANSI_COLOR_MAP: Record<number, string> = {
  30: 'text-gray-500',   31: 'text-red-400',    32: 'text-green-400',
  33: 'text-yellow-400', 34: 'text-blue-400',   35: 'text-purple-400',
  36: 'text-cyan-400',   37: 'text-gray-200',
  90: 'text-gray-500',   91: 'text-danger',    92: 'text-success',
  93: 'text-yellow-300', 94: 'text-blue-300',   95: 'text-purple-300',
  96: 'text-accent', // ANSI bright cyan stays cyan (the identity accent; info is blue now)   97: 'text-gray-100',
};

function parseAnsiCodes(raw: string): string {
  const codes = raw.split(';').map(Number);
  const classes: string[] = [];
  for (const code of codes) {
    if (code === 0) return '';
    if (code === 1) classes.push('font-bold');
    const c = ANSI_COLOR_MAP[code];
    if (c) classes.push(c);
  }
  return classes.join(' ');
}

/**
 * Parse ANSI codes in a log line.
 * Handles both real ESC sequences (\x1b[32m) and bare bracket codes ([32m)
 * that appear when the ESC char is stripped during transport.
 *
 * For bare brackets, we only match patterns that look like ANSI codes:
 * [0m, [1m, [30-37m], [90-97m], [1;32m] etc.
 * This avoids false matches on text like [RFC 3986].
 */
export function parseAnsi(input: string): AnsiSegment[] {
  // Match: \x1b[ + params + m  OR  bare [ + only valid ANSI params (0-1, 30-37, 90-97) + m
  // Real ESC sequence: any params are fine
  // Bare bracket: only match known ANSI code patterns
  // eslint-disable-next-line no-control-regex -- intentional ANSI escape sequence matching
  const ANSI_RE = /\x1b\[([0-9;]*)m|\[((?:[019][0-7]?|[34][0-7]|[13];[0-9;]*))m/g;

  const segments: AnsiSegment[] = [];
  let currentClass = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = ANSI_RE.exec(input)) !== null) {
    if (match.index > lastIndex) {
      const text = input.slice(lastIndex, match.index);
      if (text) segments.push({ text, className: currentClass });
    }

    const codeStr = match[1] ?? match[2];
    currentClass = parseAnsiCodes(codeStr);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < input.length) {
    segments.push({ text: input.slice(lastIndex), className: currentClass });
  }

  if (segments.length === 0) {
    segments.push({ text: input, className: '' });
  }

  return segments;
}

export function hasAnsiCodes(input: string): boolean {
  // eslint-disable-next-line no-control-regex -- intentional ANSI escape sequence matching
  return /\x1b\[|(?:^|\s)\[[0-9;]*m/.test(input);
}
