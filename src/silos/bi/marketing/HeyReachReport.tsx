import { useContext, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api";
import { AuthContext } from "@/auth/AuthContext";

const base="/api/v1/bi/heyreach/v1";
const options={headers:{"X-Silo":"BI"}};
const button="rounded-md border border-current/20 px-3 py-2 text-sm hover:bg-black/5 disabled:opacity-50";
type Status={enabled:boolean;listIds:number[];campaignIds:number[]};
type Lead={
  profile_url:string;full_name:string;company_name:string|null;position:string|null;email_candidate:string|null;
  sender_name:string|null;campaign_status:string|null;connection_status:string|null;message_status:string|null;
  last_action_at:string|null;contact_id:string|null;company_id:string|null;match_state:string;observed_at:string;
  crm_email:string|null;email_status:string|null;outreach_owner_id:string|null;route:string|null;route_reason:string|null;
  opened_at:string|null;clicked_at:string|null;replied_at:string|null;booked_at:string|null;website_at:string|null;
  registered_at:string|null;registered_reason:string|null;
};
type Report={sync:{next_offset:number;total_count:number;last_synced_at:string;last_complete_at:string|null}|null;
  counts:{observed:number;matched:number;replies:number};leads:Lead[]};
type Stats={start:string;end:string;stats:{campaignId:number;campaignName:string;profileViews:number;connectionsSent:number;connectionsAccepted:number;messagesSent:number;totalMessageReplies:number}[]};
type Sync={busy:boolean;observed?:number;skipped?:number;total?:number;nextOffset?:number;complete?:boolean};
const stamp=(s:string|null|undefined)=>s?new Date(s).toLocaleString():"—";
const readable=(s:string|null|undefined)=>s?s.replace(/([a-z])([A-Z])/g,"$1 $2").replaceAll("_"," "):"—";
const message=(e:unknown)=>e instanceof Error?e.message:"Request failed. Try again.";
const crmLink=(id:string)=>"/silo/bi/crm/contacts/"+encodeURIComponent(id);
function ReportingPanel(){
  const user=useContext(AuthContext)?.user;
  const key=["bi","heyreach",user?.id];
  const client=useQueryClient();
  const [source,setSource]=useState("");
  const [offset,setOffset]=useState(0);
  const [review,setReview]=useState<Lead|null>(null);
  const [replyAt,setReplyAt]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const [notice,setNotice]=useState("");
  const status=useQuery({queryKey:[...key,"status"],queryFn:()=>api.get<Status>(base+"/status",options),retry:false,gcTime:0});
  const sources=[...(status.data?.listIds??[]).map(id=>({value:"list/"+id,label:"Lead list "+id})),
    ...(status.data?.campaignIds??[]).map(id=>({value:"campaign/"+id,label:"Campaign "+id}))];
  const selected=sources.some(x=>x.value===source)?source:sources[0]?.value??"";
  const campaign=selected.startsWith("campaign/");
  const report=useQuery({queryKey:[...key,selected,offset],queryFn:()=>api.get<Report>(base+"/"+selected+"?offset="+offset,options),
    enabled:!!selected,retry:false,gcTime:0,refetchInterval:60000});
  const stats=useQuery({queryKey:[...key,selected,"stats"],queryFn:()=>api.get<Stats>(base+"/"+selected+"/stats",options),
    enabled:false,retry:false,gcTime:0});
  const refresh=()=>client.invalidateQueries({queryKey:[...key,selected]});
  const sync=useMutation({mutationFn:()=>api.post<Sync>(base+"/"+selected+"/sync",{},options),
    onSuccess:r=>{setNotice(r.busy?"Sync is already running.":r.complete?"Sync pass complete.":"Page synced. Next offset: "+r.nextOffset);void refresh();}});
  const intake=useMutation({mutationFn:(lead:Lead)=>api.post(base+"/"+selected+"/import",{profile:lead.profile_url},options),
    onSuccess:()=>{setNotice("CRM prospect matched or added for review; outreach not enabled.");void refresh();}});
  const verify=useMutation({mutationFn:()=>api.post<{result:string}>(base+"/"+selected+"/verify-reply",{
      profile:review!.profile_url,actualReplyAt:new Date(replyAt).toISOString(),substantiveReplyConfirmed:true},options),
    onSuccess:r=>{setNotice(r.result==="duplicate"?"Reply already recorded.":"Reply recorded; existing PGI eligibility rules applied.");setReview(null);setReplyAt("");setConfirmed(false);void refresh();}});
  const mutationError=sync.error??intake.error??verify.error;
  const data=report.data;
  const busy=sync.isPending||intake.isPending||verify.isPending;
  if(status.isLoading)return <p role="status">Loading HeyReach configuration…</p>;
  if(status.isError)return <div role="alert">{message(status.error)} <button className={button} onClick={()=>void status.refetch()}>Retry</button></div>;
  return <div className="space-y-4">
    <p className="text-sm">{status.data?.enabled?"Reporting enabled":"Reporting disabled — configure HeyReach in BI-Server Azure settings."} Provider observations do not prove a message was read.</p>
    {sources.length===0?<p>No approved HeyReach list or campaign IDs configured.</p>:<>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="heyreach-source">List or campaign</label>
        <select id="heyreach-source" className="rounded-md border border-current/20 bg-transparent px-2 py-2" value={selected} disabled={busy} onChange={e=>{setSource(e.target.value);setOffset(0);setReview(null);setNotice("");}}>
          {sources.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <button className={button} disabled={!status.data?.enabled||busy} onClick={()=>sync.mutate()}>{sync.isPending?"Syncing…":"Sync next page"}</button>
        <button className={button} disabled={report.isFetching} onClick={()=>void report.refetch()}>Refresh report</button>
        {campaign&&<button className={button} disabled={!status.data?.enabled||stats.isFetching} onClick={()=>void stats.refetch()}>Load 30-day campaign totals</button>}
      </div>
      {notice&&<p role="status">{notice}</p>}
      {mutationError&&<p role="alert">{message(mutationError)}</p>}
      {stats.isError&&campaign&&<p role="alert">{message(stats.error)}</p>}
      {campaign&&stats.data&&<div className="space-y-2">
        {stats.data.stats.length===0?<p>No campaign totals available.</p>:stats.data.stats.map(s=><div key={s.campaignId} className="rounded-md border border-current/20 p-3">
          <strong>{s.campaignName}</strong>
          <div className="text-sm">{s.profileViews} profile views · {s.connectionsSent} invitations · {s.connectionsAccepted} accepted · {s.messagesSent} messages · {s.totalMessageReplies} replies</div>
        </div>)}
      </div>}
      {report.isLoading&&<p role="status">Loading saved activity…</p>}
      {report.isError&&<p role="alert">{message(report.error)}</p>}
      {data&&<>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[["Provider total",data.sync?.total_count??"—"],["Observed",data.counts.observed],["CRM matched",data.counts.matched],["Reported replies",data.counts.replies]].map(([label,value])=><div key={label} className="rounded-md border border-current/20 p-3"><div className="text-xs">{label}</div><div className="text-xl font-semibold">{value}</div></div>)}
        </div>
        <p className="text-xs">Last sync: {stamp(data.sync?.last_synced_at)} · Full pass: {stamp(data.sync?.last_complete_at)} · Next provider offset: {data.sync?.next_offset??0}. Previously observed leads are retained.</p>
        {data.leads.length===0?<p>No leads observed yet. Sync the first page.</p>:<div className="overflow-x-auto">
          <table className="w-full text-sm text-left"><thead><tr className="border-b border-current/20"><th className="p-2">Contact / company</th><th className="p-2">Email / CRM route</th><th className="p-2">LinkedIn activity</th><th className="p-2">CRM engagement</th><th className="p-2">PGI register</th><th className="p-2">Action</th></tr></thead>
            <tbody>{data.leads.map(l=><tr key={l.profile_url} className="border-b border-current/10 align-top">
              <td className="p-2 min-w-[160px]"><a className="underline" href={l.profile_url} target="_blank" rel="noreferrer">{l.full_name||"LinkedIn profile"}</a><div>{l.company_name}</div><div className="text-xs">{l.position}</div>
                {l.contact_id?<a className="underline" href={crmLink(l.contact_id)}>Open CRM</a>:<div className="text-xs">{readable(l.match_state)}</div>}</td>
              <td className="p-2 min-w-[150px]">{l.crm_email?<div>{l.crm_email} ({readable(l.email_status)})</div>:<div>No CRM email</div>}
                {l.email_candidate&&l.email_candidate!==l.crm_email&&<div className="text-xs">Unverified candidate: {l.email_candidate}</div>}
                <div className="text-xs">Route: {readable(l.route)||"—"}</div>{l.route_reason&&<div className="text-xs">{readable(l.route_reason)}</div>}</td>
              <td className="p-2 min-w-[130px]"><div>{readable(l.campaign_status)}</div><div>{readable(l.connection_status)}</div><div>{readable(l.message_status)}</div><div className="text-xs">{l.sender_name}</div><div className="text-xs">Observed {stamp(l.observed_at)}</div></td>
              <td className="p-2 min-w-[150px]"><div>Opened: {stamp(l.opened_at)}</div><div>Clicked: {stamp(l.clicked_at)}</div><div>Reply: {stamp(l.replied_at)}</div><div>Website: {stamp(l.website_at)}</div><div>Booked: {stamp(l.booked_at)}</div></td>
              <td className="p-2 min-w-[125px]">{l.registered_at?<><div>{stamp(l.registered_at)}</div><div>{l.registered_reason}</div></>: "Not registered"}</td>
              <td className="p-2">{!l.contact_id&&l.match_state!=="ambiguous"&&<button className={button} disabled={!status.data?.enabled||busy} onClick={()=>intake.mutate(l)}>Import for review</button>}
                {campaign&&l.contact_id&&l.company_id&&l.message_status==="MessageReply"&&<button className={button} disabled={!status.data?.enabled||busy} onClick={()=>{setReview(l);setReplyAt("");setConfirmed(false);}}>Verify reply</button>}</td>
            </tr>)}</tbody>
          </table>
        </div>}
        <div className="flex items-center gap-3"><button className={button} disabled={offset===0} onClick={()=>setOffset(o=>Math.max(0,o-50))}>Previous</button><span>{offset+1}–{offset+data.leads.length} of {data.counts.observed}</span><button className={button} disabled={offset+50>=data.counts.observed} onClick={()=>setOffset(o=>o+50)}>Next</button></div>
      </>}
      {review&&<div className="rounded-md border border-current/20 p-4 space-y-3">
        <strong>Verify substantive reply from {review.full_name}</strong>
        <p className="text-sm">Check the actual conversation in your authorized message account. An acceptance, automated response, or opt-out is not a qualifying reply.</p>
        <label className="block">Actual reply date and time <input className="border border-current/20 rounded-md p-2 bg-transparent" type="datetime-local" value={replyAt} onChange={e=>setReplyAt(e.target.value)}/></label>
        <label className="flex gap-2 items-start"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I verified the identity, firm, and substantive PGI reply.</label>
        <div className="flex gap-2"><button className={button} disabled={!confirmed||!replyAt||!Number.isFinite(Date.parse(replyAt))||Date.parse(replyAt)>Date.now()||busy} onClick={()=>verify.mutate()}>Record verified reply</button><button className={button} disabled={busy} onClick={()=>setReview(null)}>Cancel</button></div>
      </div>}
    </>}
  </div>;
}
export default function HeyReachReport(){
  const [open,setOpen]=useState(false);
  return <section className="rounded-lg border border-current/20 p-4 space-y-3">
    <button type="button" className="font-semibold flex items-center gap-2" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"▾":"▸"} HeyReach reporting</button>
    {open&&<ReportingPanel/>}
  </section>;
}
