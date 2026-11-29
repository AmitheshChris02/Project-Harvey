import { useEffect, useState } from 'react';
import type { InvoiceFields } from '../../../types/invoice';
import type { DistributionMode } from '../../../types/distribution';

export const WIZARD_STEP_COUNT = 5;

export interface WizardState {
  /** Zero-based index of the active step (0–4). */
  currentStep: number;
  submissionId: string;
  fieldValues: Partial<InvoiceFields>;
  completedSteps: number[];
  distributionMode?: DistributionMode;
}

const storageKey = (submissionId: string): string => `tasr-wizard-${submissionId}`;

function isValidWizardState(value: unknown, submissionId: string): value is WizardState {
  if (typeof value !== 'object' || value === null) return false;
  const state = value as Record<string, unknown>;
  return (
    typeof state.currentStep === 'number' &&
    state.currentStep >= 0 &&
    state.currentStep < WIZARD_STEP_COUNT &&
    typeof state.submissionId === 'string' &&
    state.submissionId === submissionId &&
    typeof state.fieldValues === 'object' &&
    state.fieldValues !== null &&
    Array.isArray(state.completedSteps)
  );
}

/** Reads the persisted wizard state for a submission. Returns null when absent or invalid. */
export function loadWizard(submissionId: string): WizardState | null {
  if (typeof window === 'undefined' || !submissionId) return null;
  const raw = sessionStorage.getItem(storageKey(submissionId));
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidWizardState(parsed, submissionId)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Serializes the wizard state to sessionStorage. */
export function saveWizard(state: WizardState): void {
  if (typeof window === 'undefined' || !state.submissionId) return;
  try {
    sessionStorage.setItem(storageKey(state.submissionId), JSON.stringify(state));
  } catch {
    // Storage full or unavailable — wizard continues in memory only.
  }
}

/** Removes the persisted wizard state for a submission. */
export function clearWizard(submissionId: string): void {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(storageKey(submissionId));
}

/**
 * React hook wrapper around the wizard state.
 * Initializes lazily from sessionStorage and syncs every update back to it.
 */
export function useWizardStore(
  submissionId: string,
): [WizardState, (updater: (prev: WizardState) => WizardState) => void] {
  const [state, setState] = useState<WizardState>(() =>
    loadWizard(submissionId) ?? {
      currentStep: 0,
      submissionId,
      fieldValues: {},
      completedSteps: [],
    },
  );

  useEffect(() => {
    saveWizard(state);
  }, [state]);

  const update = (updater: (prev: WizardState) => WizardState): void => {
    setState((prev) => updater(prev));
  };

  return [state, update];
}
