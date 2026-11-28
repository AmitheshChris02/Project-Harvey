package contract

import (
	"encoding/json"
	"errors"
	"slices"
	"time"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"trustedasset/authz"
	"trustedasset/engine"
	"trustedasset/events"
	"trustedasset/keys"
	"trustedasset/model"
)

const gstIRNNamespace = "GST_IRN"
const registrationProofKey = "registrationProof"

type AssetContract struct{ contractapi.Contract }

func (c *AssetContract) RegisterAsset(ctx Context, req model.RegisterAssetRequest) (*model.WriteResult, error) {
	caller, err := authz.Caller(ctx)
	if err != nil {
		return nil, err
	}
	originator, err := readControl[model.Participant](ctx, "PART", req.OriginatorOrgID)
	if err != nil {
		return nil, err
	}
	if originator == nil || !originator.Admitted || (originator.RegistrarIdentity != caller && !slices.Contains(originator.AdditionalRelays, caller)) {
		return nil, errors.New("ERR_UNAUTHORIZED")
	}
	receipt, receiptKey, err := receiptFor(ctx, caller, req.OperationID)
	if err != nil {
		return nil, err
	}
	digest, err := requestDigest(req)
	if err != nil {
		return nil, err
	}
	if receipt != nil {
		if receipt.RequestDigest != digest {
			return nil, errors.New("ERR_OPERATION_CONFLICT")
		}
		return &receipt.Result, nil
	}
	definition, err := readControl[model.Definition](ctx, "DEFACTIVE", req.AssetTypeCode)
	if err != nil {
		return nil, err
	}
	if definition == nil || definition.Version != req.DefinitionVersion || definition.EvidenceFormat != req.SourceEvidence.Format {
		return nil, errors.New("ERR_INACTIVE_DEFINITION")
	}
	proof, err := readRegistrationProof(ctx)
	if err != nil {
		return nil, err
	}
	supplierKey, err := readControl[model.SigningKey](ctx, "SIGNERKEY", proof.SupplierApproval.KeyID)
	if err != nil {
		return nil, err
	}
	issuerKey, err := readControl[model.SigningKey](ctx, "ISSUERKEY", req.SourceEvidence.KeyID)
	if err != nil {
		return nil, err
	}
	if supplierKey == nil || issuerKey == nil {
		return nil, errors.New("ERR_UNTRUSTED_KEY")
	}
	statement, err := registrationStatement(ctx, req, proof, *supplierKey, *issuerKey, *originator, *definition)
	if err != nil {
		return nil, err
	}
	initialState := model.AssetStateAwaitingPayerAcknowledgement
	if definition.Workflow != nil && !definition.Workflow.RequirePayerAcknowledgement {
		initialState = model.AwaitingCustodian
	}

	timestamp, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return nil, err
	}
	if err := timestamp.CheckValid(); err != nil {
		return nil, err
	}
	asset := model.Asset{
		AssetID: req.AssetID, AssetTypeCode: req.AssetTypeCode,
		DefinitionVersion: req.DefinitionVersion, SubmissionVersionID: req.SubmissionVersionID,
		OriginatorOrgID: req.OriginatorOrgID, CounterpartyOrgID: req.CounterpartyOrgID,
		ClaimFingerprint: req.ClaimFingerprint, DocumentHash: req.DocumentHash, AttributesHash: req.AttributesHash,
		FaceValueMinor: req.FaceValueMinor, Currency: req.Currency, IssueDate: req.IssueDate, MaturityDate: req.MaturityDate,
		SourceEvidence: req.SourceEvidence, State: initialState,
		ClaimNamespace: statement.ClaimNamespace, VerifiedReference: statement.VerifiedReference,
		FixedUnits: statement.FixedUnits, IssueUnitPriceMinor: statement.IssueUnitPriceMinor,
		LedgerVersion: "1", CreatedBy: caller, CreatedAtTx: timestamp.AsTime().Format(time.RFC3339Nano),
	}
	asset.Schedule = statement.Schedule
	if asset.Schedule != nil {
		if err := engine.ValidateSchedule(*asset.Schedule, asset); err != nil {
			return nil, err
		}
		if _, err := admittedParticipant(ctx, asset.Schedule.AgentID); err != nil {
			return nil, err
		}
	}
	result := model.WriteResult{
		OperationID: req.OperationID, AssetID: asset.AssetID, LedgerVersion: asset.LedgerVersion,
		State: asset.State, RecordID: asset.AssetID,
	}
	receipt = &model.RegistrationReceipt{RequestDigest: digest, Result: result}
	if err := writeRegistration(ctx, asset, receiptKey, *receipt); err != nil {
		return nil, err
	}
	if err := events.EmitAssetRegistered(ctx.GetStub(), result); err != nil {
		return nil, err
	}
	return &result, nil
}

func readRegistrationProof(ctx Context) (model.RegistrationProof, error) {
	var proof model.RegistrationProof
	transient, err := ctx.GetStub().GetTransient()
	if err != nil {
		return proof, err
	}
	raw := transient[registrationProofKey]
	if len(raw) == 0 || len(raw) > 256*1024 {
		return proof, errors.New("ERR_INVALID_REGISTRATION_PROOF")
	}
	err = json.Unmarshal(raw, &proof)
	return proof, err
}

func writeRegistration(ctx Context, asset model.Asset, receiptKey string, receipt model.RegistrationReceipt) error {
	stub := ctx.GetStub()
	assetKey, err := keys.Asset(stub, asset.AssetID)
	if err != nil {
		return err
	}
	reference, err := resolveClaim(ctx, model.ClaimReference{Namespace: asset.ClaimNamespace, Reference: asset.VerifiedReference})
	if err != nil {
		return err
	}
	referenceKey, err := keys.ExternalReference(stub, reference.Namespace, reference.Reference)
	if err != nil {
		return err
	}
	type ledgerRecord struct {
		key      string
		conflict string
		value    any
	}
	records := []ledgerRecord{
		{assetKey, "ERR_ASSET_EXISTS", asset},
		{referenceKey, "ERR_DUPLICATE_REFERENCE", asset.AssetID},
	}
	// Both wire formats index legacy GST claims under the original keys, even
	// when a new definition gives the asset a different type label.
	if asset.ClaimNamespace == gstIRNNamespace {
		claimKey, err := keys.Claim(stub, "INVOICE", asset.ClaimFingerprint)
		if err != nil {
			return err
		}
		records[1].conflict = "ERR_DUPLICATE_IRN"
		records = append(records[:1], ledgerRecord{claimKey, "ERR_DUPLICATE_CLAIM", asset.AssetID}, records[1])
	}

	for _, record := range records {
		existing, err := stub.GetState(record.key)
		if err != nil {
			return err
		}
		if existing != nil {
			return errors.New(record.conflict)
		}
	}
	for _, record := range records {
		if err := write(ctx, record.key, record.value); err != nil {
			return err
		}
	}
	return write(ctx, receiptKey, receipt)
}
