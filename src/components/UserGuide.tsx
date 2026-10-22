import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { t, getLocale } from '../i18n';
import chinese from '../../docs/USER_GUIDE.zh-CN.md?raw';
import english from '../../docs/USER_GUIDE.md?raw';
import apiReview from '../../docs/FLIGHT_DATA_APIS.md?raw';
import { assetUrl } from '../lib/environment';
import license from '../../LICENSE?raw';

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      const local = link[2].includes('FLIGHT_DATA_APIS')
        ? 'apis'
        : link[2].includes('NOTICE')
          ? 'sources'
          : link[2].includes('LICENSE')
            ? 'license'
            : '';
      if (local)
        return (
          <a key={i} href={`#guide/${local}`}>
            {link[1]}
          </a>
        );
      if (/^https?:\/\//.test(link[2]))
        return (
          <a key={i} href={link[2]} target="_blank" rel="noreferrer">
            {link[1]}
          </a>
        );
      return <span key={i}>{link[1]}</span>;
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

// Render the repository's user manual directly, so web help and the shipped manual cannot drift.
// Only this small Markdown subset is interpreted; raw HTML is never injected.
function Markdown({ text }: { text: string }) {
  return (
    <>
      {text
        .trim()
        .split(/\n\s*\n/)
        .map((block, i) => {
          if (/^#{1,3} /.test(block)) return <h3 key={i}>{inline(block.replace(/^#+ /, ''))}</h3>;
          const lines = block.split('\n');
          if (block.startsWith('|')) {
            const rows = lines
              .filter((line) => !/^\|[\s:|-]+\|$/.test(line))
              .map((line) => line.split('|').slice(1, -1));
            return (
              <div className="table-scroll" key={i}>
                <table>
                  <thead>
                    <tr>
                      {rows[0].map((c, j) => (
                        <th key={j}>{inline(c.trim())}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(1).map((row, k) => (
                      <tr key={k}>
                        {row.map((c, j) => (
                          <td key={j}>{inline(c.trim())}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          if (/^(\d+\. |[-*] )/.test(block)) {
            const List = /^\d/.test(block) ? 'ol' : 'ul';
            return (
              <List key={i}>
                {lines.map((line, j) => (
                  <li key={j}>{inline(line.replace(/^(\d+\. |[-*] )/, ''))}</li>
                ))}
              </List>
            );
          }
          return <p key={i}>{inline(block)}</p>;
        })}
    </>
  );
}

export function GuideLink({
  chapter = 0,
  label = '查看相关说明',
}: {
  chapter?: number;
  label?: string;
}) {
  return (
    <a
      className="text-link guide-link"
      href={`#guide/chapter-${chapter}`}
      target="_blank"
      rel="noreferrer"
    >
      {t(label)} ↗
    </a>
  );
}

export function UserGuide({ section }: { section: string }) {
  const [notices, setNotices] = useState('');
  const [sourceError, setSourceError] = useState(false);
  useEffect(() => {
    if (section !== 'sources' || notices) return;
    const controller = new AbortController();
    fetch(assetUrl('geo/NOTICE.md'), { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error('Sources unavailable');
        setNotices(await r.text());
      })
      .catch((e) => {
        if (e.name !== 'AbortError') setSourceError(true);
      });
    return () => controller.abort();
  }, [section, notices]);
  const chapters = (getLocale() === 'en' ? english : chinese)
    .split(/^## /m)
    .slice(1)
    .map((part, i) => {
      const newline = part.indexOf('\n');
      return { id: `chapter-${i}`, title: part.slice(0, newline), text: part.slice(newline + 1) };
    });
  const documents = [
    ...chapters,
    { id: 'apis', title: t('开源与免费航班查询 API'), text: apiReview },
    {
      id: 'sources',
      title: t('地图资源声明'),
      text: notices || (sourceError ? t('地图基础数据加载失败') : t('加载中…')),
    },
    { id: 'license', title: t('软件许可'), text: license },
  ];
  const current = documents.find((c) => c.id === section) || chapters[0];
  return (
    <section className="guide-page">
      <h1>{t('使用指南')}</h1>
      <div className="guide-layout">
        <nav aria-label={t('指南章节')}>
          {documents.map((chapter) => (
            <a
              key={chapter.id}
              href={`#guide/${chapter.id}`}
              aria-current={current.id === chapter.id ? 'page' : undefined}
            >
              {chapter.title}
            </a>
          ))}
        </nav>
        <article className="guide-article" key={current.id}>
          <h2>{current.title}</h2>
          <Markdown text={current.text} />
        </article>
      </div>
    </section>
  );
}
