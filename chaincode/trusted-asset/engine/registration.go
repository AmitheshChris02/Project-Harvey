package engine

import (
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"time"

	"trustedasset/model"
)

var gstinPattern = regexp.MustCompile("^[0-9A-Z]{15}$")
var invoiceNumberPattern = regexp.MustCompile("^[0-9A-Z/-]{1,16}$")

func VerifyRegistration(req model.RegisterAssetRequest, proof model.RegistrationProof, supplier, issuer model.SigningKey, originator, payer model.Participant, channel string) (int64, string, error) {
	if supplier.OwnerID != originator.ID || supplier.ID != proof.SupplierApproval.KeyID ||
		issuer.OwnerID != req.SourceEvidence.IssuerID || issuer.ID != req.SourceEvidence.KeyID {
		return 0, "", errors.New("ERR_UNTRUSTED_KEY")
	}
	signedBytes, err := base64.StdEncoding.DecodeString(proof.SignedSubmissionBase64)
	if err != nil {
		return 0, "", err
	}
	if err := VerifySignature("harvey.register-asset.v1", signedBytes, proof.SupplierApproval.SignatureBase64, supplier); err != nil {
		return 0, "", err
	}
	var signed model.SignedSubmission
	if err := DecodeCanonical(signedBytes, &signed); err != nil {
		return 0, "", err
	}
	// The supplier approves the submission before the source evidence arrives.
	submitted := req
	submitted.SourceEvidence = model.EvidenceReference{}
	if signed.ChannelID != channel || signed.Request != submitted || req.SubmissionVersionID == "" {
		return 0, "", errors.New("ERR_SUBMISSION_MISMATCH")
	}

	raw, err := base64.StdEncoding.DecodeString(proof.IssuerSignedEvidenceBase64)
	if err != nil || Digest(raw) != req.SourceEvidence.Hash || req.SourceEvidence.Format != InvoiceEvidenceFormat {
		return 0, "", errors.New("ERR_EVIDENCE_MISMATCH")
	}
	evidence, err := VerifySource(raw, issuer)
	if err != nil {
		return 0, "", err
	}
	attrs := signed.Attributes
	encoded, err := json.Marshal(attrs)
	if err != nil {
		return 0, "", err
	}
	if attrs != evidence.Attributes || Digest(encoded) != req.AttributesHash ||
		attrs.SupplierGSTIN != originator.GSTIN || attrs.BuyerGSTIN != payer.GSTIN ||
		attrs.FaceValueMinor != req.FaceValueMinor || attrs.Currency != req.Currency ||
		attrs.IssueDate != req.IssueDate || attrs.MaturityDate != req.MaturityDate {
		return 0, "", errors.New("ERR_ATTRIBUTES_MISMATCH")
	}

	amount, err := strconv.ParseInt(req.FaceValueMinor, 10, 64)
	issue, issueErr := time.Parse(time.DateOnly, req.IssueDate)
	maturity, maturityErr := time.Parse(time.DateOnly, req.MaturityDate)
	if err != nil || amount <= 0 || strconv.FormatInt(amount, 10) != req.FaceValueMinor ||
		issueErr != nil || maturityErr != nil || maturity.Before(issue) || req.Currency != "INR" ||
		!IsDigest(req.DocumentHash) || !IsDigest(evidence.IRN) || !gstinPattern.MatchString(attrs.SupplierGSTIN) ||
		!gstinPattern.MatchString(attrs.BuyerGSTIN) || !invoiceNumberPattern.MatchString(attrs.DocumentNumber) ||
		attrs.DocumentType != "INV" || attrs.FinancialYear != financialYear(issue) {
		return 0, "", errors.New("ERR_INVALID_INVOICE")
	}

	fingerprintInput := strings.Join([]string{"harvey.invoice.claim.v1", attrs.SupplierGSTIN, attrs.FinancialYear, attrs.DocumentType, attrs.DocumentNumber}, "\x00")
	if Digest([]byte(fingerprintInput)) != req.ClaimFingerprint {
		return 0, "", errors.New("ERR_FINGERPRINT_MISMATCH")
	}
	return amount, evidence.IRN, nil
}

func IsDigest(value string) bool {
	decoded, err := hex.DecodeString(value)
	return err == nil && len(decoded) == 32 && hex.EncodeToString(decoded) == value
}

func financialYear(date time.Time) string {
	year := date.Year()
	if date.Month() < time.April {
		year--
	}
	return strconv.Itoa(year) + "-" + strconv.Itoa((year+1)%100 + 100)[1:]
}
