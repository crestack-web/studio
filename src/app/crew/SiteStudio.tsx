'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  Maximize2,
  Minimize2,
  Monitor,
  RotateCw,
  Smartphone,
  Tablet,
} from 'lucide-react';
import styles from './Crew.module.css';
import { fileBytes, highlightLines, splitSiteFiles } from '@/lib/crew/site-files';

type View = 'preview' | 'code';
type Device = 'desktop' | 'tablet' | 'phone';

const DEVICES: Array<{ id: Device; label: string; width: number | null; Icon: typeof Monitor }> = [
  { id: 'desktop', label: 'Desktop', width: null, Icon: Monitor },
  { id: 'tablet', label: 'Tablet', width: 768, Icon: Tablet },
  { id: 'phone', label: 'Phone', width: 390, Icon: Smartphone },
];

const LANG_DOT: Record<string, string> = { html: '#e34c26', css: '#2965f1', js: '#f1e05a' };

/** Code + live preview for apps and sites your crew builds (like a pro code tool). */
export default function SiteStudio({
  html,
  title,
  version,
  link,
  slug,
  building,
}: {
  html: string;
  title: string;
  version: number;
  link?: string;
  slug?: string | null;
  building?: boolean;
}) {
  const [view, setView] = useState<View>('preview');
  const [device, setDevice] = useState<Device>('desktop');
  const [fileIdx, setFileIdx] = useState(0);
  const [copied, setCopied] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [full, setFull] = useState(false);

  const files = useMemo(() => splitSiteFiles(html), [html]);
  const file = files[Math.min(fileIdx, files.length - 1)];
  const lines = useMemo(() => highlightLines(file.code, file.lang), [file]);
  const width = DEVICES.find((d) => d.id === device)?.width ?? null;

  useEffect(() => {
    setReloadKey((k) => k + 1);
  }, [html]);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full]);

  function copy(text: string, what: string) {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1400);
    });
  }

  function download(text: string, name: string, type: string) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  const baseName = (slug || title || 'app').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'app';
  const address = link ? link.replace(/^https?:\/\//, '') : `Draft preview · v${version}`;

  return (
    <div className={`${styles.studio} ${full ? styles.studioFull : ''}`}>
      <div className={styles.studioBar}>
        <div className={styles.studioSeg} role="tablist" aria-label="View">
          <button type="button" role="tab" aria-selected={view === 'preview'} className={view === 'preview' ? styles.studioSegOn : ''} onClick={() => setView('preview')}>
            <Eye size={14} aria-hidden /> Preview
          </button>
          <button type="button" role="tab" aria-selected={view === 'code'} className={view === 'code' ? styles.studioSegOn : ''} onClick={() => setView('code')}>
            <Code2 size={14} aria-hidden /> Code
          </button>
        </div>

        {view === 'preview' ? (
          <>
            <div className={styles.studioUrl} title={address}>
              <span className={styles.studioDot} data-live={link ? 'yes' : 'no'} aria-hidden />
              <span>{address}</span>
            </div>
            <div className={styles.studioIcons}>
              {DEVICES.map(({ id, label, Icon }) => (
                <button key={id} type="button" className={device === id ? styles.studioIconOn : ''} onClick={() => setDevice(id)} aria-label={label} title={label}>
                  <Icon size={15} aria-hidden />
                </button>
              ))}
              <span className={styles.studioSep} aria-hidden />
              <button type="button" onClick={() => setReloadKey((k) => k + 1)} aria-label="Reload preview" title="Reload">
                <RotateCw size={15} aria-hidden />
              </button>
              {link && (
                <a href={link} target="_blank" rel="noopener noreferrer" aria-label="Open live site" title="Open live site">
                  <ExternalLink size={15} aria-hidden />
                </a>
              )}
            </div>
          </>
        ) : (
          <>
            <div className={styles.studioUrl}>
              <FileCode2 size={14} aria-hidden />
              <span>{file.name}</span>
              <span className={styles.studioMuted}>
                {lines.length} lines · {fileBytes(file.code)}
              </span>
            </div>
            <div className={styles.studioIcons}>
              <button type="button" onClick={() => copy(file.code, file.name)} aria-label={`Copy ${file.name}`} title="Copy file">
                {copied === file.name ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
              </button>
              <button
                type="button"
                onClick={() => download(file.code, file.name, file.lang === 'css' ? 'text/css' : file.lang === 'js' ? 'text/javascript' : 'text/html')}
                aria-label={`Download ${file.name}`}
                title="Download file"
              >
                <Download size={15} aria-hidden />
              </button>
            </div>
          </>
        )}

        <div className={styles.studioIcons}>
          <button type="button" onClick={() => download(html, `${baseName}.html`, 'text/html')} aria-label="Download the whole app as one file" title="Download app (one file)">
            <Download size={15} aria-hidden />
            <span className={styles.studioBtnText}>App</span>
          </button>
          <button type="button" onClick={() => setFull(!full)} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen (Esc)' : 'Full screen'}>
            {full ? <Minimize2 size={15} aria-hidden /> : <Maximize2 size={15} aria-hidden />}
          </button>
        </div>
      </div>

      <div className={styles.studioBody}>
        {view === 'preview' ? (
          <div className={styles.studioStage}>
            <div
              className={`${styles.studioDevice} ${device === 'phone' ? styles.studioPhone : ''}`}
              style={width ? { width, maxWidth: '100%' } : { width: '100%' }}
            >
              <iframe key={`${version}-${html.length}-${reloadKey}`} title={title} srcDoc={html} sandbox="allow-scripts allow-forms allow-modals" />
            </div>
          </div>
        ) : (
          <div className={styles.studioCode}>
            <nav className={styles.studioFiles} aria-label="Files">
              <div className={styles.studioFilesHead}>Files</div>
              {files.map((f, i) => (
                <button key={f.name} type="button" className={i === fileIdx ? styles.studioFileOn : ''} onClick={() => setFileIdx(i)}>
                  <span className={styles.studioLang} style={{ background: LANG_DOT[f.lang] }} aria-hidden />
                  {f.name}
                </button>
              ))}
            </nav>
            <pre className={styles.studioPre} aria-label={`${file.name} source`}>
              <code>
                {lines.map((line, i) => (
                  <div key={i} className={styles.studioLine}>
                    <span className={styles.studioLn} aria-hidden>
                      {i + 1}
                    </span>
                    <span>
                      {line.length ? line.map((tok, j) => (tok.t === 'txt' ? tok.v : <span key={j} className={styles[`hl_${tok.t}`]}>{tok.v}</span>)) : '\u200b'}
                    </span>
                  </div>
                ))}
              </code>
            </pre>
          </div>
        )}

        {building && (
          <div className={styles.studioBuilding} role="status">
            <span className={styles.thinkOrb} aria-hidden />
            <span className={`${styles.thinkText} ${styles.thinkShimmer}`}>Writing the code…</span>
          </div>
        )}
      </div>
    </div>
  );
}
