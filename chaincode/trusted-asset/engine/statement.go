package engine

import (
	"encoding/base64"
	"errors"
	"regexp"
	"time"

	"trustedasset/model"
)

const RailEvidenceFormat = "HARVEY_RAIL_STATEMENT_V1"
const RailStatementDomain = "harvey.rail-statement.v1"
const RailOriginatorDomain = "harvey.rail-originator.v1"

var identifierPattern = regexp.MustCompile("^[A-Z][A-Z0-9_]{0,63}$")
var referencePattern = regexp.MustCompile("^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$")
var currencyPattern = regexp.MustCompile("^[A-Z]{3}$")

func IsClaimReference(value string) bool { return referencePattern.MatchString(value) }

func IsRuleCode(value string) bool { return identifierPattern.MatchString(value) }

func VerifyStatement(req model.RegisterAssetRequest, proof model.RegistrationProof, supplier, issuer model.SigningKey, definition model.Definition, channel string) (model.RegistrationStatement, error) {
	var statement model.RegistrationStatement
	if supplier.ID != proof.SupplierApproval.KeyID || supplier.OwnerID != req.OriginatorOrgID ||
		issuer.ID != definition.IssuerKeyID || issuer.ID != req.SourceEvidence.KeyID || issuer.OwnerID != req.SourceEvidence.IssuerID {
		return statement, errors.New("ERR_UNTRUSTED_KEY")
	}
	raw, err := base64.StdEncoding.DecodeString(proof.IssuerSignedEvidenceBase64)
	if err != nil || Digest(raw) != req.SourceEvidence.Hash {
		return statement, errors.New("ERR_EVIDENCE_MISMATCH")
	}
	var envelope model.SignedEvidenceEnvelope
	if err := DecodeCanonical(raw, &envelope); err != nil {
		return statement, err
	}
	payload, err := base64.StdEncoding.DecodeString(envelope.PayloadBase64)
	if err != nil {
		return statement, err
	}
	if err := VerifySignature(RailStatementDomain, payload, envelope.SignatureBase64, issuer); err != nil {
		return statement, err
	}
	originatorPayload, err := base64.StdEncoding.DecodeString(proof.SignedSubmissionBase64)
	if err != nil || envelope.PayloadBase64 != base64.StdEncoding.EncodeToString(originatorPayload) {
		return statement, errors.New("ERR_SUBMISSION_MISMATCH")
	}
	if err := VerifySignature(RailOriginatorDomain, payload, proof.SupplierApproval.SignatureBase64, supplier); err != nil {
		return statement, err
	}
	if err := DecodeCanonical(payload, &statement); err != nil {
		return statement, err
	}
	expected := req
	expected.SourceEvidence.Hash = ""
	if statement.ChannelID != channel || statement.Request != expected ||
		statement.ClaimNamespace != definition.ClaimNamespace || !referencePattern.MatchString(statement.VerifiedReference) {
		return statement, errors.New("ERR_STATEMENT_MISMATCH")
	}
	issue, issueErr := time.Parse(time.DateOnly, req.IssueDate)
	maturity, maturityErr := time.Parse(time.DateOnly, req.MaturityDate)
	if _, err := ParseQuantity(req.FaceValueMinor, 1); err != nil || issueErr != nil || maturityErr != nil ||
		maturity.Before(issue) || !currencyPattern.MatchString(req.Currency) || !IsDigest(req.DocumentHash) ||
		!IsDigest(req.AttributesHash) || !IsDigest(req.ClaimFingerprint) || req.SubmissionVersionID == "" {
		return statement, errors.New("ERR_INVALID_STATEMENT")
	}
	if err := validateStatementUnits(statement, *definition.Workflow); err != nil {
		return statement, err
	}
	return statement, nil
}

func validateStatementUnits(statement model.RegistrationStatement, workflow model.Workflow) error {
	if workflow.UnitSupplyRule == model.SupplyAtOffering {
		if statement.FixedUnits != "" || statement.IssueUnitPriceMinor != "" {
			return errors.New("ERR_UNEXPECTED_FIXED_TERMS")
		}
		return nil
	}
	units, err := ParseQuantity(statement.FixedUnits, 1)
	minimum, minErr := ParseQuantity(workflow.MinUnits, 1)
	maximum, maxErr := ParseQuantity(workflow.MaxUnits, 1)
	if err != nil || minErr != nil || maxErr != nil || units < minimum || units > maximum {
		return errors.New("ERR_INVALID_SUPPLY")
	}
	if _, err := ExactUnitAmount(statement.Request.FaceValueMinor, units); err != nil {
		return err
	}
	if _, err := ParseQuantity(statement.IssueUnitPriceMinor, 1); err != nil {
		return err
	}
	return nil
}
