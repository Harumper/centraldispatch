// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation, Trans } from 'react-i18next';
import { Alert, CodeBlock } from './DocHelpers';

/**
 * Walkthrough of the split-DNS pattern: a public subdomain resolved
 * internally by Technitium, with Let's Encrypt certs delivered via the
 * DNS-01 challenge. Uses lab.example.com as the running example.
 */
export default function LocalDnsSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-content-primary mb-2">{t('docs:localDns.title')}</h2>
        <p className="text-content-secondary">{t('docs:localDns.subtitle')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:localDns.whyTitle')}</h3>
        <p className="text-content-secondary mb-3">
          <Trans i18nKey="docs:localDns.whyDesc" components={{ em: <em />, code: <code className="text-accent" /> }} />
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:localDns.stanceTitle')}</h3>
        <Alert type="info">
          <Trans i18nKey="docs:localDns.stanceDesc" components={{ em: <em /> }} />
        </Alert>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:localDns.archTitle')}</h3>
        <CodeBlock>
{`Public DNS (your provider)         Internal DNS (Technitium)
───────────────────────────        ─────────────────────────
  *.example.com                      lab.example.com (zone)
    → www site                         @ → 10.0.20.10
                                       * → 10.0.20.10

  lab.example.com  TXT
    "Reserved for local..."          ↑ resolved by pfSense
                                       Domain Override

           ↑                                 ↑
           │ DNS-01 challenge                │ LAN clients
           │ (transient TXT)                 │ via pfSense
           │ for wildcard                    │
           │ *.lab.example.com               │

      ┌────────────────────────────────────────┐
      │   Traefik (10.0.20.10)                 │
      │   Wildcard cert *.lab.example.com      │
      └────────────────────────────────────────┘
                  │
            Routes by Host header
                  │
       ┌──────────┼──────────┐
       ▼          ▼          ▼
   Proxmox     Jellyfin    iDRAC
  10.0.10.20  10.0.10.30   10.0.10.99`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:localDns.setupTitle')}</h3>

        <h4 className="text-md font-semibold text-content-primary mt-4 mb-2">{t('docs:localDns.step1Title')}</h4>
        <p className="text-content-secondary mb-2">{t('docs:localDns.step1Desc')}</p>
        <CodeBlock>
{`Step 1 — Domain
  Name             : lab.example.com
  Traefik instance : your master instance
  ☑ Also resolve locally via internal DNS   (creates the Technitium zone,
                                             wildcard → Traefik LAN IP from Settings → DNS)
Step 2 — Routing
  Certificate type : LETSENCRYPT      Extra wildcard SANs: *.deep.lab.example.com (optional)
Step 3 — DNS challenge
  _acme-challenge delegation to the hub zone: Verify
  TXT blocker (split-DNS): record shown, copy it at your provider, Verify
Step 4 — Summary → Create`}
        </CodeBlock>
        <p className="text-content-secondary mt-3">{t('docs:localDns.step1After')}</p>

        <h4 className="text-md font-semibold text-content-primary mt-4 mb-2">{t('docs:localDns.step2Title')}</h4>
        <p className="text-content-secondary mb-2">
          <Trans i18nKey="docs:localDns.step2Desc" components={{ strong: <strong />, em: <em />, span: <span className="text-success" /> }} />
        </p>

        <h4 className="text-md font-semibold text-content-primary mt-4 mb-2">{t('docs:localDns.step3Title')}</h4>
        <Alert type="warning">{t('docs:localDns.step3Alert')}</Alert>
        <CodeBlock title={t('docs:localDns.step3Code')}>
{`lab 3600 IN TXT "Reserved for local resolution only - see internal Technitium DNS"`}
        </CodeBlock>
        <p className="text-content-secondary">
          <Trans i18nKey="docs:localDns.step3Verify" components={{ code: <code className="text-accent" />, em: <em />, strong: <strong /> }} />
        </p>

        <h4 className="text-md font-semibold text-content-primary mt-4 mb-2">{t('docs:localDns.step4Title')}</h4>
        <p className="text-content-secondary mb-2">{t('docs:localDns.step4Desc')}</p>
        <CodeBlock>
{`Domain      : lab.example.com
IP Address  : 10.0.20.10@23053       ← @PORT syntax is mandatory
Description : Homelab local DNS`}
        </CodeBlock>
        <Alert type="warning">
          {t('docs:localDns.step4Alert')}
          <pre className="mt-2 bg-surface-primary p-2 rounded text-xs">{`server:
    domain-insecure: "lab.example.com"`}</pre>
        </Alert>

        <h4 className="text-md font-semibold text-content-primary mt-4 mb-2">{t('docs:localDns.step5Title')}</h4>
        <p className="text-content-secondary mb-2">
          <Trans i18nKey="docs:localDns.step5Desc" components={{ code: <code className="text-accent" /> }} />
        </p>
        <CodeBlock>
{`Netbird admin → DNS → Nameservers → Add Group
  Name           : Homelab DNS
  Match Domains  : lab.example.com
  Nameserver     : 10.0.10.1 : 53     (your pfSense LAN IP)
  Distribution   : All (or your personal group)`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:localDns.addServiceTitle')}</h3>
        <p className="text-content-secondary mb-3">{t('docs:localDns.addServiceDesc')}</p>
        <CodeBlock title={t('docs:localDns.addServiceCodeTitle')}>
{`Services → New
  Name        : proxmox
  Backend     : 🔀 Quick IP → 10.0.10.20
  Port        : 8006
  Protocol    : https
  ☑ Skip backend certificate verification   ← self-signed cert: encrypted, identity not verified
  Domain      : lab.example.com
  Subdomain   : proxmox

Result → https://proxmox.lab.example.com   (green padlock everywhere)`}
        </CodeBlock>
        <p className="text-content-secondary mt-3">
          <Trans i18nKey="docs:localDns.addServiceFooter" components={{ strong: <strong /> }} />
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:localDns.checklistTitle')}</h3>
        <CodeBlock>
{`# DNS resolves correctly on the LAN (via pfSense)
nslookup proxmox.lab.example.com <pfsense-ip>
# → Address: 10.0.20.10

# DNS does NOT resolve publicly
dig @1.1.1.1 proxmox.lab.example.com A +short
# → (empty)

# Certificate is publicly trusted
curl -vI https://proxmox.lab.example.com 2>&1 | grep -i 'subject\\|issuer'
# → issuer: C=US, O=Let's Encrypt`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:localDns.pitfallsTitle')}</h3>
        <ul className="space-y-2 text-content-secondary text-sm">
          <li>
            <strong className="text-content-primary">{t('docs:localDns.pitfallTargetIpTitle')}</strong>{' '}
            <Trans i18nKey="docs:localDns.pitfallTargetIpDesc" components={{ em: <em />, code: <code className="text-accent" /> }} />
          </li>
          <li>
            <strong className="text-content-primary">{t('docs:localDns.pitfallSiblingTitle')}</strong>{' '}
            <Trans i18nKey="docs:localDns.pitfallSiblingDesc" components={{ code: <code className="text-accent" /> }} />
          </li>
          <li>
            <strong className="text-content-primary">{t('docs:localDns.pitfallDohTitle')}</strong>{' '}
            {t('docs:localDns.pitfallDohDesc')}
          </li>
          <li>
            <strong className="text-content-primary">{t('docs:localDns.pitfallWildcardDepthTitle')}</strong>{' '}
            <Trans i18nKey="docs:localDns.pitfallWildcardDepthDesc" components={{ code: <code className="text-accent" />, em: <em /> }} />
          </li>
          <li>
            <strong className="text-content-primary">{t('docs:localDns.pitfallSelfSignedTitle')}</strong>{' '}
            <Trans i18nKey="docs:localDns.pitfallSelfSignedDesc" components={{ code: <code className="text-accent" />, em: <em /> }} />
          </li>
        </ul>
      </div>
    </div>
  );
}
