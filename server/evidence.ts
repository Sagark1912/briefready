import type { Evidence, Input, SourceRange } from '../shared/contracts';

export function sources(input: Input) {
  return [input.request, ...input.clarifications.map(item => item.answer)];
}

function normalize(source: string) {
  const starts: number[] = [];
  const ends: number[] = [];
  let text = '';
  for (const match of source.matchAll(/\s+|[^\s]/g)) {
    starts.push(match.index);
    ends.push(match.index + match[0].length);
    text += /^\s/.test(match[0]) ? ' ' : match[0];
  }
  return { text, starts, ends };
}

export function verifyQuote(quote: string, input: Input, range?: SourceRange): Evidence | null {
  if (!quote.trim()) return null;
  const matches: Evidence['matches'] = [];
  let normalized = false;
  sources(input).forEach((source, index) => {
    if (range && range.source !== index) return;
    const base = range?.start ?? 0;
    const view = normalize(range ? source.slice(base,range.end) : source);
    const needle = quote.trim().replace(/\s+/g, ' ');
    let position = view.text.indexOf(needle);
    while (position !== -1) {
      const start = base + view.starts[position];
      const end = base + view.ends[position + needle.length - 1];
      matches.push({ source: index, start, end });
      normalized ||= source.slice(start, end) !== quote;
      position = view.text.indexOf(needle, position + 1);
    }
  });
  if (!matches.length) return null;
  const first = matches[0];
  return { quote: sources(input)[first.source].slice(first.start, first.end), matches, normalized };
}

