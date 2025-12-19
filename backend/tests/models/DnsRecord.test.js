const mongoose = require('mongoose');
const DomainV2 = require('../../models/DomainV2');
const DnsRecord = require('../../models/DnsRecord');

describe('DnsRecord Model', () => {
  let testDomain;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true
    });
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await DomainV2.deleteMany({});
    await DnsRecord.deleteMany({});

    testDomain = await DomainV2.create({
      name: 'example.com'
    });
  });

  describe('Validation', () => {
    test('should create a valid DNS record', async () => {
      const recordData = {
        domain: testDomain._id,
        fullName: 'www.example.com',
        subdomain: 'www',
        recordType: 'A',
        value: '192.168.1.1',
        ttl: 3600
      };

      const record = new DnsRecord(recordData);
      const saved = await record.save();

      expect(saved._id).toBeDefined();
      expect(saved.fullName).toBe('www.example.com');
      expect(saved.recordType).toBe('A');
      expect(saved.value).toBe('192.168.1.1');
    });

    test('should fail without required fields', async () => {
      const record = new DnsRecord({
        subdomain: 'www'
      });

      await expect(record.save()).rejects.toThrow();
    });

    test('should validate IPv4 for A records', async () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'www.example.com',
        subdomain: 'www',
        recordType: 'A',
        value: 'invalid-ip'
      });

      await expect(record.save()).rejects.toThrow();
    });

    test('should accept valid IPv4 for A records', async () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'www.example.com',
        subdomain: 'www',
        recordType: 'A',
        value: '192.168.1.1'
      });

      const saved = await record.save();
      expect(saved.value).toBe('192.168.1.1');
    });

    test('should require priority for MX records', async () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'example.com',
        subdomain: '@',
        recordType: 'MX',
        value: 'mail.example.com'
      });

      await expect(record.save()).rejects.toThrow(/priority/i);
    });

    test('should accept MX record with priority', async () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'example.com',
        subdomain: '@',
        recordType: 'MX',
        value: 'mail.example.com',
        priority: 10
      });

      const saved = await record.save();
      expect(saved.priority).toBe(10);
    });

    test('should enforce unique records', async () => {
      await DnsRecord.create({
        domain: testDomain._id,
        fullName: 'www.example.com',
        subdomain: 'www',
        recordType: 'A',
        value: '192.168.1.1'
      });

      const duplicate = new DnsRecord({
        domain: testDomain._id,
        fullName: 'www.example.com',
        subdomain: 'www',
        recordType: 'A',
        value: '192.168.1.2'
      });

      await expect(duplicate.save()).rejects.toThrow();
    });
  });

  describe('Methods', () => {
    test('buildFQDN should create full domain name', () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'www.example.com',
        subdomain: 'www',
        recordType: 'A',
        value: '192.168.1.1'
      });

      expect(record.buildFQDN('example.com')).toBe('www.example.com');
    });

    test('buildFQDN should handle root domain', () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'example.com',
        subdomain: '@',
        recordType: 'A',
        value: '192.168.1.1'
      });

      expect(record.buildFQDN('example.com')).toBe('example.com');
    });

    test('getTraefikRouter should return router config', () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'app.example.com',
        subdomain: 'app',
        recordType: 'A',
        value: '192.168.1.1',
        traefik: {
          enabled: true,
          service: 'my-app',
          rule: 'Host(`app.example.com`)',
          middlewares: ['auth'],
          tlsResolver: 'letsencrypt'
        }
      });

      const router = record.getTraefikRouter();

      expect(router).toBeDefined();
      expect(router['app-example-com'].service).toBe('my-app');
      expect(router['app-example-com'].rule).toBe('Host(`app.example.com`)');
      expect(router['app-example-com'].middlewares).toContain('auth');
    });

    test('getTraefikRouter should return null when disabled', () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'app.example.com',
        subdomain: 'app',
        recordType: 'A',
        value: '192.168.1.1',
        traefik: {
          enabled: false
        }
      });

      const router = record.getTraefikRouter();
      expect(router).toBeNull();
    });

    test('markSyncSuccess should update sync status', async () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'www.example.com',
        subdomain: 'www',
        recordType: 'A',
        value: '192.168.1.1'
      });

      record.markSyncSuccess();

      expect(record.ovh.syncStatus).toBe('synced');
      expect(record.ovh.lastSync).toBeDefined();
      expect(record.ovh.syncError).toBeUndefined();
    });

    test('markSyncError should update error status', () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'www.example.com',
        subdomain: 'www',
        recordType: 'A',
        value: '192.168.1.1'
      });

      record.markSyncError('Sync failed');

      expect(record.ovh.syncStatus).toBe('error');
      expect(record.ovh.syncError).toBe('Sync failed');
    });
  });

  describe('Static Methods', () => {
    beforeEach(async () => {
      await DnsRecord.create([
        {
          domain: testDomain._id,
          fullName: 'www.example.com',
          subdomain: 'www',
          recordType: 'A',
          value: '192.168.1.1',
          isActive: true
        },
        {
          domain: testDomain._id,
          fullName: 'mail.example.com',
          subdomain: 'mail',
          recordType: 'A',
          value: '192.168.1.2',
          isActive: false
        },
        {
          domain: testDomain._id,
          fullName: 'app.example.com',
          subdomain: 'app',
          recordType: 'A',
          value: '192.168.1.3',
          isActive: true,
          traefik: { enabled: true, service: 'app' }
        }
      ]);
    });

    test('findByDomain should return domain records', async () => {
      const records = await DnsRecord.findByDomain(testDomain._id);

      expect(records.length).toBeGreaterThan(0);
      expect(records.every(r => r.isActive)).toBe(true);
    });

    test('findActiveTraefikRecords should filter correctly', async () => {
      const records = await DnsRecord.findActiveTraefikRecords(testDomain._id);

      expect(records).toHaveLength(1);
      expect(records[0].subdomain).toBe('app');
      expect(records[0].traefik.enabled).toBe(true);
    });
  });

  describe('Record Types', () => {
    test('should support all DNS record types', async () => {
      const types = ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'NS', 'PTR'];

      for (const type of types) {
        const record = new DnsRecord({
          domain: testDomain._id,
          fullName: `test-${type.toLowerCase()}.example.com`,
          subdomain: `test-${type.toLowerCase()}`,
          recordType: type,
          value: type === 'A' ? '192.168.1.1' : 'test-value',
          priority: ['MX', 'SRV'].includes(type) ? 10 : undefined
        });

        const saved = await record.save();
        expect(saved.recordType).toBe(type);
      }
    });
  });

  describe('Traefik Integration', () => {
    test('should store Traefik configuration', async () => {
      const record = new DnsRecord({
        domain: testDomain._id,
        fullName: 'app.example.com',
        subdomain: 'app',
        recordType: 'A',
        value: '192.168.1.1',
        traefik: {
          enabled: true,
          service: 'my-service',
          middlewares: ['auth', 'compress'],
          tlsResolver: 'letsencrypt',
          rule: 'Host(`app.example.com`)',
          priority: 100
        }
      });

      const saved = await record.save();

      expect(saved.traefik.enabled).toBe(true);
      expect(saved.traefik.service).toBe('my-service');
      expect(saved.traefik.middlewares).toHaveLength(2);
      expect(saved.traefik.priority).toBe(100);
    });
  });
});
