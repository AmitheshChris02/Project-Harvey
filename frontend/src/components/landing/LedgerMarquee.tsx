import React from "react";

const EVENTS = [
  { block: "4,183", asset: "INV-2026-0143", state: "REGISTERED", tx: "9f3e…b1c2" },
  { block: "4,182", asset: "MUN-CHN-2041", state: "20 UNITS SETTLED", tx: "3a82…d10f" },
  { block: "4,181", asset: "INV-2026-0150", state: "AWAITING_VALUATION", tx: "c41d…07ae" },
  { block: "4,180", asset: "INV-2026-0139", state: "PAYOUT DISTRIBUTED", tx: "71b0…e93c" },
  { block: "4,179", asset: "INV-2026-0147", state: "PAYER ACKNOWLEDGED", tx: "0d5f…a218" },
  { block: "4,178", asset: "MUN-CHN-2041", state: "COUPON SCHEDULED", tx: "e6c2…4b71" },
  { block: "4,177", asset: "INV-2026-0144", state: "DUPLICATE PLEDGE REFUSED", tx: "58aa…9c04" },
  { block: "4,176", asset: "INV-2026-0131", state: "RETIRED", tx: "b27e…61d5" },
];

const Group: React.FC<{ hidden?: boolean }> = ({ hidden }) => (
  <div className="ledger-marquee-group" aria-hidden={hidden || undefined}>
    {EVENTS.map((e) => (
      <span key={e.block} className="ledger-marquee-item">
        <span>#{e.block}</span>
        <b>{e.asset}</b>
        <span className="st">{e.state}</span>
        <span>{e.tx}</span>
      </span>
    ))}
  </div>
);

/** Illustrative feed of ledger commits; two identical groups make the loop seamless. */
export const LedgerMarquee: React.FC = () => (
  <div className="ledger-marquee">
    <span className="ledger-marquee-label">
      <i aria-hidden="true" /> Ledger
    </span>
    <div className="ledger-marquee-viewport">
      <div className="ledger-marquee-track">
        <Group />
        <Group hidden />
      </div>
    </div>
  </div>
);
