import { fireEvent, render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Twemoji } from './Twemoji';

it('retries a ZWJ sequence without variation selectors, then falls back to text', () => {
  const { container } = render(<Twemoji emoji={'👁️‍🗨️'} />);
  const img = () => container.querySelector('img');
  expect(img()?.getAttribute('src')).toBe('/twemoji/1f441-fe0f-200d-1f5e8-fe0f.webp');
  fireEvent.error(img()!);
  expect(img()?.getAttribute('src')).toBe('/twemoji/1f441-200d-1f5e8.webp');
  fireEvent.error(img()!);
  expect(img()).toBeNull();
  expect(container.textContent).toBe('👁️‍🗨️');
});

it('does not retry the same URL when the stripped name is identical', () => {
  const { container } = render(<Twemoji emoji={'❤️'} />);
  fireEvent.error(container.querySelector('img')!);
  expect(container.querySelector('img')).toBeNull();
  expect(container.textContent).toBe('❤️');
});
