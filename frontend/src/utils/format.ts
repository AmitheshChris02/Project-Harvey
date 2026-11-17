export const inr=(n:number,compact=false)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0,...(compact?{notation:"compact",maximumFractionDigits:2}:{})}).format(n);
export const numberIN=(n:number)=>new Intl.NumberFormat("en-IN").format(n);
export const dateIN=(s:string)=>new Intl.DateTimeFormat("en-IN",{day:"2-digit",month:"short",year:"numeric"}).format(new Date(s));
export const shortHash=(s:string)=>s.length>18?`${s.slice(0,10)}…${s.slice(-6)}`:s;
export const words=(n:number)=>{if(!n)return "Zero rupees";const units=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"],tens=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];const under=(x:number):string=>x<20?units[x]:tens[Math.floor(x/10)]+(x%10?" "+units[x%10]:"");let x=Math.floor(n),out:string[]=[];for(const [v,l] of [[10000000,"Crore"],[100000,"Lakh"],[1000,"Thousand"],[100,"Hundred"]] as [number,string][]){if(x>=v){out.push(under(Math.floor(x/v))+" "+l);x%=v}}if(x)out.push(under(x));return out.join(" ")+" rupees"};

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date — for activity timestamps. */
export const timeAgo=(s:string,now=Date.now())=>{const t=+new Date(s);if(isNaN(t))return s;const m=Math.round((now-t)/60000);if(m<1)return "just now";if(m<60)return `${m} min ago`;const h=Math.round(m/60);if(h<24)return `${h} h ago`;const d=Math.round(h/24);if(d<7)return `${d} day${d===1?"":"s"} ago`;return dateIN(s)};
