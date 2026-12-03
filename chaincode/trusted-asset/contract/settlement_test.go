package contract

import (
	"encoding/base64"
	"testing"

	"trustedasset/authz"
	"trustedasset/engine"
	"trustedasset/model"
)

func newTradingFixture(t *testing.T) *railFixture {
	f := newRailFixture(t)
	caller, err := authz.Caller(&f.ctx)
	checkNoError(t, err)
	for _, party := range []string{"asha", "ravi", "citi", "bank-b"} {
		checkNoError(t, f.governance.UpsertParticipant(&f.ctx, model.Participant{
			ID: party, Admitted: true, RegistrarIdentity: caller, FinancialInstitution: party == "citi" || party == "bank-b",
		}))
		f.enroll(party, party, false)
	}
	f.enroll("simulator", "payment", true)
	issuer, err := readControl[model.SigningKey](&f.ctx, "ISSUERKEY", "payment")
	checkNoError(t, err)
	checkNoError(t, f.governance.RegisterPaymentAttestor(&f.ctx, KeyRequest{Key: *issuer}))
	checkNoError(t, f.governance.ActivatePaymentProvider(&f.ctx, "payment"))

	workflow := &model.Workflow{CustodianOrgID: "custodian", CustodianKeyID: "custodian",
		UnitSupplyRule: model.SupplyAtRegistration, MinUnits: "1", MaxUnits: "1000"}
	checkNoError(t, f.governance.ActivateDefinition(&f.ctx, model.Definition{TypeCode: "PAYABLE", Version: 1,
		EvidenceFormat: engine.RailEvidenceFormat, ClaimNamespace: "PAYABLE", IssuerKeyID: "source", Workflow: workflow}))
	req := f.prepareRegistration("PAYABLE", "asset", "PAYABLE", "example-1", "1000")
	result, err := f.asset.RegisterAsset(&f.ctx, req)
	checkNoError(t, err)
	check := model.RecordVerificationRequest{AssetOperation: model.AssetOperation{OperationID: "check", AssetID: "asset",
		ExpectedLedgerVersion: result.LedgerVersion}, GateCode: "CUSTODIAN_VERIFICATION", Decision: "PASSED", DocumentHash: req.DocumentHash}
	f.approve("RecordVerification", "custodian", check)
	_, err = f.asset.RecordVerification(&f.ctx, check)
	checkNoError(t, err)
	return f
}

func (f *railFixture) tradeOp(id string) model.AssetOperation {
	query := QueryContract{}
	asset, err := query.ReadAsset(&f.ctx, "asset")
	checkNoError(f.t, err)
	return model.AssetOperation{AssetID: "asset", OperationID: id, ExpectedLedgerVersion: asset.LedgerVersion}
}

func (f *railFixture) openTradeOffer(mode, units, invitee string) {
	req := model.OpenOfferingRequest{AssetOperation: f.tradeOp("open-primary"), OfferingID: "primary",
		Mode: mode, TotalUnits: "1000", OfferedUnits: units, InviteeID: invitee, ClosesAt: "2026-06-01T00:00:00Z"}
	f.approve("OpenOffering", "owner", req)
	_, err := f.asset.OpenOffering(&f.ctx, req)
	checkNoError(f.t, err)
}

func (f *railFixture) purchase(id, offer, seller, buyer, units, unitPrice, total string) model.PurchaseInstruction {
	return model.PurchaseInstruction{ChannelID: f.stub.GetChannelID(), PurchaseID: id, OfferingID: offer,
		AssetID: "asset", BuyerID: buyer, SellerID: seller, Units: units, UnitPriceMinor: unitPrice,
		TotalMinor: total, Currency: "INR", ExpiresAt: "2026-05-01T00:00:00Z", KeyID: buyer}
}

func (f *railFixture) preparePurchase(terms model.PurchaseInstruction, domain string) []byte {
	payload := f.encode(terms)
	f.stub.transient["purchaseConsent"] = f.encode(model.SignedPurchaseConsent{
		PayloadBase64: base64.StdEncoding.EncodeToString(payload), SignatureBase64: f.sign(terms.KeyID, domain, payload)})
	return payload
}

