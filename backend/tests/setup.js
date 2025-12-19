/**
 * Configuration globale pour les tests Jest
 */

// Augmenter le timeout pour les tests avec MongoDB
jest.setTimeout(10000);

// Variables d'environnement pour les tests
process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.MONGO_URI_TEST || 'mongodb://localhost:27017/traefik-manager-test';
process.env.ENCRYPTION_KEY = 'test-key-32-characters-long!!!';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.JWT_SECRET = 'test-jwt-secret';

// Mock console pour éviter le spam dans les tests
global.console = {
  ...console,
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  // Garder error pour le debug
  error: console.error,
};

// Cleanup après tous les tests
afterAll(async () => {
  // Fermer les connexions
  await new Promise(resolve => setTimeout(resolve, 500));
});
