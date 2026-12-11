import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import type { FoundersBetaSummary } from '@backspace/shared';
import userEvent from '@testing-library/user-event';
import { TelemetryPanel } from './TelemetryPanel';
import { useSettingsStore } from '../../../stores/settingsStore';
import { api } from '../../../api/client';

const off = { enabled: false, id: null, lastDay: null, lastError: null, askDue: false };
const on = { enabled: true, id: '3f6c9e2a-1b2c-4d5e-8f90-1234567890ab', lastDay: '2026-09-06', lastError: null, askDue: false };
const never = { enabled: null, id: null, lastDay: null, lastError: null, askDue: true };

/** The mood the scene stands in, which is this panel's state as a picture. */
function moodOf(container: HTMLElement): string | null {
  return container.querySelector('svg[data-mood]')?.getAttribute('data-mood') ?? null;
}

const foundersSummary: FoundersBetaSummary = {
  generatedAt: Date.UTC(2026, 11, 11),
  today: '2026-12-11',
  founders: { limit: 100, claimed: 42, remaining: 58 },
  funnel: { signedUp: 42, inviteRedeemed: 35, joinedSpace: 30, sentMessage: 25, joinedVoice: 20, claimedCosmetic: 15, activated24h: 10 },
  engagement: { dauMeaningful: 12, wauMeaningful: 18, activeSpaces7d: 3 },
  retention: { d1Eligible: 8, d1Retained: 6, d1Rate: 0.75, d7Eligible: 0, d7Retained: 0, d7Rate: null },
};

beforeEach(() => {
  useSettingsStore.setState({ telemetry: null, telemetryPreview: null });
  vi.spyOn(api.admin, 'foundersAnalytics').mockResolvedValue(foundersSummary);
  vi.spyOn(api.admin.telemetry, 'preview').mockResolvedValue({ schema: 1, instance: 'preview' } as never);
});

