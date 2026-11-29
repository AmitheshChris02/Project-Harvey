import React, { useState } from "react";
import { FileText, Landmark, Lock } from "lucide-react";
import { Badge } from "../ui";

/**
 * The specimen instrument. One record, rendered as a paper certificate:
 * serial in the margin, terms as ruled rows, status as a stamp.
 */
export const Hero3DStage: React.FC<{ onExploreAsset?: (id: string) => void }> = ({ onExploreAsset }) => {
  const [assetType, setAssetType] = useState<"invoice" | "bond">("invoice");
  const isInvoice = assetType === "invoice";

  return (
    <div className="w-full max-w-[470px] mx-auto">
      <div className="flex justify-center mb-3">
        <div className="seg" role="group" aria-label="Instrument type">
          <button aria-pressed={isInvoice} onClick={() => setAssetType("invoice")}>
            <FileText size={12} /> MSME invoice
          </button>
          <button aria-pressed={!isInvoice} onClick={() => setAssetType("bond")}>
            <Landmark size={12} /> Municipal bond
          </button>
        </div>
      </div>

      <div className="instrument">
        <div className="instrument-head">
          <div>
            <div className="instrument-serial">{isInvoice ? "INV-2026-0143" : "MUN-CHN-2041"}</div>
            <div className="instrument-title">
              {isInvoice ? "Verified trade receivable" : "Municipal debt security"}
            </div>
          </div>
          <Badge tone="green">{isInvoice ? "Verified" : "Listed"}</Badge>
        </div>

        <div className="instrument-face">
          <div className="eyebrow">{isInvoice ? "Face value" : "Issue size"}</div>
          <div className="amount">{isInvoice ? "₹72,50,000" : "₹500 crore"}</div>
          <div className="terms">
            {isInvoice ? "Payable in 90 days" : "8.00% p.a., semi-annual coupon"}
          </div>
        </div>

        <dl className="instrument-rows">
          <div className="instrument-row">
            <dt>{isInvoice ? "Supplier" : "Issuer"}</dt>
            <dd>{isInvoice ? "SteelCo Pvt Ltd" : "Chennai Municipal Corp"}</dd>
          </div>
          <div className="instrument-row">
            <dt>{isInvoice ? "Obligor" : "Retail unit"}</dt>
            <dd>{isInvoice ? "Tata Motors Ltd" : "₹5,000 per unit"}</dd>
          </div>
          <div className="instrument-row">
            <dt>Encumbrance</dt>
            <dd>None recorded</dd>
          </div>
        </dl>

        <div className="instrument-foot">
          <span className="flex items-center gap-1.5">
            <Lock size={11} /> NPCI Drunix
          </span>
          <span className="flex items-center gap-3">
            <span>{isInvoice ? "0x7d4c…9f3a" : "0x3a82…d10f"}</span>
            {onExploreAsset && (
              <button
                className="text-passbook hover:underline underline-offset-2"
                onClick={() => onExploreAsset(isInvoice ? "INV-2026-0143" : "MUN-CHN-2041")}
              >
                View record
              </button>
            )}
          </span>
        </div>
      </div>
    </div>
  );
};
