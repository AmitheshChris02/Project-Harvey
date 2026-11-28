package contract

import (
	"errors"

	"trustedasset/engine"
	"trustedasset/model"
)

func registrationStatement(ctx Context, req model.RegisterAssetRequest, proof model.RegistrationProof, supplier, issuer model.SigningKey, definition model.Definition) (model.RegistrationStatement, error) {
	channel := ctx.GetStub().GetChannelID()
	if definition.Workflow == nil || definition.EvidenceFormat != engine.RailEvidenceFormat {
		return model.RegistrationStatement{}, errors.New("ERR_UNSUPPORTED_DEFINITION")
	}
	if definition.Workflow.RequirePayerAcknowledgement || req.CounterpartyOrgID != "" {
		if _, err := admittedParticipant(ctx, req.CounterpartyOrgID); err != nil {
			return model.RegistrationStatement{}, err
		}
	}
	return engine.VerifyStatement(req, proof, supplier, issuer, definition, channel)
}
