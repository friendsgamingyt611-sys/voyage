export interface Chapter {
  t: number;
  stamp: string;
  label: string;
}

export interface ParsedDescription {
  tags: string[];
  chapters: Chapter[];
  body: string;
}

const CHAPTER_RE = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[-–]?\s*(.+)$/;
const TAG_LINE_RE = /^\s*(#[\p{L}\d_]+\s*)+$/u;
const TAG_RE = /(?:^|\s)#([\p{L}\d_]+)/gu;

export function parseDescription(raw = ''): ParsedDescription {
  const tags: string[] = [];
  const chapters: Chapter[] = [];
  const bodyLines: string[] = [];

  for (const line of raw.replace(/\r/g, '').split('\n')) {
    const ch = line.match(CHAPTER_RE);
    if (ch) {
      const t = (Number(ch[1]) || 0) * 3600 + Number(ch[2]) * 60 + Number(ch[3]);
      chapters.push({
        t,
        stamp: line.trim().split(/\s/)[0],
        label: ch[4].trim(),
      });
      continue;
    }

    for (const m of line.matchAll(TAG_RE)) {
      if (!tags.includes(m[1])) {
        tags.push(m[1]);
      }
    }

    if (TAG_LINE_RE.test(line) || /^\s*chapters:?\s*$/i.test(line)) {
      continue;
    }

    bodyLines.push(line);
  }

  const body = bodyLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { tags, chapters, body };
}