describe('TelemetryPanel', () => {
  it('shows the state, the masked id and the last day when on', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue(on);
    render(<TelemetryPanel />);
    expect(await screen.findByText('On')).toBeInTheDocument();
    expect(screen.getByText(/3f6c9e2a/)).toBeInTheDocument();
    expect(screen.queryByText(/1234567890ab/)).not.toBeInTheDocument();
    expect(screen.getByText(/Last hello sent on/)).toBeInTheDocument();
  });

  it('hides the id while off even though the server keeps it', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue({ ...off, id: on.id });
    render(<TelemetryPanel />);
    expect(await screen.findByText('Off')).toBeInTheDocument();
    expect(screen.queryByText(/3f6c9e2a/)).not.toBeInTheDocument();
    expect(await screen.findByText(/"instance": "preview"/)).toBeInTheDocument();
  });

  it('toggles through the API', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue(off);
    const set = vi.spyOn(api.admin.telemetry, 'set').mockResolvedValue(on);
    render(<TelemetryPanel />);
    await screen.findByText('Off');
    // While off, the invitation stands in for the switch.
    await userEvent.click(screen.getByRole('button', { name: 'Hiii 👋' }));
    expect(set).toHaveBeenCalledWith(true);
    await waitFor(() => expect(screen.getByText('On')).toBeInTheDocument());
    // Once on, the switch is what turns it back off.
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  });

  it('shows the last error', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue({ ...on, lastError: { day: '2026-09-07', status: 503 } });
    render(<TelemetryPanel />);
    expect(await screen.findByText(/status 503/)).toBeInTheDocument();
  });

  it('renders the preview JSON', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue(off);
    render(<TelemetryPanel />);
    expect(await screen.findByText(/"instance": "preview"/)).toBeInTheDocument();
  });

  it('says nothing was asked yet before an answer', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue({ enabled: null, id: null, lastDay: null, lastError: null, askDue: true });
    render(<TelemetryPanel />);
    expect(await screen.findByText('Never asked')).toBeInTheDocument();
    // No switch sitting in its off position: an unanswered instance is invited.
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hiii 👋' })).toBeInTheDocument();
  });

  it('keeps the toggle on the server state when saving fails', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue(off);
    vi.spyOn(api.admin.telemetry, 'set').mockRejectedValue(new Error('Nope'));
    const { container } = render(<TelemetryPanel />);
    await screen.findByText('Off');
    await userEvent.click(screen.getByRole('button', { name: 'Hiii 👋' }));
    await waitFor(() => expect(screen.queryByRole('switch')).not.toBeInTheDocument());
    expect(screen.getByText('Off')).toBeInTheDocument();
    expect(moodOf(container), 'the scene lit up for a save the server refused').toBe('farewell');
  });

  it('refetches the preview on demand', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue(off);
    const preview = vi.mocked(api.admin.telemetry.preview);
    render(<TelemetryPanel />);
    await screen.findByText('Off');
    await waitFor(() => expect(preview.mock.calls.length).toBeGreaterThan(0));
    const onMount = preview.mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(preview.mock.calls.length).toBe(onMount + 1));
  });

  it('shows local Founders 100 stats and refreshes them independently of the preview', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue(off);
    const analytics = vi.mocked(api.admin.foundersAnalytics);
    render(<TelemetryPanel />);
    const section = within(await screen.findByRole('region', { name: 'Founders Beta' }));
    expect(await section.findByText('42 / 100')).toBeInTheDocument();
    expect(section.getByText('58 remaining')).toBeInTheDocument();
    expect(section.getByRole('progressbar', { name: 'Founders 100' })).toHaveAttribute('aria-valuenow', '42');
    expect(section.getByText(/stored only in this instance's database and are never sent outside/)).toBeInTheDocument();
    expect(section.getByRole('heading', { name: 'Activation funnel' })).toBeInTheDocument();
    for (const [label, value] of [
      ['Meaningful DAU', '12'], ['Meaningful WAU', '18'], ['Active spaces (7 days)', '3'],
      ['D1 retention', '75% (6/8)'], ['D7 retention', '—'],
      ['Signed up', '42'], ['Redeemed invite', '35'], ['Joined space', '30'],
      ['Sent message', '25'], ['Joined voice', '20'], ['Claimed cosmetic', '15'], ['Activated within 24h', '10'],
    ]) {
      expect(section.getByText(label).nextElementSibling).toHaveTextContent(value);
    }
    const onMount = analytics.mock.calls.length;
    expect(onMount).toBeGreaterThan(0);
    const previewCalls = vi.mocked(api.admin.telemetry.preview).mock.calls.length;
    analytics.mockResolvedValueOnce({ ...foundersSummary, founders: { limit: 100, claimed: 43, remaining: 57 }, retention: { ...foundersSummary.retention, d1Rate: null, d7Rate: 0, d7Eligible: 5 } });
    await userEvent.click(section.getByRole('button', { name: 'Refresh stats' }));
    expect(await section.findByText('43 / 100')).toBeInTheDocument();
    expect(section.getByText('D1 retention').nextElementSibling).toHaveTextContent('—');
    expect(section.getByText('D7 retention').nextElementSibling).toHaveTextContent('0% (0/5)');
    expect(analytics).toHaveBeenCalledTimes(onMount + 1);
    expect(api.admin.telemetry.preview).toHaveBeenCalledTimes(previewCalls);
  });

  it('keeps telemetry usable when Founders Beta analytics fails', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue(on);
    vi.mocked(api.admin.foundersAnalytics).mockRejectedValueOnce(new Error('Unavailable'));
    render(<TelemetryPanel />);
    const section = within(await screen.findByRole('region', { name: 'Founders Beta' }));
    expect(await section.findByRole('alert')).toHaveTextContent('Could not load Founders Beta stats');
    expect(screen.getByText('On')).toBeInTheDocument();
    expect(screen.getByRole('switch')).toBeEnabled();
    expect(await screen.findByText(/"instance": "preview"/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    await userEvent.click(section.getByRole('button', { name: 'Refresh stats' }));
    expect(await section.findByText('42 / 100')).toBeInTheDocument();
    expect(section.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says the state twice, once in words and once in the scene', async () => {
    const get = vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue(on);

    const lit = render(<TelemetryPanel />);
    await screen.findByText('On');
    expect(moodOf(lit.container)).toBe('happy');
    lit.unmount();

    useSettingsStore.setState({ telemetry: null, telemetryPreview: null });
    get.mockResolvedValue(off);
    const dark = render(<TelemetryPanel />);
    await screen.findByText('Off');
    expect(moodOf(dark.container)).toBe('farewell');
    dark.unmount();

    useSettingsStore.setState({ telemetry: null, telemetryPreview: null });
    get.mockResolvedValue(never);
    const waiting = render(<TelemetryPanel />);
    await screen.findByText('Never asked');
    expect(moodOf(waiting.container)).toBe('idle');
  });

  it('lights the beam when the answer goes on', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue(off);
    vi.spyOn(api.admin.telemetry, 'set').mockResolvedValue(on);
    const { container } = render(<TelemetryPanel />);
    await screen.findByText('Off');
    expect(moodOf(container)).toBe('farewell');

    await userEvent.click(screen.getByRole('button', { name: 'Hiii 👋' }));

    await waitFor(() => expect(screen.getByText('On')).toBeInTheDocument());
    expect(moodOf(container)).toBe('happy');
  });

  it('links to the document that says what is sent', async () => {
    vi.spyOn(api.admin.telemetry, 'get').mockResolvedValue(off);
    render(<TelemetryPanel />);
    const link = await screen.findByRole('link', { name: 'What is sent and why' });
    expect(link).toHaveAttribute('href', 'https://github.com/TheZwiss/backspace/blob/main/docs/systems/telemetry.md');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });
});
