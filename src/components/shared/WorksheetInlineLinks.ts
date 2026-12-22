import { createElement, Fragment } from 'react';
import { splitWorksheetLinks } from '../../utils/worksheetLinks';

export function WorksheetInlineLinks({ text }: { text: string }) {
  return createElement(Fragment, null, ...splitWorksheetLinks(text).map((part, i) => part.kind === 'link'
    ? createElement('a', {
        key: i, href: part.href, target: '_blank', rel: 'noopener noreferrer',
        className: 'text-[var(--fc-study-primary)] underline underline-offset-2 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2',
      }, part.text, createElement('span', { className: 'sr-only' }, ' (mở trong tab mới)'))
    : createElement(Fragment, { key: i }, part.text)));
}
