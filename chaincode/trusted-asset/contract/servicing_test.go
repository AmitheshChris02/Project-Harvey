package contract

import (
	"encoding/base64"
	"testing"

	"trustedasset/authz"
	"trustedasset/engine"
	"trustedasset/model"
)

type checkerIdentity struct{ railIdentity }

func (checkerIdentity) GetID() (string, error) { return "checker", nil }

// Exercise a pre-offering asset: coupons and final principal still belong to
// the originator. Testing a late coupon separately catches premature redemption.
func TestServicingCollectionsAndRedemption(t *testing.T) {
	f := newTradingFixture(t)
	q := QueryContract{}
	a, err := q.ReadAsset(&f.ctx, "asset")
	checkNoError(t, err)
	f.ctx.SetClientIdentity(checkerIdentity{})
	checker, err := authz.Caller(&f.ctx)
	checkNoError(t, err)
	f.ctx.SetClientIdentity(railIdentity{})
	maker, err := authz.Caller(&f.ctx)
	checkNoError(t, err)
	checkNoError(t, f.governance.UpsertParticipant(&f.ctx, model.Participant{ID: "simulator", Admitted: true, RegistrarIdentity: maker, AdditionalRelays: []string{checker}}))
	a.Schedule = &model.PaymentSchedule{AgentID: "simulator", PayerID: "owner", CollectionAccount: "collection-1",
		Payments: []model.PaymentTerms{{ID: "interest", Kind: "INTEREST", RecordDate: "2025-12-30", DueDate: "2025-12-31", AmountMinor: "100"},
			{ID: "final", Kind: "PRINCIPAL", RecordDate: "2026-01-01", DueDate: "2026-01-01", AmountMinor: a.FaceValueMinor}}}
	a.IssueDate = "2025-01-01"
	a.MaturityDate = "2026-01-01"
	checkNoError(t, engine.ValidateSchedule(*a.Schedule, *a))
	checkNoError(t, writeControl(&f.ctx, "ASSET", "asset", a))
	checkErrorContains(t, checkTradingCutoff(&f.ctx, a), "ERR_ASSET_MATURED")
	for _, term := range a.Schedule.Payments {
		id := model.PaymentID{AssetID: "asset", PaymentID: term.ID}
		snap, err := f.asset.TakeRecordDateSnapshot(&f.ctx, id)
		checkNoError(t, err)
		checkEqual(t, "owner", snap.Holders[0].HolderID)
		_, err = f.asset.MarkPaymentDue(&f.ctx, id)
		checkNoError(t, err)
		proof := func(ref, purpose, amount, digest string) ServicingProof {
			receipt := model.ServicingReceipt{PostedAt: "2026-01-01T00:00:00Z", PaymentID: id, ChannelID: f.stub.GetChannelID(), AgentID: "simulator", KeyID: "payment", Reference: term.ID + ref, Purpose: purpose, Account: "collection-1", PartyID: "owner", AmountMinor: amount, Currency: a.Currency, BatchDigest: digest}
			payload := f.encode(receipt)
			raw := f.encode(model.SignedEvidenceEnvelope{PayloadBase64: base64.StdEncoding.EncodeToString(payload), SignatureBase64: f.sign("payment", "harvey.servicing-receipt.v1", payload)})
			f.stub.transient["servicingReceipt"] = raw
			return ServicingProof{PaymentID: id, ProofHash: engine.Digest(raw)}
		}
		amount := term.AmountMinor
		if term.Kind == "INTEREST" {
			req := proof("partial", "COLLECTION", "40", "")
			p, err := f.asset.RecordPayerFunding(&f.ctx, req)
			checkNoError(t, err)
			checkEqual(t, "60", p.OutstandingMinor)
			_, err = f.asset.RecordPayerFunding(&f.ctx, req)
			checkNoError(t, err)
			_, err = f.asset.PreparePayoutBatch(&f.ctx, id)
			checkErrorContains(t, err, "NOT_DUE_OR_FUNDED")
			amount = "60"
		}
		_, err = f.asset.RecordPayerFunding(&f.ctx, proof("fund", "COLLECTION", amount, ""))
		checkNoError(t, err)
		batch, err := f.asset.PreparePayoutBatch(&f.ctx, id)
		checkNoError(t, err)
		_, err = f.asset.ApprovePayoutBatch(&f.ctx, id, batch.Digest)
		checkErrorContains(t, err, "INVALID_BATCH_APPROVAL")
		f.ctx.SetClientIdentity(checkerIdentity{})
		_, err = f.asset.ApprovePayoutBatch(&f.ctx, id, batch.Digest)
		checkNoError(t, err)
		f.ctx.SetClientIdentity(railIdentity{})
		_, err = f.asset.RecordPayoutStatus(&f.ctx, proof("paid", "PAID", term.AmountMinor, batch.Digest))
		checkNoError(t, err)
		_, err = f.asset.CloseScheduledPayment(&f.ctx, id)
		checkNoError(t, err)
		_, err = f.asset.RedeemAsset(&f.ctx, "asset")
		if term.Kind == "INTEREST" {
			checkErrorContains(t, err, "OPEN_OBLIGATION")
		} else {
			checkNoError(t, err)
		}
	}
}
