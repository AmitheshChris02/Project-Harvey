package engine

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"strings"
	"testing"

	"trustedasset/model"
)

func TestVerifyRegistration(t *testing.T) {
	marshal := func(value any) []byte {
		t.Helper()
		raw, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	b64 := base64.StdEncoding.EncodeToString
	key := func(id, owner, seed string) (model.SigningKey, ed25519.PrivateKey) {
		private := ed25519.NewKeyFromSeed([]byte(strings.Repeat(seed, ed25519.SeedSize)))
		return model.SigningKey{ID: id, OwnerID: owner, PublicKeyBase64: b64(private.Public().(ed25519.PublicKey))}, private
	}
	sign := func(domain string, payload []byte, private ed25519.PrivateKey) string {
		return b64(ed25519.Sign(private, append([]byte(domain+"\x00"), payload...)))
	}
	supplier, supplierPrivate := key("supplier-key", "steelco", "s")
	issuer, issuerPrivate := key("issuer-key", "demo-issuer", "i")
	originator := model.Participant{ID: "steelco", GSTIN: "27ABCDE1234F1Z5"}
	payer := model.Participant{ID: "tata", GSTIN: "27WXYZA1234F1Z5"}
	attrs := model.InvoiceAttributes{
		SupplierGSTIN: originator.GSTIN, BuyerGSTIN: payer.GSTIN, FinancialYear: "2026-27",
		DocumentType: "INV", DocumentNumber: "INV-143", FaceValueMinor: "725000000",
		Currency: "INR", IssueDate: "2026-10-01", MaturityDate: "2026-12-28",
	}
	request := model.RegisterAssetRequest{
		OperationID: "op-1", AssetID: "asset-143", AssetTypeCode: "INVOICE", DefinitionVersion: 1,
		SubmissionVersionID: "version-1", OriginatorOrgID: originator.ID, CounterpartyOrgID: payer.ID,
		ClaimFingerprint: Digest([]byte(strings.Join([]string{"harvey.invoice.claim.v1", originator.GSTIN, "2026-27", "INV", "INV-143"}, "\x00"))),
		DocumentHash:     Digest([]byte("fixture pdf")), AttributesHash: Digest(marshal(attrs)),
		FaceValueMinor: attrs.FaceValueMinor, Currency: attrs.Currency, IssueDate: attrs.IssueDate, MaturityDate: attrs.MaturityDate,
	}
	approval := marshal(model.SignedSubmission{ChannelID: "harvey-assets", Request: request, Attributes: attrs})
	irn := Digest([]byte("fixture IRN"))
	source := marshal(model.InvoiceEvidence{IRN: irn, Attributes: attrs})
	envelope := marshal(model.SignedInvoiceEvidence{
		PayloadBase64: b64(source), SignatureBase64: sign("harvey.invoice-evidence.v1", source, issuerPrivate),
	})
	request.SourceEvidence = model.EvidenceReference{IssuerID: issuer.OwnerID, KeyID: issuer.ID, Format: InvoiceEvidenceFormat, Hash: Digest(envelope)}
	proof := model.RegistrationProof{
		SupplierApproval:       model.Signature{KeyID: supplier.ID, SignatureBase64: sign("harvey.register-asset.v1", approval, supplierPrivate)},
		SignedSubmissionBase64: b64(approval), IssuerSignedEvidenceBase64: b64(envelope),
	}
	amount, gotIRN, err := VerifyRegistration(request, proof, supplier, issuer, originator, payer, "harvey-assets")
	if err != nil || amount != 725000000 || gotIRN != irn {
		t.Fatalf("valid registration: got %d, %q, %v", amount, gotIRN, err)
	}
	cases := []struct {
		name   string
		mutate func(*model.RegisterAssetRequest, *model.RegistrationProof, *model.SigningKey)
	}{
		{"altered PDF", func(req *model.RegisterAssetRequest, _ *model.RegistrationProof, _ *model.SigningKey) {
			req.DocumentHash = Digest([]byte("different PDF"))
		}},
		{"altered source evidence", func(_ *model.RegisterAssetRequest, p *model.RegistrationProof, _ *model.SigningKey) {
			p.IssuerSignedEvidenceBase64 = b64([]byte("{}"))
		}},
		{"revoked issuer", func(_ *model.RegisterAssetRequest, _ *model.RegistrationProof, key *model.SigningKey) {
			key.Revoked = true
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req, p, k := request, proof, issuer
			tc.mutate(&req, &p, &k)
			if _, _, err := VerifyRegistration(req, p, supplier, k, originator, payer, "harvey-assets"); err == nil {
				t.Fatal("invalid registration accepted")
			}
		})
	}
}
