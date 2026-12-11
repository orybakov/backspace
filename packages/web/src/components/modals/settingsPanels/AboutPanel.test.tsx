import type { InstanceInfoResponse } from '@backspace/shared';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useHomeInstanceInfo } from '../../../hooks/useHomeInstanceInfo';
import { setLanguage } from '../../../i18n';
import { AboutPanel } from './AboutPanel';

vi.mock('../../../hooks/useHomeInstanceInfo', () => ({ useHomeInstanceInfo: vi.fn() }));

const info: InstanceInfoResponse = {
  name: 'Shwift',
  version: '1.12.0',
  registrationOpen: true,
  federatedRegistrationOpen: false,
  instanceId: 'instance-1',
  sourceCodeUrl: 'https://git.example.org/shwift',
  commit: null,
  directoryConfigured: false,
  directoryAvailable: false,
  directoryEnabled: false,
  supportCardEnabled: false,
};

afterEach(async () => {
  cleanup();
  await setLanguage('en');
});

describe('AboutPanel', () => {
  it('shows the Shwift and core versions and keeps the source offer in English', () => {
    vi.mocked(useHomeInstanceInfo).mockReturnValue({ ...info, shwiftVersion: '0.2.0' });
    render(<AboutPanel />);

    expect(screen.getByText('Shwift 0.2.0 (Core 1.12.0)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Source code (AGPL)' })).toHaveAttribute('href', info.sourceCodeUrl);
  });

  it('localizes the version text in Russian', async () => {
    await setLanguage('ru');
    vi.mocked(useHomeInstanceInfo).mockReturnValue({ ...info, shwiftVersion: '0.2.0' });
    render(<AboutPanel />);

    expect(screen.getByText('Shwift 0.2.0 (ядро 1.12.0)')).toBeInTheDocument();
  });

  it.each([undefined, null])('shows only the core version when shwiftVersion is %s', (shwiftVersion) => {
    vi.mocked(useHomeInstanceInfo).mockReturnValue(shwiftVersion === undefined ? info : { ...info, shwiftVersion });
    render(<AboutPanel />);

    expect(screen.getByText('Shwift · Version 1.12.0')).toBeInTheDocument();
  });
});
