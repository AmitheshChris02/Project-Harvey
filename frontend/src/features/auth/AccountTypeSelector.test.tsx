import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AccountTypeSelector, {
  AccountType,
} from './AccountTypeSelector';

const LABELS = ['Individual', 'Organization'] as const;
const TYPES: AccountType[] = ['individual', 'organization'];

function getGroup() {
  return screen.getByRole('radiogroup');
}

function getCard(label: string) {
  return screen.getByRole('radio', { name: new RegExp(label, 'i') });
}

/** **Validates: Requirements 4.1** — arrow-key navigation between the two options moves focus and selects */
describe('AccountTypeSelector', () => {
  it('renders a radiogroup with two radio cards carrying descriptions', () => {
    render(
      <AccountTypeSelector value={null} onChange={() => {}} />,
    );

    const group = getGroup();
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(2);

    expect(getCard('Individual')).toHaveTextContent(
      'Sign up as a retail investor',
    );
    expect(getCard('Organization')).toHaveTextContent(
      'Sign up as a business entity (originator, financier, obligor, custodian)',
    );
  });

  it('marks aria-checked on the selected card only', () => {
    const { rerender } = render(
      <AccountTypeSelector value="individual" onChange={() => {}} />,
    );
    expect(getCard('Individual')).toHaveAttribute('aria-checked', 'true');
    expect(getCard('Organization')).toHaveAttribute('aria-checked', 'false');

    rerender(
      <AccountTypeSelector value="organization" onChange={() => {}} />,
    );
    expect(getCard('Individual')).toHaveAttribute('aria-checked', 'false');
    expect(getCard('Organization')).toHaveAttribute('aria-checked', 'true');
  });

  it('calls onChange with the clicked card type', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <AccountTypeSelector value={null} onChange={onChange} />,
    );

    await user.click(getCard('Organization'));
    expect(onChange).toHaveBeenCalledWith('organization');
  });

  it('arrow keys move focus and select the other option', async () => {
    const user = userEvent.setup();
    const values: AccountType[] = [];
    render(
      <AccountTypeSelector
        value="individual"
        onChange={(t) => values.push(t)}
      />,
    );

    const individual = getCard('Individual');
    individual.focus();
    await user.keyboard('{ArrowRight}');

    expect(values).toEqual(['organization']);
    expect(getCard('Organization')).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(values).toEqual(['organization', 'individual']);
    expect(individual).toHaveFocus();
  });

  it('keyboard selection works without a mouse (Tab + arrow keys + Enter)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <AccountTypeSelector value={null} onChange={onChange} />,
    );

    // Tab into the group (first card is tabbable when nothing selected)
    await user.tab();
    expect(getCard('Individual')).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    expect(getCard('Organization')).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('organization');
  });

  it('arrow keys wrap around in both directions', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <AccountTypeSelector
        value="organization"
        onChange={onChange}
      />,
    );

    getCard('Organization').focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('individual');
    expect(getCard('Individual')).toHaveFocus();
  });

  it(
    'arrow-key navigation always selects the non-focused option and moves focus to it',
    { timeout: 30000 },
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom<AccountType | null>(
            'individual',
            'organization',
            null,
          ),
          fc.constantFrom(...['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'] as const),
          fc.constantFrom(...LABELS),
          fc.array(
            fc.constantFrom(...['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'] as const),
            { maxLength: 8 },
          ),
          async (initialValue, firstKey, focusedLabel, restKeys) => {
            const order: AccountType[] = [];
            const { unmount } = render(
              <AccountTypeSelector
                value={initialValue}
                onChange={(t) => order.push(t)}
              />,
            );

            const user = userEvent.setup();
            const focused = getCard(focusedLabel);
            focused.focus();
            await user.keyboard(`{${firstKey}}`);

            const otherLabel =
              focusedLabel === 'Individual' ? 'Organization' : 'Individual';
            const otherType = TYPES.find(
              (t) =>
                t ===
                (otherLabel === 'Individual' ? 'individual' : 'organization'),
            )!;
            expect(order[order.length - 1]).toBe(otherType);
            expect(getCard(otherLabel)).toHaveFocus();

            for (const [i, key] of restKeys.entries()) {
              // Focus alternates between the two cards on every arrow press.
              // After the first key press focus is on otherLabel.
              const currentLabel =
                i % 2 === 0 ? otherLabel : focusedLabel;
              const nextLabel =
                currentLabel === 'Individual' ? 'Organization' : 'Individual';
              const nextType =
                nextLabel === 'Individual' ? 'individual' : 'organization';
              await user.keyboard(`{${key}}`);
              expect(order[order.length - 1]).toBe(nextType);
              expect(getCard(nextLabel)).toHaveFocus();
            }

            unmount();
          },
        ),
        { numRuns: 25 },
      );
    },
  );
});
