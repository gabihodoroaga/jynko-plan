import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'markdown',
  standalone: true,
})
export class MarkdownPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    if (!value) return '';

    const escaped = value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    const lines = escaped.split('\n');
    const out: string[] = [];
    let inCode = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim().startsWith('```')) {
        if (!inCode) {
          inCode = true;
          out.push(
            '<pre class="my-2 p-3 rounded-md bg-slate-100 border border-slate-200 font-mono text-xs text-slate-800 overflow-x-auto"><code>'
          );
        } else {
          inCode = false;
          out.push('</code></pre>');
        }
        continue;
      }

      if (inCode) {
        out.push(line + '\n');
        continue;
      }

      // GFM table: header row followed by a delimiter row (| --- | :---: |)
      // The delimiter row must contain a pipe, so `| foo` followed by `---` stays a paragraph + <hr>.
      if (
        i + 1 < lines.length &&
        line.includes('|') &&
        lines[i + 1].includes('|') &&
        MarkdownPipe.TABLE_DELIMITER.test(lines[i + 1])
      ) {
        const header = this.splitTableRow(line);
        const aligns = this.splitTableRow(lines[i + 1]).map((c) => this.cellAlign(c));
        if (header.length === aligns.length) {
          const rows: string[][] = [];
          let j = i + 2;
          while (j < lines.length && this.isTableBodyRow(lines[j])) {
            rows.push(this.splitTableRow(lines[j]));
            j++;
          }
          out.push(this.renderTable(header, aligns, rows));
          i = j - 1;
          continue;
        }
      }

      if (line.startsWith('### ')) {
        out.push(
          `<h3 class="text-sm font-semibold text-slate-900 mt-4 mb-1">${this.inlineFormat(line.slice(4))}</h3>`
        );
      } else if (line.startsWith('## ')) {
        out.push(
          `<h2 class="text-base font-semibold text-slate-900 mt-5 mb-1.5 pb-1 border-b border-slate-200">${this.inlineFormat(line.slice(3))}</h2>`
        );
      } else if (line.startsWith('# ')) {
        out.push(
          `<h1 class="text-lg font-bold text-slate-900 mt-2 mb-2">${this.inlineFormat(line.slice(2))}</h1>`
        );
      } else if (line.startsWith('- [x] ') || line.startsWith('- [X] ')) {
        out.push(
          `<div class="flex items-center gap-2 my-1 text-xs text-slate-500 line-through"><span class="inline-flex items-center justify-center w-3.5 h-3.5 rounded bg-emerald-100 text-emerald-700 border border-emerald-300 text-[10px]">✓</span><span>${this.inlineFormat(line.slice(6))}</span></div>`
        );
      } else if (line.startsWith('- [ ] ')) {
        out.push(
          `<div class="flex items-center gap-2 my-1 text-xs text-slate-700"><span class="inline-block w-3.5 h-3.5 rounded border border-slate-300 bg-white"></span><span>${this.inlineFormat(line.slice(6))}</span></div>`
        );
      } else if (line.startsWith('- ')) {
        out.push(
          `<div class="flex items-start gap-2 my-1 text-xs text-slate-700"><span class="text-slate-400 mt-0.5">•</span><span>${this.inlineFormat(line.slice(2))}</span></div>`
        );
      } else if (/^\d+\.\s+/.test(line)) {
        const m = line.match(/^(\d+)\.\s+(.*)$/)!;
        out.push(
          `<div class="flex items-start gap-2 my-1 text-xs text-slate-700"><span class="font-mono text-slate-500 shrink-0">${m[1]}.</span><span>${this.inlineFormat(m[2])}</span></div>`
        );
      } else if (line.startsWith('&gt; ')) {
        out.push(
          `<blockquote class="my-2 pl-3 border-l-2 border-sky-600 text-xs italic text-slate-600 bg-slate-50 py-1 pr-2 rounded-r">${this.inlineFormat(line.slice(5))}</blockquote>`
        );
      } else if (line.trim() === '---') {
        out.push('<hr class="my-3 border-slate-200" />');
      } else if (line.trim() === '') {
        out.push('<div class="h-2"></div>');
      } else {
        out.push(
          `<p class="text-xs leading-relaxed text-slate-700 my-1">${this.inlineFormat(line)}</p>`
        );
      }
    }

    if (inCode) {
      out.push('</code></pre>');
    }

    return out.join('');
  }

  private static readonly TABLE_DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

  /** Block-level constructs (headings, quotes, lists, rules, fences) end a table even if they contain `|`. */
  private static readonly BLOCK_START = /^\s*(#{1,6}\s|&gt;\s|```|[-*+]\s|\d+\.\s|(?:-{3,}|\*{3,}|_{3,})\s*$)/;

  private isTableBodyRow(line: string): boolean {
    return line.trim() !== '' && line.includes('|') && !MarkdownPipe.BLOCK_START.test(line);
  }

  /** Splits a table row into trimmed cells, honouring `\|` escapes and pipes inside inline code. */
  private splitTableRow(row: string): string[] {
    let text = row.trim();
    if (text.startsWith('|')) text = text.slice(1);
    if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1);

    const cells: string[] = [];
    let current = '';
    let inCode = false;
    for (let k = 0; k < text.length; k++) {
      const ch = text[k];
      if (ch === '\\' && text[k + 1] === '|') {
        current += '|';
        k++;
      } else if (ch === '`') {
        inCode = !inCode;
        current += ch;
      } else if (ch === '|' && !inCode) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  }

  private cellAlign(delimiterCell: string): '' | 'left' | 'center' | 'right' {
    const left = delimiterCell.startsWith(':');
    const right = delimiterCell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    if (left) return 'left';
    return '';
  }

  private renderTable(header: string[], aligns: string[], rows: string[][]): string {
    const alignClass = (a: string) =>
      a === 'center' ? ' text-center' : a === 'right' ? ' text-right' : ' text-left';
    const th = header
      .map(
        (cell, c) =>
          `<th class="px-2.5 py-1.5 font-semibold text-slate-900 border-b border-slate-200${alignClass(aligns[c])}">${this.inlineFormat(cell)}</th>`
      )
      .join('');
    const body = rows
      .map((row) => {
        const tds = header
          .map(
            (_h, c) =>
              `<td class="px-2.5 py-1.5 text-slate-700 border-t border-slate-200 align-top${alignClass(aligns[c])}">${this.inlineFormat(row[c] ?? '')}</td>`
          )
          .join('');
        return `<tr class="even:bg-slate-50/60">${tds}</tr>`;
      })
      .join('');
    return (
      '<div class="my-2 overflow-x-auto rounded-md border border-slate-200">' +
      '<table class="min-w-full border-collapse text-xs">' +
      `<thead class="bg-slate-50"><tr>${th}</tr></thead>` +
      (body ? `<tbody>${body}</tbody>` : '') +
      '</table></div>'
    );
  }

  private inlineFormat(text: string): string {
    const codeTokens: string[] = [];
    const withCodePlaceholders = text.replace(/`([^`]+)`/g, (_match, code) => {
      const idx = codeTokens.push(
        `<code class="px-1 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-800">${code}</code>`
      );
      return `\u0000CODE${idx - 1}\u0000`;
    });

    const formatted = withCodePlaceholders
      // Images: ![alt](url) where url is http(s):// or single-slash relative /path (rejects //evil.com)
      .replace(
        /!\[([^\]]*)\]\((https?:\/\/(?:(?!&quot;|&#39;)[^\s)])+|\/(?!\/)(?:(?!&quot;|&#39;)[^\s)])+)\)/g,
        '<img src="$2" alt="$1" class="max-w-full max-h-96 rounded-lg border border-slate-200 shadow-sm my-2 object-contain bg-white cursor-pointer hover:border-sky-300 transition-colors" loading="lazy" />'
      )
      // Links: [text](url) where url is http(s):// or single-slash relative /path (rejects //evil.com)
      .replace(
        /\[([^\]]+)\]\((https?:\/\/(?:(?!&quot;|&#39;)[^\s)])+|\/(?!\/)(?:(?!&quot;|&#39;)[^\s)])+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-sky-600 hover:text-sky-700 underline font-medium inline-flex items-center gap-1"><span>$1</span><svg class="w-3 h-3 inline-block shrink-0 opacity-70" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M4.25 5.5a.75.75 0 00-.75.75v8.5c0 .414.336.75.75.75h8.5a.75.75 0 00.75-.75v-4a.75.75 0 011.5 0v4A2.25 2.25 0 0112.75 17h-8.5A2.25 2.25 0 012 14.75v-8.5A2.25 2.25 0 014.25 4h4a.75.75 0 010 1.5h-4z" clip-rule="evenodd" /><path fill-rule="evenodd" d="M6.194 12.753a.75.75 0 001.06 1.06l7.22-7.22v2.657a.75.75 0 001.5 0v-4.5a.75.75 0 00-.75-.75h-4.5a.75.75 0 000 1.5h2.657l-7.187 7.253z" clip-rule="evenodd" /></svg></a>'
      )
      .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-slate-900">$1</strong>')
      .replace(/~~([^~]+)~~/g, '<del class="line-through text-slate-500">$1</del>')
      .replace(/__([^_]+)__/g, '<u class="underline decoration-slate-400">$1</u>')
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em class="italic">$2</em>');

    return formatted.replace(/\u0000CODE(\d+)\u0000/g, (_m, i) => codeTokens[Number(i)] ?? '');
  }
}
