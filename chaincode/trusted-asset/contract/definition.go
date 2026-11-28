package contract

import (
	"errors"
	"strconv"

	"trustedasset/engine"
	"trustedasset/model"
)

func validateDefinition(ctx Context, definition model.Definition) error {
	workflow := definition.Workflow
	switch definition.EvidenceFormat {
	case engine.InvoiceEvidenceFormat:
		if definition.TypeCode != "INVOICE" || definition.ClaimNamespace != "" || definition.IssuerKeyID != "" ||
			(workflow != nil && (!workflow.RequirePayerAcknowledgement || workflow.ValuationKeyID == "" ||
				workflow.UnitSupplyRule != model.SupplyAtOffering)) {
			return errors.New("ERR_UNSUPPORTED_DEFINITION")
		}
		if workflow == nil {
			return nil
		}
	case engine.RailEvidenceFormat:
		if workflow == nil || !engine.IsRuleCode(definition.ClaimNamespace) || definition.IssuerKeyID == "" {
			return errors.New("ERR_UNSUPPORTED_DEFINITION")
		}
		key, err := readControl[model.SigningKey](ctx, "ISSUERKEY", definition.IssuerKeyID)
		if err != nil {
			return err
		}
		if key == nil || key.Revoked {
			return errors.New("ERR_UNTRUSTED_KEY")
		}
	default:
		return errors.New("ERR_UNSUPPORTED_DEFINITION")
	}
	minimum, minErr := engine.ParseQuantity(workflow.MinUnits, 1)
	maximum, maxErr := engine.ParseQuantity(workflow.MaxUnits, 1)
	if minErr != nil || maxErr != nil || minimum > maximum || workflow.CustodianOrgID == "" ||
		workflow.CustodianKeyID == "" ||
		(workflow.UnitSupplyRule != model.SupplyAtOffering && workflow.UnitSupplyRule != model.SupplyAtRegistration) ||
		(workflow.UnitSupplyRule == model.SupplyAtOffering && workflow.ValuationKeyID == "") {
		return errors.New("ERR_UNSUPPORTED_WORKFLOW")
	}
	if _, err := admittedParticipant(ctx, workflow.CustodianOrgID); err != nil {
		return err
	}
	if _, err := participantKey(ctx, workflow.CustodianOrgID, workflow.CustodianKeyID); err != nil {
		return err
	}
	if workflow.ValuationKeyID != "" {
		_, err := participantKey(ctx, workflow.CustodianOrgID, workflow.ValuationKeyID)
		return err
	}
	return nil
}

func pinDefinition(ctx Context, definition model.Definition) error {
	if definition.Workflow == nil {
		return nil
	}
	key, err := controlKey(ctx, "DEFVERSION", definition.TypeCode, strconv.Itoa(definition.Version))
	if err != nil {
		return err
	}
	pinned, err := read[model.Definition](ctx, key)
	if err != nil {
		return err
	}
	if pinned != nil {
		return errors.New("ERR_DEFINITION_VERSION")
	}
	return write(ctx, key, definition)
}

func admittedParticipant(ctx Context, id string) (*model.Participant, error) {
	participant, err := readControl[model.Participant](ctx, "PART", id)
	if err != nil {
		return nil, err
	}
	if participant == nil || !participant.Admitted {
		return nil, errors.New("ERR_UNADMITTED_PARTICIPANT")
	}
	return participant, nil
}

func participantKey(ctx Context, ownerID, keyID string) (*model.SigningKey, error) {
	key, err := readControl[model.SigningKey](ctx, "SIGNERKEY", keyID)
	if err != nil {
		return nil, err
	}
	if key == nil || key.Revoked || key.OwnerID != ownerID {
		return nil, errors.New("ERR_UNTRUSTED_KEY")
	}
	return key, nil
}

func requireInstitution(ctx Context, id string) error {
	participant, err := admittedParticipant(ctx, id)
	if err != nil {
		return err
	}
	if !participant.FinancialInstitution {
		return errors.New("ERR_INSTITUTION_REQUIRED")
	}
	return nil
}
