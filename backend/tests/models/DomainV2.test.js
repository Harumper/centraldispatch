const mongoose = require('mongoose');
const DomainV2 = require('../../models/DomainV2');

describe('DomainV2 Model', () => {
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
  });

  describe('Validation', () => {
    test('should create a valid domain', async () => {
      const domainData = {
        name: 'example.com',
        description: 'Test domain',
        provider: 'ovh',
        status: 'active'
      };

      const domain = new DomainV2(domainData);
      const savedDomain = await domain.save();

      expect(savedDomain._id).toBeDefined();
      expect(savedDomain.name).toBe('example.com');
      expect(savedDomain.provider).toBe('ovh');
      expect(savedDomain.status).toBe('active');
      expect(savedDomain.isManaged).toBe(true);
    });

    test('should fail without required name', async () => {
      const domain = new DomainV2({
        description: 'Test domain'
      });

      await expect(domain.save()).rejects.toThrow();
    });

    test('should convert name to lowercase', async () => {
      const domain = new DomainV2({
        name: 'EXAMPLE.COM'
      });

      const saved = await domain.save();
      expect(saved.name).toBe('example.com');
    });

    test('should reject invalid domain format', async () => {
      const domain = new DomainV2({
        name: 'invalid domain!'
      });

      await expect(domain.save()).rejects.toThrow();
    });

    test('should enforce unique domain names', async () => {
      await DomainV2.create({ name: 'example.com' });

      const duplicate = new DomainV2({ name: 'example.com' });
      await expect(duplicate.save()).rejects.toThrow();
    });
  });

  describe('Methods', () => {
    test('needsSync should return true for new domain', () => {
      const domain = new DomainV2({
        name: 'example.com',
        syncSettings: { autoSync: true }
      });

      expect(domain.needsSync()).toBe(true);
    });

    test('needsSync should return false when autoSync is disabled', () => {
      const domain = new DomainV2({
        name: 'example.com',
        syncSettings: { autoSync: false }
      });

      expect(domain.needsSync()).toBe(false);
    });

    test('recordSyncSuccess should update stats', async () => {
      const domain = new DomainV2({ name: 'example.com' });
      await domain.save();

      domain.recordSyncSuccess(10, 1500);

      expect(domain.syncStats.totalRecords).toBe(10);
      expect(domain.syncStats.lastSyncDuration).toBe(1500);
      expect(domain.syncStats.successfulSyncs).toBe(1);
      expect(domain.status).toBe('active');
      expect(domain.lastSyncAt).toBeDefined();
    });

    test('recordSyncError should update error list', async () => {
      const domain = new DomainV2({ name: 'example.com' });
      await domain.save();

      domain.recordSyncError('Connection failed', 'ERR_CONN');

      expect(domain.syncStats.failedSyncs).toBe(1);
      expect(domain.status).toBe('error');
      expect(domain.syncErrors).toHaveLength(1);
      expect(domain.syncErrors[0].error).toBe('Connection failed');
      expect(domain.syncErrors[0].code).toBe('ERR_CONN');
    });

    test('generateSubdomain should create FQDN', () => {
      const domain = new DomainV2({ name: 'example.com' });

      expect(domain.generateSubdomain('www')).toBe('www.example.com');
      expect(domain.generateSubdomain('@')).toBe('example.com');
      expect(domain.generateSubdomain('')).toBe('example.com');
    });

    test('isSubdomainOf should check subdomain relationship', () => {
      const domain = new DomainV2({ name: 'example.com' });

      expect(domain.isSubdomainOf('www.example.com')).toBe(true);
      expect(domain.isSubdomainOf('example.com')).toBe(true);
      expect(domain.isSubdomainOf('other.com')).toBe(false);
    });
  });

  describe('Static Methods', () => {
    beforeEach(async () => {
      await DomainV2.create([
        { name: 'active1.com', status: 'active', isManaged: true },
        { name: 'active2.com', status: 'active', isManaged: true },
        { name: 'paused.com', status: 'paused', isManaged: true },
        { name: 'unmanaged.com', status: 'active', isManaged: false }
      ]);
    });

    test('findByStatus should return active domains', async () => {
      const domains = await DomainV2.findByStatus('active');

      expect(domains).toHaveLength(2);
      expect(domains.every(d => d.status === 'active')).toBe(true);
    });

    test('findByProvider should filter by provider', async () => {
      await DomainV2.create({ name: 'cloudflare.com', provider: 'cloudflare' });

      const ovhDomains = await DomainV2.findByProvider('ovh');
      const cfDomains = await DomainV2.findByProvider('cloudflare');

      expect(ovhDomains.length).toBeGreaterThan(0);
      expect(cfDomains).toHaveLength(1);
    });

    test('search should find domains by name', async () => {
      const results = await DomainV2.search('active');

      expect(results.length).toBeGreaterThan(0);
      expect(results.some(d => d.name.includes('active'))).toBe(true);
    });
  });

  describe('Sync Settings', () => {
    test('should use default sync settings', async () => {
      const domain = new DomainV2({ name: 'example.com' });
      await domain.save();

      expect(domain.syncSettings.autoSync).toBe(true);
      expect(domain.syncSettings.syncInterval).toBe(300);
      expect(domain.syncSettings.onlyManagedRecords).toBe(true);
    });

    test('should allow custom sync settings', async () => {
      const domain = new DomainV2({
        name: 'example.com',
        syncSettings: {
          autoSync: false,
          syncInterval: 600
        }
      });
      await domain.save();

      expect(domain.syncSettings.autoSync).toBe(false);
      expect(domain.syncSettings.syncInterval).toBe(600);
    });
  });

  describe('Metadata', () => {
    test('should store metadata', async () => {
      const domain = new DomainV2({
        name: 'example.com',
        metadata: {
          tags: ['production', 'web'],
          environment: 'production',
          createdBy: 'admin'
        }
      });
      await domain.save();

      expect(domain.metadata.tags).toEqual(['production', 'web']);
      expect(domain.metadata.environment).toBe('production');
      expect(domain.metadata.createdBy).toBe('admin');
    });
  });
});
