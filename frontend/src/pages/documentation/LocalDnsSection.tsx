import { Alert, CodeBlock } from './DocHelpers';

/**
 * Walkthrough of the split-DNS pattern: a public subdomain resolved
 * internally by Technitium, with Let's Encrypt certs delivered via the
 * DNS-01 challenge. Concrete example uses lab.example.test.
 */
export default function LocalDnsSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Local DNS &amp; Split-DNS</h2>
        <p className="text-gray-400">
          Expose your homelab on the LAN with publicly-trusted Let&apos;s Encrypt certificates,
          without ever opening ports to the internet.
        </p>
      </div>

      {/* ============================== */}
      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Why split-DNS?</h3>
        <p className="text-gray-400 mb-3">
          Traditional &quot;<code className="text-cyan-300">.local</code>&quot; / &quot;
          <code className="text-cyan-300">.lan</code>&quot; suffixes work, but force every device
          to install a private CA (mkcert) so the browser trusts the certs. Split-DNS solves this:
          you pick a real subdomain you own (e.g. <code className="text-cyan-300">lab.example.test</code>),
          resolve it locally to LAN IPs, and obtain a wildcard cert through Let&apos;s Encrypt&apos;s
          DNS-01 challenge. Every browser, phone and TV trusts it out of the box.
        </p>
      </div>

      {/* ============================== */}
      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Architecture</h3>
        <CodeBlock>
{`Public DNS (OVH)             Internal DNS (Technitium)
─────────────────             ─────────────────────────
  *.example.test               lab.example.test (zone)
    → www site                    @ → 10.0.20.10
                                  * → 10.0.20.10

  lab.example.test  TXT
    "Reserved for local..."     ↑ resolved by pfSense
                                  Domain Override

           ↑                              ↑
           │ DNS-01 challenge             │ LAN clients
           │ (TXT temporaire)             │ via pfSense
           │ pour cert wildcard           │
           │ *.lab.example.test          │

      ┌────────────────────────────────────────┐
      │   Traefik (10.0.20.10)                 │
      │   Wildcard cert *.lab.example.test    │
      └────────────────────────────────────────┘
                  │
        Routes par Host header
                  │
       ┌──────────┼──────────┐
       ▼          ▼          ▼
   Proxmox     Jellyfin    iDRAC
  10.0.10.20  10.0.10.5   10.0.10.99`}
        </CodeBlock>
      </div>

      {/* ============================== */}
      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Setup walkthrough — example: <code className="text-cyan-300">lab.example.test</code></h3>

        <h4 className="text-md font-semibold text-white mt-4 mb-2">1. Create the domain in Traefik Manager</h4>
        <p className="text-gray-400 mb-2">
          <strong>Domains → New Domain</strong> :
        </p>
        <CodeBlock>
{`Name             : lab.example.test
Provider         : OVH
OVH Credential   : your-credential
Certificate Type : LETSENCRYPT
Wildcard SANs    : *.lab.example.test
Traefik Instance : your master instance
☑ Also resolve locally via internal DNS  (creates the Technitium zone in
                                          one click and points the wildcard
                                          to the Traefik instance IP)`}
        </CodeBlock>

        <h4 className="text-md font-semibold text-white mt-4 mb-2">2. Verify the wildcard cert was obtained</h4>
        <p className="text-gray-400 mb-2">
          Open the domain detail page, switch to the <strong>Certificate</strong> tab.
          Status should turn <span className="text-green-300">ACTIVE</span> within ~30 s
          (the project posts the <code className="text-cyan-300">_acme-challenge.lab.example.test</code>
          TXT via OVH, Let&apos;s Encrypt validates, the cert lands).
        </p>

        <h4 className="text-md font-semibold text-white mt-4 mb-2">3. Plug a TXT &quot;blocker&quot; in the public zone</h4>
        <Alert type="warning">
          A wildcard <code>*.example.test</code> at OVH may match deeper subdomains
          (<code>proxmox.lab.example.test</code>) on lenient resolvers like Cloudflare.
          Drop a single TXT record on the parent label so the wildcard stops cascading.
        </Alert>
        <CodeBlock title="OVH zone editor — add this single line">
{`lab 3600 IN TXT "Reserved for local resolution only - see internal Technitium DNS"`}
        </CodeBlock>
        <p className="text-gray-400">
          Verify with: <code className="text-cyan-300">dig @1.1.1.1 proxmox.lab.example.test A +short</code> →
          must return <em>nothing</em> (NXDOMAIN). Sub-subdomains under <code>lab</code> are now
          public-DNS-invisible.
        </p>

        <h4 className="text-md font-semibold text-white mt-4 mb-2">4. Configure pfSense to forward to Technitium</h4>
        <p className="text-gray-400 mb-2">
          <strong>Services → DNS Resolver → Domain Overrides → Add</strong> :
        </p>
        <CodeBlock>
{`Domain      : lab.example.test
IP Address  : 10.0.20.10@23053       ← @PORT syntax is mandatory
Description : Homelab local DNS`}
        </CodeBlock>
        <Alert type="warning">
          <strong>DNSSEC users</strong>: the local Technitium zone is unsigned, so DNSSEC
          validation will SERVFAIL the override. Add this in&nbsp;
          <strong>DNS Resolver → Custom Options</strong>:
          <pre className="mt-2 bg-gray-900 p-2 rounded text-xs">{`server:
    domain-insecure: "lab.example.test"`}</pre>
        </Alert>

        <h4 className="text-md font-semibold text-white mt-4 mb-2">5. (Optional) Wire Netbird for remote access</h4>
        <p className="text-gray-400 mb-2">
          When you&apos;re away from the LAN but connected via Netbird, you can resolve
          <code className="text-cyan-300"> lab.example.test</code> through the tunnel:
        </p>
        <CodeBlock>
{`Netbird admin → DNS → Nameservers → Add Group
  Name           : Homelab DNS
  Match Domains  : lab.example.test
  Nameserver     : 10.0.10.1 : 53     (your pfSense LAN IP)
  Distribution   : All (or your personal group)`}
        </CodeBlock>
      </div>

      {/* ============================== */}
      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Adding a new service afterwards</h3>
        <p className="text-gray-400 mb-3">
          Once the wildcard zone is in place, exposing a new machine takes &lt;1 minute.
          No DNS, no certificate, no firewall change is required:
        </p>
        <CodeBlock title="Example: Proxmox at 10.0.10.20">
{`Services → New
  Name        : proxmox
  Backend     : 🔀 Quick IP → 10.0.10.20
  Port        : 8006
  Protocol    : https
  ☑ Skip TLS verification        ← Proxmox uses a self-signed cert
  Domain      : lab.example.test
  Subdomain   : proxmox

Result → https://proxmox.lab.example.test   (green padlock everywhere)`}
        </CodeBlock>

        <p className="text-gray-400 mt-3">
          Common backends that need <strong>Skip TLS verification</strong>: Proxmox,
          iDRAC / iLO / IPMI, ESXi, managed switches, Synology DSM at 5001 — anything
          serving HTTPS with a self-signed certificate that doesn&apos;t cover the LAN IP.
        </p>
      </div>

      {/* ============================== */}
      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Verification checklist</h3>
        <CodeBlock>
{`# DNS resolves correctly on the LAN (via pfSense)
nslookup proxmox.lab.example.test <pfsense-ip>
# → Address: 10.0.20.10

# DNS does NOT resolve publicly
dig @1.1.1.1 proxmox.lab.example.test A +short
# → (empty)

# Certificate is publicly trusted
curl -vI https://proxmox.lab.example.test 2>&1 | grep -i 'subject\\|issuer'
# → issuer: C=US, O=Let's Encrypt`}
        </CodeBlock>
      </div>

      {/* ============================== */}
      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Common pitfalls</h3>
        <ul className="space-y-2 text-gray-400 text-sm">
          <li>
            <strong className="text-white">OVH auto-sync left enabled.</strong>
            For local-only domains the project disables OVH sync automatically once a
            Technitium zone exists, but if you turn it back on it re-creates the public
            DNS leak. Keep <em>autoSync</em> off and the Sync button hidden.
          </li>
          <li>
            <strong className="text-white">Adding a sibling local subdomain.</strong>
            If you later create <code>iot.example.test</code>, plant a TXT blocker on
            the <code>iot</code> label too — otherwise the parent <code>*.example.test</code>
            wildcard re-leaks under the new label.
          </li>
          <li>
            <strong className="text-white">Browser DNS-over-HTTPS bypassing pfSense.</strong>
            Chrome / Firefox / Edge all ship with DoH on by default. If a client &quot;can&apos;t
            find&quot; the local hostname despite a working <code>nslookup</code>, disable
            DoH in the browser settings.
          </li>
          <li>
            <strong className="text-white">Wildcard cert depth limit.</strong>
            <code>*.lab.example.test</code> covers <code>nas.lab…</code> but not
            <code> a.b.lab…</code>. For deeper hierarchy add <code>*.deep.lab.example.test</code>
            to the domain&apos;s <em>Wildcard SANs</em>.
          </li>
          <li>
            <strong className="text-white">Self-signed backend without Skip TLS verification.</strong>
            Traefik returns 500 with <code>x509: certificate is valid for ..., not 10.0.X.Y</code>.
            Toggle <em>Skip TLS verification</em> on the service.
          </li>
        </ul>
      </div>
    </div>
  );
}
