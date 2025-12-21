/**
 * DNS Service - Technitium DNS Server Integration
 * Manages local DNS zones and records for internal routing
 */

const DNS_SERVER_URL = process.env.DNS_SERVER_URL || 'http://localhost:5380';
const DNS_ADMIN_PASSWORD = process.env.DNS_ADMIN_PASSWORD || 'admin';
const DNS_SERVER_IP = process.env.DNS_SERVER_IP || '127.0.0.1';

// Local domain suffixes that should use local DNS
const LOCAL_SUFFIXES = ['.local', '.lan', '.home', '.internal', '.test', '.localhost'];

class DnsService {
  constructor() {
    this.token = null;
    this.tokenExpiry = null;
  }

  /**
   * Check if a domain is considered local
   */
  isLocalDomain(domain) {
    return LOCAL_SUFFIXES.some(suffix => domain.endsWith(suffix));
  }

  /**
   * Get auth token from Technitium
   */
  async getToken() {
    // Return cached token if still valid
    if (this.token && this.tokenExpiry && Date.now() < this.tokenExpiry) {
      return this.token;
    }

    try {
      const response = await fetch(`${DNS_SERVER_URL}/api/user/login?user=admin&pass=${encodeURIComponent(DNS_ADMIN_PASSWORD)}&includeInfo=false`, {
        method: 'GET'
      });

      const data = await response.json();

      if (data.status === 'ok') {
        this.token = data.token;
        // Token valid for 30 minutes, refresh after 25
        this.tokenExpiry = Date.now() + 25 * 60 * 1000;
        return this.token;
      } else {
        throw new Error(data.errorMessage || 'Failed to authenticate with DNS server');
      }
    } catch (error) {
      console.error('DNS Auth error:', error);
      throw error;
    }
  }

