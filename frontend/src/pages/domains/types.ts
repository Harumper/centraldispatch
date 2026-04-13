import type { Domain } from '../../types/models';

export interface DomainWithCounts extends Domain {
  _count?: { routes?: number; records?: number };
}
