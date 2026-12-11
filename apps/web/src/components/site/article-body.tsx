'use client';

import { type MouseEvent, useCallback, useRef, useState } from 'react';

/**
 * Renders article HTML produced and sanitized on the server by @skytech/content-render
 * (allow-list sanitizer, ADR 0002). This component never receives user-supplied HTML.
 * Its only client behaviour is the "copy code" button (event delegation, no extra listeners).
 */
export function ArticleBody({ html }: { html: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);
  const onClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const image = target.closest('img') ?? target.closest('a')?.querySelector('img');
    if (image) {
      event.preventDefault();
      setZoom({ src: image.currentSrc || image.src, alt: image.alt });
      dialog.current?.showModal();
      return;
    }
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-copy-code]');
    if (!button) return;
    const code = button.closest('.code-block')?.querySelector('pre code')?.textContent ?? '';
    void navigator.clipboard.writeText(code).then(() => {
      button.dataset.copied = 'true';
      button.textContent = 'Скопировано';
      window.setTimeout(() => {
        button.dataset.copied = 'false';
        button.textContent = 'Копировать';
      }, 1800);
    });
  }, []);

  return (
    // Delegated click handling for the real <button>s inside the rendered HTML.
    <>
      <div
        className="article-body"
        onClick={onClick}
        // Server-rendered and sanitized by @skytech/content-render.
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <dialog ref={dialog} className="image-viewer" aria-label="Просмотр изображения">
        <button
          onClick={() => {
            dialog.current?.close();
          }}
        >
          Закрыть
        </button>
        {zoom && (
          // eslint-disable-next-line @next/next/no-img-element -- same-origin authorized image
          <img src={zoom.src} alt={zoom.alt} />
        )}
      </dialog>
    </>
  );
}
