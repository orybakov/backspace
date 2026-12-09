import { useTranslation } from 'react-i18next';
import { readSpaceTag, type SpaceTagBadge } from '@backspace/shared';
import './SpaceTagChip.css';

const paths: Record<SpaceTagBadge, string> = {
  leaf: 'M3 13C2 5 9 3 14 2c0 8-3 13-10 12m0 0 7-8',
  flame: 'M8 1c2 4-1 5 2 7l2-3c6 8-1 11-4 10C1 15 1 9 5 6c0 3 2 3 3-5Z',
  star: 'm8 1 2 5 5 .5-4 3 1 5L8 12l-4 2.5 1-5-4-3L6 6Z',
  moon: 'M12 2A7 7 0 1 0 14 12 6 6 0 0 1 12 2Z',
  heart: 'M8 14 2 8C-2 3 5 0 8 5c3-5 10-2 6 3Z',
  bolt: 'm9 1-7 8h5l-1 6 8-9H9Z',
  crown: 'm1 4 4 4 3-6 3 6 4-4-2 10H3Z',
  skull: 'M5 14v-3C-2 8 3 1 8 1s10 7 3 10v3Zm0-7h1m4 0h1M8 12v2',
  snowflake: 'M8 1v14M2 4l12 8M2 12 14 4M6 2l2 2 2-2M6 14l2-2 2 2',
  gem: 'M4 2h8l3 5-7 8L1 7Zm0 0 4 13 4-13M1 7h14',
  sword: 'm13 1 2 2-8 8-2-2ZM3 7l6 6M5 11l-3 3',
  paw: 'M3 12c0-2 3-5 5-5s5 3 5 5-3 3-5 1c-2 2-5 1-5-1ZM2 5v1m4-4v2m4-2v2m4 1v1',
};

export function SpaceTagChip({ tag }: { tag: unknown }) {
  const { t } = useTranslation('common');
  const value = readSpaceTag(tag);
  if (!value) return null;
  return <span className="space-tag-chip" data-tag-color={value.color} aria-label={t('spaceTag.label', { text: value.text })} title={t('spaceTag.label', { text: value.text })}>
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d={paths[value.badge]} /></svg>
    {value.text}
  </span>;
}
