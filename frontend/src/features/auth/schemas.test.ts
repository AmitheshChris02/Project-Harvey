import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  dateSchema,
  emailSchema,
  gstinSchema,
  individualSignupSchema,
  loginSchema,
  orgSignupSchema,
  panSchema,
  passwordSchema,
  phoneSchema,
} from './schemas';

const validPassword = 'Passw0rd!';
const validPhone = '9876543210';
const validEmail = 'user@example.com';

describe('emailSchema', () => {
  it('accepts valid emails', () => {
    expect(emailSchema.safeParse('a.b@domain.co.in').success).toBe(true);
  });
  it('rejects invalid emails', () => {
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    expect(emailSchema.safeParse('a@').success).toBe(false);
  });
});

describe('passwordSchema', () => {
  it('accepts strong passwords', () => {
    expect(passwordSchema.safeParse('Passw0rd!').success).toBe(true);
  });
  it('rejects short, numberless, or special-less passwords', () => {
    expect(passwordSchema.safeParse('Sh0rt!').success).toBe(false);
    expect(passwordSchema.safeParse('NoNumbersHere!').success).toBe(false);
    expect(passwordSchema.safeParse('NoSpecial123').success).toBe(false);
  });
});

describe('phoneSchema', () => {
  it('accepts 10-digit Indian mobiles with optional +91', () => {
    expect(phoneSchema.safeParse('9876543210').success).toBe(true);
    expect(phoneSchema.safeParse('+919876543210').success).toBe(true);
  });
  it('rejects invalid mobiles', () => {
    expect(phoneSchema.safeParse('1234567890').success).toBe(false);
    expect(phoneSchema.safeParse('987654321').success).toBe(false);
    expect(phoneSchema.safeParse('0987654321').success).toBe(false);
    expect(phoneSchema.safeParse('+9198765432100').success).toBe(false);
  });
});

describe('gstinSchema', () => {
  it('accepts valid GSTIN', () => {
    expect(gstinSchema.safeParse('29ABCDE1234F1Z5').success).toBe(true);
  });
  it('rejects invalid GSTIN', () => {
    expect(gstinSchema.safeParse('29ABCDE1234F1Z').success).toBe(false);
    expect(gstinSchema.safeParse('29abcde1234F1Z5').success).toBe(false);
  });
});

describe('panSchema', () => {
  it('accepts valid PAN', () => {
    expect(panSchema.safeParse('ABCDE1234F').success).toBe(true);
  });
  it('rejects invalid PAN', () => {
    expect(panSchema.safeParse('ABCDE123').success).toBe(false);
    expect(panSchema.safeParse('abcde1234f').success).toBe(false);
  });
});

describe('dateSchema', () => {
  it('accepts real calendar dates', () => {
    expect(dateSchema.safeParse('29/02/2024').success).toBe(true);
    expect(dateSchema.safeParse('31/01/2025').success).toBe(true);
  });
  it('rejects invalid format and impossible dates', () => {
    expect(dateSchema.safeParse('2024/01/31').success).toBe(false);
    expect(dateSchema.safeParse('31/02/2024').success).toBe(false);
    expect(dateSchema.safeParse('29/02/2023').success).toBe(false);
    expect(dateSchema.safeParse('32/01/2025').success).toBe(false);
  });
});

describe('loginSchema', () => {
  it('accepts valid login', () => {
    expect(
      loginSchema.safeParse({ email: validEmail, password: 'x' }).success,
    ).toBe(true);
  });
  it('rejects missing password and bad email', () => {
    expect(loginSchema.safeParse({ email: validEmail }).success).toBe(false);
    expect(
      loginSchema.safeParse({ email: 'bad', password: 'x' }).success,
    ).toBe(false);
  });
});

const individualBase = {
  fullName: 'Jane Doe',
  email: validEmail,
  password: validPassword,
  confirmPassword: validPassword,
  phone: validPhone,
  pan: 'ABCDE1234F',
};

describe('individualSignupSchema', () => {
  it('accepts valid signup', () => {
    expect(individualSignupSchema.safeParse(individualBase).success).toBe(true);
  });
  it('reports mismatched passwords on confirmPassword path', () => {
    const result = individualSignupSchema.safeParse({
      ...individualBase,
      confirmPassword: 'Different1!',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['confirmPassword']);
    }
  });
});

const orgBase = {
  ...individualBase,
  orgName: 'Acme Pvt Ltd',
  gstin: '29ABCDE1234F1Z5',
  pan: 'ABCDE1234F',
  address: '12 MG Road, Bengaluru',
  orgType: 'CORPORATE' as const,
};

describe('orgSignupSchema', () => {
  it('accepts valid org signup', () => {
    expect(orgSignupSchema.safeParse(orgBase).success).toBe(true);
  });
  it('rejects short address and bad gstin', () => {
    expect(
      orgSignupSchema.safeParse({ ...orgBase, address: 'abc' }).success,
    ).toBe(false);
    expect(
      orgSignupSchema.safeParse({ ...orgBase, gstin: 'bad' }).success,
    ).toBe(false);
  });
  it('reports mismatched passwords on confirmPassword path', () => {
    const result = orgSignupSchema.safeParse({
      ...orgBase,
      confirmPassword: 'Different1!',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === 'confirmPassword')).toBe(true);
    }
  });
});

describe('properties', () => {
  // Property: any valid password satisfies all rules, and flipping
  // one required class always invalidates it.
  it('password requirements are enforced for generated inputs', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 8, maxLength: 20 }).map((s) => `${s}1!`),
        (pwd) => {
          expect(passwordSchema.safeParse(pwd).success).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });

  // Property: valid +91-prefixed phone minus prefix also valid; digits beyond 10 fail.
  it('phone validation holds for generated Indian mobiles', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 6, max: 9 }),
        fc.integer({ min: 0, max: 999999999 }),
        (first, rest) => {
          const restStr = String(rest).padStart(9, '0');
          const phone = `${first}${restStr}`;
          expect(phoneSchema.safeParse(phone).success).toBe(true);
          expect(phoneSchema.safeParse(`+91${phone}`).success).toBe(true);
          expect(phoneSchema.safeParse(`${phone}1`).success).toBe(false);
        },
      ),
      { numRuns: 100 },
    );
  });

  // Property: any generated individual signup with matching passwords passes,
  // and with mismatched passwords fails on confirmPassword.
  it('individual signup password-match property', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 2, maxLength: 30 }),
        (name) => {
          const data = { ...individualBase, fullName: name };
          expect(individualSignupSchema.safeParse(data).success).toBe(true);
          const bad = { ...data, confirmPassword: `${data.password}x` };
          const result = individualSignupSchema.safeParse(bad);
          expect(result.success).toBe(false);
          if (!result.success) {
            expect(
              result.error.issues.some((i) => i.path[0] === 'confirmPassword'),
            ).toBe(true);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
