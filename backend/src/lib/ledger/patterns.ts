// Value formats enforced by engine/statement.go and engine/units.go.
export const RULE_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;
export const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/;
export const CURRENCY = /^[A-Z]{3}$/;
export const DIGEST_HEX = /^[0-9a-f]{64}$/;

export const isRuleCode = (value: string) => RULE_CODE.test(value);
export const isReference = (value: string) => REFERENCE.test(value);
export const isCurrency = (value: string) => CURRENCY.test(value);
export const isDigestHex = (value: string) => DIGEST_HEX.test(value);
