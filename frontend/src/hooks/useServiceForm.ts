// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback } from 'react';
import { useFormDraft } from './useFormDraft';
import { defaultValues } from '../lib/serviceFormModel';
import type { ServiceFormValues, ServiceValues, RouteValues } from '../lib/serviceFormModel';
import { validateGroups } from '../lib/serviceFormSchema';
import type { FormGroup, ValidationResult } from '../lib/serviceFormSchema';

export interface UseServiceFormOptions {
  /** Decide at mount whether a stored draft is restored (see useFormDraft). */
  resumeWhen?: () => boolean;
  initial?: ServiceFormValues;
}

/**
 * State for the shared service form: values, per-part patch setters and group
 * validation. Presentation-agnostic — the creation page persists a draft under
 * `persistKey`; the detail-page sections pass `null` for plain edit-in-place state.
 */
export function useServiceForm(persistKey: string | null, options: UseServiceFormOptions = {}) {
  const [values, setValues, clearDraft] = useFormDraft<ServiceFormValues>(
    persistKey, options.initial ?? defaultValues(), { resumeWhen: options.resumeWhen }
  );

  const setService = useCallback(
    (patch: Partial<ServiceValues>) => setValues(v => ({ ...v, service: { ...v.service, ...patch } })),
    [setValues]
  );
  const setRoute = useCallback(
    (patch: Partial<RouteValues>) => setValues(v => ({ ...v, route: { ...v.route, ...patch } })),
    [setValues]
  );
  const validate = useCallback(
    (groups: FormGroup[], candidate: ServiceFormValues = values): ValidationResult => validateGroups(candidate, groups),
    [values]
  );

  return { values, setValues, setService, setRoute, validate, clearDraft };
}
