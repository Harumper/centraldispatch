// SPDX-License-Identifier: AGPL-3.0-or-later
/** The config preview: one viewer per file, its name as a header, a BOUNDED height in relative units with the scroll inside — never px. */
import '../../i18n';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import ConfigPreviewModal from './ConfigPreviewModal';

describe('ConfigPreviewModal (inline)', () => {
  it('traefik.yml and dynamic.yml each in their own bounded viewer (clamp / vh / rem, overflow inside), headed by the file name', () => {
    render(<ConfigPreviewModal instance={{ name: 'beta' } as never} configPreview={{ staticConfig: 'entryPoints: {}', dynamicConfig: 'http: {}' }} configLoading={false} onClose={vi.fn()} inline />);
    for (const name of ['traefik.yml', 'dynamic.yml']) {
      const file = screen.getByTestId(`config-file-${name}`);
      expect(within(file).getByRole('heading', { level: 3 })).toHaveTextContent(name);
      const body = screen.getByTestId(`config-file-${name}-body`);
      expect(body).toHaveClass('overflow-auto', 'max-h-[clamp(16rem,55vh,40rem)]');
      expect(body.className).not.toMatch(/\d+px/);
    }
  });
});
