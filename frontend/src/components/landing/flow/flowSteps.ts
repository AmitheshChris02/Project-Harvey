import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  Calculator,
  ClipboardCheck,
  Home,
  Inbox,
  Layers,
  LayoutDashboard,
  ListChecks,
  PieChart,
  Receipt,
  Store,
  User,
  Wallet,
} from "lucide-react";

export type Role = "originator" | "obligor" | "custodian" | "buyer";

export interface RoleMeta {
  label: string;
  actor: string;
  initials: string;
  tabs: { label: string; icon: LucideIcon }[];
}

export const ROLES: Record<Role, RoleMeta> = {
  originator: {
    label: "Originator",
    actor: "SteelCo Pvt Ltd",
    initials: "SC",
    tabs: [
      { label: "Home", icon: Home },
      { label: "Assets", icon: Layers },
      { label: "Offers", icon: Inbox },
      { label: "Wallet", icon: Wallet },
      { label: "Profile", icon: User },
    ],
  },
  obligor: {
    label: "Obligor",
    actor: "Tata Motors Ltd",
    initials: "TM",
    tabs: [
      { label: "Home", icon: Home },
      { label: "Review", icon: ClipboardCheck },
      { label: "Payables", icon: Receipt },
      { label: "Wallet", icon: Wallet },
      { label: "Profile", icon: User },
    ],
  },
  custodian: {
    label: "Custodian",
    actor: "Citi Operations",
    initials: "CO",
    tabs: [
      { label: "Desk", icon: LayoutDashboard },
      { label: "Queue", icon: ListChecks },
      { label: "Value", icon: Calculator },
      { label: "Settle", icon: ArrowLeftRight },
      { label: "Profile", icon: User },
    ],
  },
  buyer: {
    label: "Investor",
    actor: "Treasury desk",
    initials: "TD",
    tabs: [
      { label: "Home", icon: Home },
      { label: "Market", icon: Store },
      { label: "Portfolio", icon: PieChart },
      { label: "Wallet", icon: Wallet },
      { label: "Profile", icon: User },
    ],
  },
};

export interface FlowStep {
  id: string;
  number: string;
  short: string;
  title: string;
  screenTitle: string;
  role: Role;
  activeTab: number;
  description: string;
  ledgerState: string;
  chip: string;
  cta: string;
  bondNote?: string;
}

export const FLOW_STEPS: FlowStep[] = [
  {
    id: "upload",
    number: "01",
    short: "Upload",
    title: "Origination",
    screenTitle: "New asset",
    role: "originator",
    activeTab: 1,
    description:
      "The originator uploads the source document. The backend parses the PDF and pulls out invoice number, payer, amount and due date.",
    ledgerState: "DRAFT",
    chip: "DRAFT",
    cta: "Continue to review",
    bondNote: "Bonds skip the upload — the issuer fills a single issuance form instead.",
  },
  {
    id: "review",
    number: "02",
    short: "Verify",
    title: "Review & verification",
    screenTitle: "Review & verify",
    role: "originator",
    activeTab: 1,
    description:
      "The originator confirms the extracted fields, then an automated check runs the claim against the GST IRP before signing is allowed.",
    ledgerState: "REVIEW_REQUIRED → AWAITING_SIGNATURE",
    chip: "AWAITING_SIGNATURE",
    cta: "Verify claim",
    bondNote: "Bonds have no registry check; the issuance document is hashed and anchored.",
  },
  {
    id: "sign",
    number: "03",
    short: "Sign",
    title: "Sign & register",
    screenTitle: "Sign & register",
    role: "originator",
    activeTab: 1,
    description:
      "The originator signs with its organisation key, and a background worker submits RegisterAsset to Drunix as a new, unencumbered record.",
    ledgerState: "REGISTERED",
    chip: "REGISTERED",
    cta: "Sign with org key",
    bondNote: "A bond definition skips straight to custodian verification.",
  },
  {
    id: "acknowledge",
    number: "04",
    short: "Acknowledge",
    title: "Obligor acknowledgement",
    screenTitle: "Invoices to review",
    role: "obligor",
    activeTab: 1,
    description:
      "The party that owes the money confirms the claim is genuine. Every financier downstream inherits this one attestation.",
    ledgerState: "AWAITING_PAYER_ACKNOWLEDGEMENT",
    chip: "AWAITING_PAYER_ACK",
    cta: "Acknowledge invoice",
    bondNote: "Skipped for bonds — the issuer is also the payer.",
  },
  {
    id: "verify",
    number: "05",
    short: "Check",
    title: "Custodian verification",
    screenTitle: "Validation queue",
    role: "custodian",
    activeTab: 1,
    description:
      "Citi Operations checks the document hash, the payer acknowledgement and eligibility rules in the validation queue.",
    ledgerState: "AWAITING_CUSTODIAN_VERIFICATION",
    chip: "AWAITING_CUSTODIAN",
    cta: "Mark verified",
  },
  {
    id: "value",
    number: "06",
    short: "Value",
    title: "Custodian valuation",
    screenTitle: "Price the asset",
    role: "custodian",
    activeTab: 2,
    description:
      "Citi submits a financing amount, unit price and min/max units. For a receivable, the discount to face value is the investor's entire return.",
    ledgerState: "AWAITING_VALUATION",
    chip: "AWAITING_VALUATION",
    cta: "Submit valuation",
    bondNote: "Bonds are priced near par, with coupon rate, frequency and collection account.",
  },
  {
    id: "decide",
    number: "07",
    short: "Decide",
    title: "Valuation decision",
    screenTitle: "Valuation offer",
    role: "originator",
    activeTab: 2,
    description:
      "The originator accepts or rejects. Accepting writes the payment schedule — a single principal payment for an invoice.",
    ledgerState: "AWAITING_VALUATION_DECISION → VALUATION_ACCEPTED",
    chip: "AWAITING_DECISION",
    cta: "Accept valuation",
    bondNote: "Accepting a bond writes every coupon plus the final principal in the same transaction.",
  },
  {
    id: "distribute",
    number: "08",
    short: "Distribute",
    title: "Distribution",
    screenTitle: "Distribute",
    role: "originator",
    activeTab: 2,
    description:
      "The originator picks the route — public marketplace, custodian only, a named institution, all institutions, or every channel — and opens a real Drunix offering.",
    ledgerState: "ELIGIBLE_FOR_OFFERING",
    chip: "ELIGIBLE_FOR_OFFERING",
    cta: "Open offering",
  },
  {
    id: "purchase",
    number: "09",
    short: "Buy",
    title: "Purchase & settlement",
    screenTitle: "Marketplace",
    role: "buyer",
    activeTab: 1,
    description:
      "Any eligible buyer takes units at the quoted price. Funds and ledger units move in one atomic settlement — never one without the other.",
    ledgerState: "Units transferred → holding recorded",
    chip: "SETTLED · 20 UNITS",
    cta: "Buy 20 units",
  },
  {
    id: "payout",
    number: "10",
    short: "Payout",
    title: "Maturity & payouts",
    screenTitle: "Portfolio",
    role: "buyer",
    activeTab: 2,
    description:
      "On the due date the payer's money is collected and split pro-rata across whoever holds units. The asset is then retired for good.",
    ledgerState: "RETIRED",
    chip: "RETIRED",
    cta: "View statement",
    bondNote: "Bonds pay out on every coupon date, then once more at redemption.",
  },
];
