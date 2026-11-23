package contract

import (
	"errors"
	"strings"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"trustedasset/authz"
	"trustedasset/engine"
	"trustedasset/model"
)

type GovernanceContract struct {
	contractapi.Contract
	deploymentIdentity string
}

func NewGovernanceContract(deploymentIdentity string) *GovernanceContract {
	return &GovernanceContract{deploymentIdentity: deploymentIdentity}
}

func (c *GovernanceContract) BootstrapGovernance(ctx Context) error {
	caller, err := authz.Caller(ctx)
	if err != nil {
		return err
	}
	if caller != c.deploymentIdentity || caller == "" {
		return errors.New("ERR_UNAUTHORIZED")
	}
	current, err := readControl[string](ctx, "GOV", "admin")
	if err != nil {
		return err
	}
	if current != nil {
		return errors.New("ERR_ALREADY_BOOTSTRAPPED")
	}
	key, err := controlKey(ctx, "GOV", "admin")
	if err != nil {
		return err
	}
	return write(ctx, key, caller)
}

func requireGovernance(ctx Context) error {
	caller, err := authz.Caller(ctx)
	if err != nil {
		return err
	}
	admin, err := readControl[string](ctx, "GOV", "admin")
	if err != nil {
		return err
	}
	if admin == nil || *admin != caller {
		return errors.New("ERR_UNAUTHORIZED")
	}
	return nil
}

func (c *GovernanceContract) UpsertParticipant(ctx Context, value model.Participant) error {
	if err := requireGovernance(ctx); err != nil {
		return err
	}
	if value.GSTIN == "" || value.GSTIN != strings.ToUpper(value.GSTIN) || value.RegistrarIdentity == "" {
		return errors.New("ERR_INVALID_PARTICIPANT")
	}
	key, err := controlKey(ctx, "PART", value.ID)
	if err != nil {
		return err
	}
	return write(ctx, key, value)
}

func (c *GovernanceContract) ActivateDefinition(ctx Context, value model.Definition) error {
	if err := requireGovernance(ctx); err != nil {
		return err
	}
	if value.TypeCode != "INVOICE" || value.Version <= 0 || value.EvidenceFormat != engine.InvoiceEvidenceFormat {
		return errors.New("ERR_UNSUPPORTED_DEFINITION")
	}
	key, err := controlKey(ctx, "DEFACTIVE", value.TypeCode)
	if err != nil {
		return err
	}
	current, err := read[model.Definition](ctx, key)
	if err != nil {
		return err
	}
	if current != nil && current.Version >= value.Version {
		return errors.New("ERR_DEFINITION_VERSION")
	}
	return write(ctx, key, value)
}

func (c *GovernanceContract) RegisterIssuerKey(ctx Context, req KeyRequest) error {
	return registerKey(ctx, "ISSUERKEY", req)
}

func (c *GovernanceContract) RevokeIssuerKey(ctx Context, keyID string) error {
	return revokeKey(ctx, "ISSUERKEY", keyID)
}