func (f *railFixture) payment(id string, purpose model.PaymentPurpose, holdRef, paymentRef string) model.PaymentActionRequest {
	query := QueryContract{}
	settlement, err := query.ReadSettlement(&f.ctx, id)
	checkNoError(f.t, err)
	terms := settlement.Terms
	receipt := model.PaymentReceipt{ChannelID: terms.ChannelID, Purpose: purpose, ProviderID: settlement.ProviderID,
		KeyID: "payment", SettlementID: id, ConsentDigest: settlement.ConsentDigest, BuyerID: terms.BuyerID,
		SellerID: terms.SellerID, TotalMinor: terms.TotalMinor, Currency: terms.Currency, HoldRef: holdRef,
		OperationRef: paymentRef, TransferTxID: settlement.TransferTxID}
	payload := f.encode(receipt)
	envelope := f.encode(model.SignedEvidenceEnvelope{PayloadBase64: base64.StdEncoding.EncodeToString(payload),
		SignatureBase64: f.sign("payment", engine.PaymentReceiptDomain, payload)})
	f.stub.transient["paymentReceipt"] = envelope
	return model.PaymentActionRequest{SettlementID: id, ProofHash: engine.Digest(envelope)}
}

func (f *railFixture) settle(id string) {
	hold := "hold-" + id
	req := f.payment(id, model.PaymentHeld, hold, "held-"+id)
	transfer, err := f.asset.TransferReservedUnits(&f.ctx, req)
	checkNoError(f.t, err)
	checkEqual(f.t, model.SettlementPaymentPending, transfer.State)
	_, err = f.asset.TransferReservedUnits(&f.ctx, req)
	checkNoError(f.t, err)
	req = f.payment(id, model.PaymentReleased, hold, "released-"+id)
	result, err := f.asset.ConfirmPaymentReleased(&f.ctx, req)
	checkNoError(f.t, err)
	checkEqual(f.t, model.SettlementCompleted, result.State)
}

func (f *railFixture) checkHolding(owner, owned, locked string) {
	query := QueryContract{}
	holding, err := query.ReadHolding(&f.ctx, "asset", owner)
	checkNoError(f.t, err)
	checkEqual(f.t, owned, holding.OwnedUnits)
	checkEqual(f.t, locked, holding.LockedUnits)
}

func TestPublicResaleUsesSameSettlementAndConservesUnits(t *testing.T) {
	f := newTradingFixture(t)
	f.openTradeOffer("PUBLIC", "300", "")
	first := f.purchase("first", "primary", "owner", "asha", "200", "900", "180000")
	f.preparePurchase(first, engine.PublicPurchaseDomain)
	reserved, err := f.asset.ReserveUnits(&f.ctx, first.PurchaseID)
	checkNoError(t, err)
	replay, err := f.asset.ReserveUnits(&f.ctx, first.PurchaseID)
	checkNoError(t, err)
	checkEqual(t, reserved, replay)
	f.preparePurchase(f.purchase("competing", "primary", "owner", "ravi", "200", "900", "180000"), engine.PublicPurchaseDomain)
	_, err = f.asset.ReserveUnits(&f.ctx, "competing")
	checkErrorContains(t, err, "ERR_INSUFFICIENT_UNITS")
	_, err = f.asset.ConfirmPaymentReleased(&f.ctx, model.PaymentActionRequest{SettlementID: "first"})
	checkErrorContains(t, err, "ERR_TRANSFER_NOT_COMMITTED")
	f.settle("first")

	list := model.ResaleListingRequest{AssetOperation: f.tradeOp("resale"), OfferingID: "resale", SellerID: "asha",
		Mode: "PUBLIC", Units: "50", UnitPriceMinor: "970", ClosesAt: "2026-06-01T00:00:00Z"}
	f.approve("CreateResaleListing", "asha", list)
	_, err = f.asset.CreateResaleListing(&f.ctx, list)
	checkNoError(t, err)
	f.checkHolding("asha", "200", "50")
	oversell := list
	oversell.AssetOperation = f.tradeOp("oversell")
	oversell.OfferingID = "oversell"
	oversell.Units = "200"
	f.approve("CreateResaleListing", "asha", oversell)
	_, err = f.asset.CreateResaleListing(&f.ctx, oversell)
	checkErrorContains(t, err, "ERR_INSUFFICIENT_FREE_UNITS")

	f.preparePurchase(f.purchase("second", "resale", "asha", "ravi", "50", "970", "48500"), engine.PublicPurchaseDomain)
	_, err = f.asset.ReserveUnits(&f.ctx, "second")
	checkNoError(t, err)
	f.settle("second")
	f.checkHolding("owner", "800", "100")
	f.checkHolding("asha", "150", "0")
	f.checkHolding("ravi", "50", "0")
}

