// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Level-1 guard: warn (never block) when a backend row is https and
 * insecureSkipVerify is off. Rendered inside the creation wizard step, where the
 * user picks both the scheme and the flag.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import StepServiceInfo from './serviceWizard/StepServiceInfo';
import UnverifiedHttpsWarning from './UnverifiedHttpsWarning';
import { defaultValues, hasUnverifiedHttpsBackend } from '../lib/serviceFormModel';
import type { ServiceValues } from '../lib/serviceFormModel';
import { validateGroups } from '../lib/serviceFormSchema';

vi.mock('../services/api', () => ({ backendApi: { list: async () => ({ data: [] }), get: async () => ({ data: null }) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }) }));

const WARNING = 'services:general.unverifiedHttpsWarning';
const httpsRow = { backendId: null, host: '10.0.0.50', port: 8006, protocol: 'https', weight: 1, ephemeral: true };
const httpRow = { backendId: null, host: '10.0.0.90', port: 8080, protocol: 'http', weight: 1, ephemeral: true };

function Harness({ initial }: { initial: ServiceValues }) {
  const [service, setService] = useState(initial);
  return <StepServiceInfo service={service} setService={patch => setService(s => ({ ...s, ...patch }))} />;
}
function renderStep(initial: Partial<ServiceValues>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}><MemoryRouter>
      <Harness initial={{ ...defaultValues().service, ...initial }} />
    </MemoryRouter></QueryClientProvider>
  );
}

describe('UnverifiedHttpsWarning', () => {
  it('shows the warning for an https row without skip-verify, and hides it once the box is ticked', async () => {
    renderStep({ backends: [httpsRow], insecureSkipVerify: false });
    expect(screen.getByRole('alert')).toHaveTextContent(WARNING);

    await userEvent.click(screen.getByLabelText(/services:general.skipTlsVerify/));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stays silent for http, h2c, or https already covered by skip-verify', () => {
    const { unmount } = renderStep({ backends: [httpRow, { ...httpRow, protocol: 'h2c' }], insecureSkipVerify: false });
    expect(screen.queryByRole('alert')).toBeNull();
    unmount();
    renderStep({ backends: [httpsRow], insecureSkipVerify: true });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('flags a mixed http + https service until skip-verify is on', () => {
    expect(hasUnverifiedHttpsBackend({ backends: [httpRow, httpsRow], insecureSkipVerify: false })).toBe(true);
    expect(hasUnverifiedHttpsBackend({ backends: [httpRow, httpsRow], insecureSkipVerify: true })).toBe(false);
  });

  it('does not block submission: the schema still accepts https without skip-verify', () => {
    const values = { ...defaultValues(), service: { ...defaultValues().service, name: 'pve', backends: [httpsRow], insecureSkipVerify: false } };
    expect(validateGroups(values, ['identity', 'backends', 'loadBalancer', 'healthCheck', 'monitoring']).ok).toBe(true);
  });

  it('renders nothing on its own when the combination is fine', () => {
    const { container } = render(<UnverifiedHttpsWarning service={{ backends: [httpsRow], insecureSkipVerify: true }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
