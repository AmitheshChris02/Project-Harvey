package contract

import (
	"errors"

	"trustedasset/engine"
	"trustedasset/keys"
	"trustedasset/model"
)

// LinkClaimAlias attaches a verified alternate reference to a canonical claim.
// Link references before registering the alias. A canonical reference can
// already have a registered asset, including a legacy invoice.
func (c *GovernanceContract) LinkClaimAlias(ctx Context, alias, canonical model.ClaimReference) error {
	if err := requireGovernance(ctx); err != nil {
		return err
	}
	if alias == canonical || !validClaimReference(alias) || !validClaimReference(canonical) || alias.Namespace == gstIRNNamespace {
		return errors.New("ERR_INVALID_CLAIM_ALIAS")
	}
	existing, err := linkedClaim(ctx, alias)
	if err != nil {
		return err
	}
	target, err := linkedClaim(ctx, canonical)
	if err != nil {
		return err
	}
	parent, err := readControl[bool](ctx, "CLAIMTARGET", alias.Namespace, alias.Reference)
	if err != nil {
		return err
	}
	aliasIndex, err := keys.ExternalReference(ctx.GetStub(), alias.Namespace, alias.Reference)
	if err != nil {
		return err
	}
	registered, err := read[string](ctx, aliasIndex)
	if err != nil {
		return err
	}
	if existing != nil || target != nil || parent != nil || registered != nil {
		return errors.New("ERR_CLAIM_ALIAS_CONFLICT")
	}
	aliasKey, err := controlKey(ctx, "CLAIMALIAS", alias.Namespace, alias.Reference)
	if err != nil {
		return err
	}
	targetKey, err := controlKey(ctx, "CLAIMTARGET", canonical.Namespace, canonical.Reference)
	if err != nil {
		return err
	}
	if err := write(ctx, aliasKey, canonical); err != nil {
		return err
	}
	return write(ctx, targetKey, true)
}

func validClaimReference(ref model.ClaimReference) bool {
	return engine.IsRuleCode(ref.Namespace) && engine.IsClaimReference(ref.Reference) &&
		(ref.Namespace != gstIRNNamespace || engine.IsDigest(ref.Reference))
}

func linkedClaim(ctx Context, ref model.ClaimReference) (*model.ClaimReference, error) {
	return readControl[model.ClaimReference](ctx, "CLAIMALIAS", ref.Namespace, ref.Reference)
}

func resolveClaim(ctx Context, reference model.ClaimReference) (model.ClaimReference, error) {
	canonical, err := linkedClaim(ctx, reference)
	if err != nil {
		return model.ClaimReference{}, err
	}
	if canonical != nil {
		return *canonical, nil
	}
	return reference, nil
}
