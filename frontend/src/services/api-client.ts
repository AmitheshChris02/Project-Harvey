import type {Asset,User,Listing,BusinessTransaction,BondHolding,PurchaseRequest,PurchaseOffer} from "../types";
import {mock} from "./mock";
const USE_MOCK=import.meta.env.VITE_USE_MOCK!=="false";
let tokenProvider:()=>string|null=()=>null;
export const setTokenProvider=(fn:()=>string|null)=>{tokenProvider=fn};
async function request<T>(path:string,init?:RequestInit):Promise<T>{const headers=new Headers(init?.headers);headers.set("Content-Type","application/json");const token=tokenProvider();if(token)headers.set("Authorization",`Bearer ${token}`);const res=await fetch(`${import.meta.env.VITE_API_BASE_URL||""}/api${path}`,{...init,headers});if(!res.ok)throw new Error((await res.text())||`API error ${res.status}`);return res.json() as Promise<T>}
export const api={
 me:(id:string)=>USE_MOCK?mock.me(id):request<User>("/me"),
 assets:(p:Record<string,string|number|undefined>={})=>USE_MOCK?mock.assets(p):request<Asset[]>("/assets?"+new URLSearchParams(Object.entries(p).filter(([,v])=>v!==undefined).map(([k,v])=>[k,String(v)]))),
 asset:(id:string)=>USE_MOCK?mock.asset(id):request<Asset>(`/assets/${id}`),
 history:(id:string)=>USE_MOCK?mock.history(id):request<unknown[]>(`/assets/${id}/history`),
 createInvoice:(d:Partial<Asset>)=>USE_MOCK?mock.createInvoice(d):request<Asset>("/invoices",{method:"POST",body:JSON.stringify(d)}),
 acknowledge:(id:string)=>USE_MOCK?mock.acknowledge(id):request<Asset>(`/invoices/${id}/acknowledge`,{method:"POST"}),
 dispute:(id:string,reason:string)=>USE_MOCK?mock.dispute(id,reason):request<Asset>(`/invoices/${id}/dispute`,{method:"POST",body:JSON.stringify({reason})}),
 requestPurchase:(id:string)=>USE_MOCK?mock.requestPurchase(id):request(`/invoices/${id}/purchase-requests`,{method:"POST"}),
 purchaseRequests:()=>USE_MOCK?mock.purchaseRequests():request<PurchaseRequest[]>("/purchase-requests"),
 makeOffer:(id:string,amount:number)=>USE_MOCK?mock.makeOffer(id,amount):request(`/purchase-requests/${id}/offers`,{method:"POST",body:JSON.stringify({amount})}),
 offers:()=>USE_MOCK?mock.offers():request<PurchaseOffer[]>("/purchase-requests"),
 acceptOffer:(id:string)=>USE_MOCK?mock.acceptOffer(id):request(`/offers/${id}/accept`,{method:"POST"}),
 pledge:(id:string,d:{lender:string;reference:string;amount:number})=>USE_MOCK?mock.pledge(id,d):request<Asset>(`/assets/${id}/pledge`,{method:"POST",body:JSON.stringify(d)}),
 releasePledge:(id:string)=>USE_MOCK?mock.releasePledge(id):request<Asset>(`/assets/${id}/release-pledge`,{method:"POST"}),
 holdings:()=>USE_MOCK?mock.holdings():request<BondHolding[]>("/portfolio"),
 listings:()=>USE_MOCK?mock.listings():request<Listing[]>("/marketplace/listings"),
 createListing:(d:Omit<Listing,"listingId"|"status"|"createdAt">)=>USE_MOCK?mock.createListing(d):request<Listing>("/listings",{method:"POST",body:JSON.stringify(d)}),
 cancelListing:(id:string)=>USE_MOCK?mock.cancelListing(id):request(`/listings/${id}/cancel`,{method:"POST"}),
 buyUnits:(id:string,n:number,u:User,l?:string)=>USE_MOCK?mock.buyUnits(id,n,u,l):request<BusinessTransaction>(`/marketplace/listings/${l||id}/orders`,{method:"POST",body:JSON.stringify({units:n})}),
 transactions:()=>USE_MOCK?mock.transactions():request<BusinessTransaction[]>("/transactions"),
 transaction:(id:string)=>USE_MOCK?mock.transaction(id):request<BusinessTransaction>(`/transactions/${id}`),
 portfolio:(u:User)=>USE_MOCK?mock.portfolio(u):request<BondHolding[]>("/portfolio"),
 notifications:()=>USE_MOCK?mock.notifications():request<{id:string;title:string;body:string;time:string;unread:boolean}[]>("/notifications")
};
