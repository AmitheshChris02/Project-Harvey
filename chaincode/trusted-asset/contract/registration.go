package contract

import (
	"errors"

	"trustedasset/engine"
	"trustedasset/model"
)

func registrationStatement(ctx Context, req model.RegisterAssetRequest, proof model.RegistrationProof, supplier, issuer model.SigningKey, originator model.Participant, definition model.Definition) (model.RegistrationStatement, error) {
	channel := ctx.GetStub().GetChannelID()
	if definition.EvidenceFormat == engine.InvoiceEvidenceFormat {
		payer, err := admittedParticipant(ctx, req.CounterpartyOrgID)
		if err != nil {
			return model.RegistrationStatement{}, err
		}
		_, reference, err := engine.VerifyRegistration(req, proof, supplier, issuer, originator, *payer, channel)
		return model.RegistrationStatement{ClaimNamespace: gstIRNNamespace, VerifiedReference: reference}, err
	}

	if definition.Workflow == nil || definition.EvidenceFormat != engine.RailEvidenceFormat {
		return model.RegistrationStatement{}, errors.New("ERR_UNSUPPORTED_DEFINITION")
	}
	if definition.Workflow.RequirePayerAcknowledgement || req.CounterpartyOrgID != "" {
		if _, err := admittedParticipant(ctx, req.CounterpartyOrgID); err != nil {
			return model.RegistrationStatement{}, err
		}
	}
	statement, err := engine.VerifyStatement(req, proof, supplier, issuer, definition, channel)
	if err == nil && statement.ClaimNamespace == gstIRNNamespace && !engine.IsDigest(statement.VerifiedReference) {
		return model.RegistrationStatement{}, errors.New("ERR_INVALID_REFERENCE")
	}
	return statement, err
}
