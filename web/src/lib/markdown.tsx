import type { ReactNode } from 'react';
import styles from './markdown.module.scss';

function escapeText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function youtubeId(raw: string): string | null {
  const value = raw.trim();
  const fromUrl = value.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/))([A-Za-z0-9_-]{11})/,
  );
  if (fromUrl?.[1]) return fromUrl[1];
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
  return null;
}

function splitRow(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}

function inlineHtml(text: string): string {
  return escapeText(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

function Inline({ text }: { text: string }) {
  return <span dangerouslySetInnerHTML={{ __html: inlineHtml(text) }} />;
}

export function renderMarkdown(markdown: string): ReactNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let index = 0;
  let listItems: ReactNode[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let key = 0;
  const nextKey = () => `md-${key++}`;

  const flushList = () => {
    if (!listType) return;
    const Tag = listType;
    out.push(<Tag key={nextKey()}>{listItems}</Tag>);
    listItems = [];
    listType = null;
  };

  const pushListItem = (type: 'ul' | 'ol', text: string) => {
    if (listType !== type) {
      flushList();
      listType = type;
    }
    listItems.push(
      <li key={nextKey()}>
        <Inline text={text} />
      </li>,
    );
  };

  while (index < lines.length) {
    const line = lines[index] ?? '';

    const video = line.match(/^@video\s+(\S+)(?:\s+(.*))?$/);
    if (video) {
      const id = youtubeId(video[1] ?? '');
      if (id) {
        flushList();
        const title = (video[2] ?? '').trim();
        out.push(
          <figure className={styles.video} key={nextKey()}>
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${id}`}
              title={title || 'Video'}
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
            />
            {title ? <figcaption>{title}</figcaption> : null}
          </figure>,
        );
        index += 1;
        continue;
      }
    }

    if (line.trimStart().startsWith('```')) {
      flushList();
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index]?.trimStart().startsWith('```')) {
        code.push(lines[index] ?? '');
        index += 1;
      }
      index += 1;
      out.push(
        <pre key={nextKey()}>
          <code>{code.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    if (/^\s*\|/.test(line) && /^\s*\|?[\s:-]+\|/.test(lines[index + 1] ?? '')) {
      flushList();
      const header = splitRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && /^\s*\|/.test(lines[index] ?? '')) {
        rows.push(splitRow(lines[index] ?? ''));
        index += 1;
      }
      out.push(
        <table key={nextKey()}>
          <thead>
            <tr>
              {header.map((cell, i) => (
                <th key={i}>
                  <Inline text={cell} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td key={ci}>
                    <Inline text={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flushList();
      const level = heading[1]?.length ?? 1;
      const Tag = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      out.push(
        <Tag key={nextKey()}>
          <Inline text={heading[2] ?? ''} />
        </Tag>,
      );
      index += 1;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      pushListItem('ul', line.replace(/^\s*[-*]\s+/, ''));
      index += 1;
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      pushListItem('ol', line.replace(/^\s*\d+\.\s+/, ''));
      index += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      flushList();
      out.push(
        <blockquote key={nextKey()}>
          <Inline text={line.replace(/^\s*>\s?/, '')} />
        </blockquote>,
      );
      index += 1;
      continue;
    }

    if (/^\s*(---|___|\*\*\*)\s*$/.test(line)) {
      flushList();
      out.push(<hr key={nextKey()} />);
      index += 1;
      continue;
    }

    if (!line.trim()) {
      flushList();
      index += 1;
      continue;
    }

    flushList();
    const paragraph = [line];
    index += 1;
    while (
      index < lines.length
      && (lines[index] ?? '').trim()
      && !/^(\s*[-*]\s|\s*\d+\.\s|#{1,6}\s|\s*```|\s*\||\s*>)/.test(lines[index] ?? '')
    ) {
      paragraph.push(lines[index] ?? '');
      index += 1;
    }
    out.push(
      <p key={nextKey()}>
        <Inline text={paragraph.join(' ')} />
      </p>,
    );
  }
  flushList();
  return out;
}