func TestWholeInstitutionalResaleRestrictsBuyerAndHonorsExactPrice(t *testing.T) {
	f := newTradingFixture(t)
	f.openTradeOffer("SINGLE", "1000", "citi")
	terms := f.purchase("first", "primary", "owner", "citi", "1000", "", "950000")
	payload := f.preparePurchase(terms, engine.InstitutionalPurchaseDomain)
	f.stub.transient["sellerApproval"] = f.encode(model.Signature{KeyID: "owner",
		SignatureBase64: f.sign("owner", engine.InstitutionalSaleDomain, payload)})
	_, err := f.asset.ReserveUnits(&f.ctx, "first")
	checkNoError(t, err)
	f.settle("first")

	list := model.ResaleListingRequest{AssetOperation: f.tradeOp("deal"), OfferingID: "deal", SellerID: "citi",
		Mode: "SINGLE", Units: "1000", DealTotalMinor: "960001", InviteeID: "bank-b", ClosesAt: "2026-06-01T00:00:00Z"}
	f.approve("CreateResaleListing", "citi", list)
	_, err = f.asset.CreateResaleListing(&f.ctx, list)
	checkNoError(t, err)
	f.preparePurchase(f.purchase("wrong", "deal", "citi", "ravi", "1000", "", "960001"), engine.InstitutionalPurchaseDomain)
	_, err = f.asset.ReserveUnits(&f.ctx, "wrong")
	checkErrorContains(t, err, "ERR_PURCHASE_TERMS_MISMATCH")
	f.preparePurchase(f.purchase("second", "deal", "citi", "bank-b", "1000", "", "960001"), engine.InstitutionalPurchaseDomain)
	_, err = f.asset.ReserveUnits(&f.ctx, "second")
	checkNoError(t, err)
	f.settle("second")
	f.checkHolding("citi", "0", "0")
	f.checkHolding("bank-b", "1000", "0")
}

func TestClosingAndCancellingPreserveUnitsUntilFundsAreAccountedFor(t *testing.T) {
	f := newTradingFixture(t)
	f.openTradeOffer("PUBLIC", "300", "")
	f.preparePurchase(f.purchase("first", "primary", "owner", "asha", "200", "900", "180000"), engine.PublicPurchaseDomain)
	_, err := f.asset.ReserveUnits(&f.ctx, "first")
	checkNoError(t, err)
	close := model.CloseOfferingRequest{AssetOperation: f.tradeOp("close"), OfferingID: "primary"}
	f.approve("CloseOffering", "owner", close)
	_, err = f.asset.CloseOffering(&f.ctx, close)
	checkNoError(t, err)
	f.checkHolding("owner", "1000", "200")

	req := f.payment("first", model.PaymentCancelled, "hold-first", "cancel-first")
	_, err = f.asset.CancelReservation(&f.ctx, req)
	checkErrorContains(t, err, "ERR_CANCELLATION_FENCE_REQUIRED")
	fence := model.BeginCancellationRequest{SettlementID: "first", ReasonCode: "BUYER_CANCELLED"}
	f.approve("BeginReservationCancellation", "asha", fence)
	_, err = f.asset.BeginReservationCancellation(&f.ctx, fence)
	checkNoError(t, err)
	_, err = f.asset.TransferReservedUnits(&f.ctx, f.payment("first", model.PaymentHeld, "hold-first", "held-first"))
	checkErrorContains(t, err, "ERR_RESERVATION_NOT_TRANSFERABLE")
	result, err := f.asset.CancelReservation(&f.ctx, f.payment("first", model.PaymentCancelled, "hold-first", "cancel-first"))
	checkNoError(t, err)
	checkEqual(t, model.SettlementCancelled, result.State)
	f.checkHolding("owner", "1000", "0")
	query := QueryContract{}
	closed, err := query.ReadOffering(&f.ctx, "asset", "primary")
	checkNoError(t, err)
	checkEqual(t, "CLOSED", closed.Status)
}
