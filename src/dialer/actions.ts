// BF_PORTAL_BLOCK_v600_DIALER_PROVIDER_v1
import { useDialer } from "./store";
import { dialerApi } from "./api";
import { ksCrmSilo } from "@/config/api"; // BF_PORTAL_v850_KS_CRM - Keystone CRM pages place KS calls
import { getActiveBusinessUnit } from "@/context/BusinessUnitContext"; // BF_PORTAL_DIALLER_ACTIVE_BUSINESS_v1 - calls go out on the business you are working in
import { launchNativeBorealDialer } from "@/native/dialerLauncher";
import { preflight } from "./sanityCheck";
import { ringPush } from "./debugRing";
import { callsNatively, startNativeOutgoing, nativeHangup, nativeSendDigits, hasCallTarget } from "./nativeVoice"; // BF_PORTAL_v824_NATIVE_OUTGOING

// BF_PORTAL_v824_NATIVE_OUTGOING - the portal app on a Mac has no microphone in its web page, so the call is placed
// by the app itself (nativeVoice.ts startNativeOutgoing) with the same parameters, after the same server setup.
// The panel closes and the "On a call with" banner carries mute / speaker / hang up.
async function placeNativeCall(setup: (() => Promise<any>) | null, params: (body: any) => Record<string, unknown>, who: { label: string; callerName?: string | null }): Promise<void> {
  const st = useDialer.getState();
  if (st.nativeCall) { st.setStatus("error", "busy"); return; }
  st.clearTranscript();
  st.setStatus("dialing");
  try {
    let body: any = {};
    if (setup) {
      const r: any = await setup();
      body = r?.data ?? r;
      if (!body?.ok) { st.setStatus("error", "call_setup_failed"); return; }
    }
    // BF_PORTAL_v844_MAC_DIALER_PANEL - the dialer panel stays open and shows the call, as it always did (v824 closed
    // it and showed only the top banner). The app still carries the audio; the panel's buttons drive it.
    const failed = await startNativeOutgoing(params(body), { ...who, fromPanel: true });
    if (failed) { st.setStatus("error", failed); return; }
    st.setStatus("ringing");
  } catch (e: any) {
    ringPush("native.call.fail", e?.message);
    st.setStatus("error", e?.message ?? "call_setup_failed");
  }
}
function normalizeE164(raw: string): string { const s=(raw??"").trim(); if(/^\+\d{8,15}$/.test(s)) return s; const digits=s.replace(/\D+/g,""); if(digits.length===11&&digits.startsWith("1")) return `+${digits}`; if(digits.length===10) return `+1${digits}`; if(digits.length>=8&&digits.length<=15) return `+${digits}`; return ""; }
// BF_PORTAL_OUTBOUND_CALL_LOG_TO_v3
// The conference branch of /api/webhooks/twilio/voice/twiml writes the outbound
// call_logs row from params.To (BF_SERVER_OUTBOUND_CALL_LOG_v1). This dialer
// sent only conferenceFriendly, so `dialed` was empty, the
// /^\+?\d{8,15}$/ guard rejected it, and the row was never written - which is
// why staff outbound calls have been missing from Recents and from every
// contact timeline since the dialer moved to conference calling, even though
// the server-side fix for that was shipped. The calls themselves were never
// affected; only the logging.
//
// To is additive: the TwiML handler branches on conferenceFriendly first, so
// the conference join is unchanged.
export async function startOutboundPstn(toRaw: string, opts?: { applicationId?: string | null; contactId?: string | null; contactName?: string | null; silo?: string; applicationName?: string | null; source?: string | null }) { const st=useDialer.getState(); const to=normalizeE164(toRaw); if (to && await launchNativeBorealDialer(opts?.contactId ? { contactId: opts.contactId } : { phone: to })) return; /* BF_PORTAL_CALL_FAILS_VISIBLY_v752 - open the panel first so a failed check shows its reason instead of the click doing nothing. */ st.open({phone:to||String(toRaw??""),applicationId:opts?.applicationId??null,contactId:opts?.contactId??null,contactName:opts?.contactName??null,applicationName:opts?.applicationName??null,source:opts?.source}); if(!to){st.setStatus("error","invalid_phone"); return;} if (callsNatively()) { await placeNativeCall(() => dialerApi.startCall({to,silo:useDialer.getState().fromSilo??opts?.silo??ksCrmSilo()??getActiveBusinessUnit(),applicationId:opts?.applicationId,contactId:opts?.contactId,contactName:opts?.contactName}), (b) => ({ conferenceFriendly: b?.conferenceFriendly, To: to }), { label: to, callerName: opts?.contactName }); return; } /* BF_PORTAL_v824_NATIVE_OUTGOING */ const pre=await preflight(st.device); if(!pre.ok){st.setStatus("error",pre.reason); ringPush("call.preflight.fail",pre); return;} st.clearTranscript(); st.setStatus("dialing"); st.open({phone:to,applicationId:opts?.applicationId??null,contactId:opts?.contactId??null,contactName:opts?.contactName??null,applicationName:opts?.applicationName??null,source:opts?.source}); try{ const r:any=await dialerApi.startCall({to,silo:useDialer.getState().fromSilo??opts?.silo??ksCrmSilo()??getActiveBusinessUnit(),applicationId:opts?.applicationId,contactId:opts?.contactId,contactName:opts?.contactName}); const body=r?.data??r; if(!body?.ok){st.setStatus("error","call_setup_failed"); return;} ringPush("call.start.ok",body); const call=await st.device!.connect({params:{conferenceFriendly:body.conferenceFriendly,To:to}}); st.setCall(call); call.on("ringing",()=>{ringPush("call.ringing"); st.setStatus("ringing");}); call.on("accept",()=>{ringPush("call.accept"); st.setStatus("connected");}); call.on("disconnect",()=>{ringPush("call.disconnect"); st.setCall(null); st.setStatus("ready");}); call.on("error",(e:any)=>{ringPush("call.error",e?.message); st.setStatus("error",e?.message??"call_error");}); } catch(e:any){ ringPush("call.start.fail",e?.message); st.setStatus("error",e?.message??"call_setup_failed"); }}
export async function startInternalCall(staffIdentity:string, opts?:{contactName?:string}) { const st=useDialer.getState(); if (callsNatively()) { st.open({contactName: opts?.contactName ?? staffIdentity, isStaff: true}); await placeNativeCall(() => dialerApi.startCall({staffIdentity, contactName: opts?.contactName}), (b) => ({ conferenceFriendly: b?.conferenceFriendly }), { label: staffIdentity, callerName: opts?.contactName }); return; } /* BF_PORTAL_v824_NATIVE_OUTGOING */ const pre=await preflight(st.device); if(!pre.ok){st.open({contactName: opts?.contactName ?? staffIdentity, isStaff: true}); st.setStatus("error",pre.reason); return;} st.clearTranscript(); st.setStatus("dialing"); st.open({contactName: opts?.contactName ?? staffIdentity, isStaff: true}); const r:any = await dialerApi.startCall({staffIdentity, contactName: opts?.contactName}); const body=r?.data??r; if(!body?.ok){st.setStatus("error","call_setup_failed"); return;} if(!hasCallTarget({conferenceFriendly:body.conferenceFriendly})){st.setStatus("error","no_number"); return;} /* BF_PORTAL_v877_NO_NUMBER_CALL */ try{ const call=await st.device!.connect({params:{conferenceFriendly:body.conferenceFriendly}}); st.setCall(call); /* BF_PORTAL_QUICK_CALL_FIX_v1 - the quick call never marked itself connected (no accept handler), so the panel showed the keypad as if the call had dropped while both people were still on it. */ call.on("ringing",()=>st.setStatus("ringing")); call.on("accept",()=>st.setStatus("connected")); call.on("disconnect",()=>{st.setCall(null); st.setStatus("ready");}); call.on("error",(e:any)=>st.setStatus("error",e?.message??"call_error")); } catch(e:any){ st.setStatus("error",e?.message??"call_setup_failed"); } }
// BF_PORTAL_JOIN_ROOM_v750 - join a Boreal meeting room from the calendar: the server (BF-Server v759) puts this
// call straight into the room's conference, so there is no dialling the 866 and no access code.
export async function joinMeetingRoom(slug: string, title?: string) { const st=useDialer.getState(); if (callsNatively()) { st.open({contactName: title ? "Room: " + title : "Meeting room", source: "calendar"}); await placeNativeCall(null, () => ({ meetingSlug: slug }), { label: "Meeting room", callerName: title ? "Room: " + title : "Meeting room" }); return; } /* BF_PORTAL_v824_NATIVE_OUTGOING */ const pre=await preflight(st.device); if(!pre.ok){st.open({contactName: title ? "Room: " + title : "Meeting room", source: "calendar"}); st.setStatus("error",pre.reason); return;} st.clearTranscript(); st.setStatus("dialing"); st.open({contactName: title ? "Room: " + title : "Meeting room", source: "calendar"}); try{ const call=await st.device!.connect({params:{meetingSlug: slug}}); st.setCall(call); call.on("accept",()=>st.setStatus("connected")); call.on("disconnect",()=>{st.setCall(null); st.setStatus("ready");}); call.on("error",(e:any)=>st.setStatus("error",e?.message??"call_error")); } catch(e:any){ st.setStatus("error",e?.message??"call_setup_failed"); } }
export async function hangup(){ const st=useDialer.getState(); if(st.nativeCall?.fromPanel){ await nativeHangup(); st.setStatus("ready"); return; } /* BF_PORTAL_v844_MAC_DIALER_PANEL */ if(st.call){ try{st.call.disconnect();}catch{}} st.setCall(null); st.setStatus("ready"); }
export async function answerIncoming(){
  // v193_answer_pending: prefer the live `pendingCall` object stashed by
  // DialerProvider.incoming (browser-SDK direct invite). Only fall back to
  // device.connect when only a conferenceFriendly is known (SSE-driven flow).
  const st = useDialer.getState();
  if (!st.incoming) return;
  const pending = (st.incoming as any).pendingCall;
  if (pending && typeof pending.accept === "function") {
    pending.accept();
    st.setCall(pending);
    st.setIncoming(null);
    st.setStatus("connected");
    pending.on("disconnect", () => { st.setCall(null); st.setStatus("ready"); });
    return;
  }
  if (!st.device) return;
  const friendly = st.incoming.conferenceFriendly;
  // BF_PORTAL_v877_NO_NUMBER_CALL - nothing to join: do not place an empty call the server can only hang up.
  if (!hasCallTarget({ conferenceFriendly: friendly })) { st.setIncoming(null); st.open(); st.setStatus("error", "no_number"); return; }
  st.setIncoming(null);
  st.clearTranscript();
  st.open();
  st.setStatus("dialing");
  const call = await st.device.connect({ params: { conferenceFriendly: friendly } });
  st.setCall(call);
  call.on("accept", () => st.setStatus("connected"));
  call.on("disconnect", () => { st.setCall(null); st.setStatus("ready"); });
}
export function declineIncoming(){
  // v193_decline_pending: reject the live SDK call if we have it.
  const st = useDialer.getState();
  const pending = (st.incoming as any)?.pendingCall;
  if (pending && typeof pending.reject === "function") {
    try { pending.reject(); } catch { /* best-effort */ }
  }
  st.setIncoming(null);
}

// BF_PORTAL_v844_MAC_DIALER_PANEL - keypad tones on a call the app placed (the panel's keypad on a Mac).
export function sendPanelDigits(digits: string): boolean {
  if (!useDialer.getState().nativeCall?.fromPanel) return false;
  void nativeSendDigits(digits);
  return true;
}