  /**
   * Make authenticated API request to Technitium
   */
  async apiRequest(endpoint, params = {}) {
    const token = await this.getToken();
    const url = new URL(`${DNS_SERVER_URL}${endpoint}`);
    url.searchParams.set('token', token);

    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, value);
      }
    });

    const response = await fetch(url.toString(), { method: 'GET' });
    const data = await response.json();

    if (data.status !== 'ok') {
      throw new Error(data.errorMessage || `DNS API error: ${endpoint}`);
    }

    return data;
  }

  /**
   * List all zones
   */
  async listZones() {
    const data = await this.apiRequest('/api/zones/list');
    return data.response?.zones || [];
  }

  /**
   * Create a new primary zone
   */
  async createZone(domain) {
    try {
      const data = await this.apiRequest('/api/zones/create', {
        zone: domain,
        type: 'Primary'
      });
      console.log(`DNS Zone created: ${domain}`);
      return data;
    } catch (error) {
      // Zone might already exist
      if (error.message.includes('already exists')) {
        console.log(`DNS Zone already exists: ${domain}`);
        return { status: 'ok', exists: true };
      }
      throw error;
    }
  }

  /**
   * Delete a zone
   */
  async deleteZone(domain) {
    try {
      await this.apiRequest('/api/zones/delete', { zone: domain });
      console.log(`DNS Zone deleted: ${domain}`);
      return true;
    } catch (error) {
      console.error(`Failed to delete zone ${domain}:`, error);
      throw error;
    }
  }

  /**
   * Get records for a zone
   */
  async getRecords(zone, subdomain = '@') {
    const data = await this.apiRequest('/api/zones/records/get', {
      zone,
      domain: subdomain === '@' ? zone : `${subdomain}.${zone}`
    });
    return data.response?.records || [];
  }

  /**
   * Add a DNS record
   */
  async addRecord(zone, { subdomain = '@', type = 'A', value, ttl = 3600, priority }) {
    const domain = subdomain === '@' ? zone : `${subdomain}.${zone}`;

    const params = {
      zone,
      domain,
      type,
      ttl,
      overwrite: 'true'
    };

    // Set value based on record type
    switch (type) {
      case 'A':
      case 'AAAA':
        params.ipAddress = value;
        break;
      case 'CNAME':
        params.cname = value;
        break;
      case 'MX':
        params.exchange = value;
        params.preference = priority || 10;
        break;
      case 'TXT':
        params.text = value;
        break;
      case 'SRV':
        params.targetName = value;
        params.priority = priority || 0;
        break;
      default:
        params.value = value;
    }

    const data = await this.apiRequest('/api/zones/records/add', params);
    console.log(`DNS Record added: ${type} ${domain} -> ${value}`);
    return data;
  }

  /**
   * Delete a DNS record
   */
  async deleteRecord(zone, { subdomain = '@', type = 'A', value }) {
    const domain = subdomain === '@' ? zone : `${subdomain}.${zone}`;

    const params = {
      zone,
      domain,
      type
    };

    // Set value based on record type
    switch (type) {
      case 'A':
      case 'AAAA':
        params.ipAddress = value;
        break;
      case 'CNAME':
        params.cname = value;
        break;
      default:
        params.value = value;
    }

    try {
      await this.apiRequest('/api/zones/records/delete', params);
      console.log(`DNS Record deleted: ${type} ${domain}`);
      return true;
    } catch (error) {
      console.error(`Failed to delete record ${domain}:`, error);
      throw error;
    }
  }

  /**
   * Setup a local domain with DNS and prepare for mkcert
   * Creates the zone and adds A record pointing to server IP
   */
  async setupLocalDomain(domain, serverIp = DNS_SERVER_IP) {
    // Extract base zone from domain (e.g., "app.home.local" -> "home.local")
    const parts = domain.split('.');
    let zone = domain;
    let subdomain = '@';

    // If domain has more than 2 parts, treat the last 2 as the zone
    if (parts.length > 2) {
      zone = parts.slice(-2).join('.');
      subdomain = parts.slice(0, -2).join('.');
    }

    // Create zone if it doesn't exist
    await this.createZone(zone);

    // Add A record
    await this.addRecord(zone, {
      subdomain,
      type: 'A',
      value: serverIp,
      ttl: 300
    });

    // Also add wildcard for subdomains
    if (subdomain === '@') {
      await this.addRecord(zone, {
        subdomain: '*',
        type: 'A',
        value: serverIp,
        ttl: 300
      });
    }

    return {
      zone,
      subdomain,
      serverIp,
      success: true
    };
  }

  /**
   * Remove a local domain setup
   */
  async removeLocalDomain(domain) {
    const parts = domain.split('.');
    let zone = domain;
    let subdomain = '@';

    if (parts.length > 2) {
      zone = parts.slice(-2).join('.');
      subdomain = parts.slice(0, -2).join('.');
    }

    try {
      await this.deleteRecord(zone, {
        subdomain,
        type: 'A',
        value: DNS_SERVER_IP
      });

      // If it was a root domain, also remove wildcard
      if (subdomain === '@') {
        try {
          await this.deleteRecord(zone, {
            subdomain: '*',
            type: 'A',
            value: DNS_SERVER_IP
          });
        } catch (e) {
          // Wildcard might not exist
        }
      }

      return { success: true };
    } catch (error) {
      console.error(`Failed to remove local domain ${domain}:`, error);
      throw error;
    }
  }

  /**
   * Get DNS server status
   */
  async getStatus() {
    try {
      const token = await this.getToken();
      const response = await fetch(`${DNS_SERVER_URL}/api/dashboard/stats/get?token=${token}&type=LastHour`);
      const data = await response.json();

      return {
        online: data.status === 'ok',
        stats: data.response?.stats || {},
        serverIp: DNS_SERVER_IP,
        localSuffixes: LOCAL_SUFFIXES
      };
    } catch (error) {
      return {
        online: false,
        error: error.message,
        serverIp: DNS_SERVER_IP,
        localSuffixes: LOCAL_SUFFIXES
      };
    }
  }

  /**
   * Configure forwarders (upstream DNS servers)
   */
  async setForwarders(forwarders = ['8.8.8.8', '1.1.1.1']) {
    const data = await this.apiRequest('/api/settings/set', {
      forwarders: forwarders.join(','),
      forwarderProtocol: 'Udp'
    });
    return data;
  }

  /**
   * Get current DNS settings
   */
  async getSettings() {
    const data = await this.apiRequest('/api/settings/get');
    return data.response;
  }
}

// Export singleton instance
const dnsService = new DnsService();
export default dnsService;
