// BF_PORTAL_BLOCK_v600_DIALER_PROVIDER_v1
import { useEffect, useRef } from "react";
import { Device } from "@twilio/voice-sdk";
import { useDialer } from "./store";
import { dialerApi } from "./api";
import { onSse, startSse, stopSse } from "./sse";
import { ringPush } from "./debugRing";
import { probeMicPermission, listAudioDevices } from "./sanityCheck";
import { nativeVoiceAvailable } from "@/native/portalVoip";
import { bindNativeCallEvents, fetchVoiceToken, refreshNativeToken, setupIncoming, startNativeTokenRefresh, teardownNativeIncoming } from "./nativeVoice"; // BF_PORTAL_v817_IPAD_VOIP
import { useAuth } from "@/auth/AuthContext";
import { useSilo } from "@/context/SiloContext";
// BF_PORTAL_INTERNAL_CALLER_RESOLVE_v1 — resolve inbound PSTN numbers and
// client-to-client callers. Internal rings are resolved by the server from the
// live conference rather than from a telephone number.
async function resolveAndSetIncoming(base: { conferenceFriendly: string; fromDisplay: string; pendingCall?: any; line?: string | null }) {
  // BF_PORTAL_KEEP_RESOLVED_CALLER_v327
  // One ring arrives twice: the server's "conference.incoming" websocket event
  // and the Twilio Device "incoming" event, in whichever order the network
  // decides. Each one called setIncoming(base) and wiped whatever the other had
  // already resolved, so a caller correctly named by the first event was
  // relabelled "Unknown caller" by the second. Keep the resolved identity and
  // merge in only what the new event adds - above all pendingCall, which is the
  // object Answer needs and which only the Device event carries.
  const prior = useDialer.getState().incoming;
  const alreadyResolved = !!prior?.contactId;
  useDialer.getState().setIncoming(
    alreadyResolved && prior
      ? { ...prior, ...base, fromDisplay: prior.fromDisplay, phone: prior.phone ?? null, pendingCall: base.pendingCall ?? prior.pendingCall, line: base.line ?? prior.line ?? null }
      : base,
  );
  if (alreadyResolved) return;
  const rawPhone = String(base.fromDisplay || "");
  if (!/\d{7,}/.test(rawPhone) && !rawPhone.startsWith("client:")) return;
  try {
    const r: any = await dialerApi.resolveCaller(rawPhone);
    const body = r?.data ?? r;
    if (body?.matched && body?.name) {
      const cur = useDialer.getState().incoming;
      if (!cur) return;
      useDialer.getState().setIncoming({ ...cur, fromDisplay: body.name, isStaff: !!body.isStaff, contactId: body.contactId ?? null, applicationId: body.applicationId ?? null, applicationName: body.applicationName ?? null, companyName: body.companyName ?? null, phone: rawPhone });
      useDialer.getState().setCtx({ contactName: body.name, isStaff: !!body.isStaff, contactId: body.contactId ?? null, applicationId: body.applicationId ?? null, applicationName: body.applicationName ?? null, phone: rawPhone });
    } else {
      // BF_PORTAL_UNKNOWN_CALLER_v1 - number isn't a saved contact. Label it
      // clearly as "Unknown caller" (keeping the number in `phone` for display
      // and the add-to-contacts action) instead of showing a bare number.
      const cur = useDialer.getState().incoming;
      if (cur) useDialer.getState().setIncoming({ ...cur, fromDisplay: "Unknown caller", contactId: null, phone: rawPhone });
      useDialer.getState().setCtx({ contactName: "Unknown caller", isStaff: false, contactId: null, phone: rawPhone });
    }
  } catch { /* keep raw number */ }
}
export default function DialerProvider() { const { authenticated, authStatus } = useAuth(); const silo = useSilo()?.silo ?? "BF";
const setDevice=useDialer((s)=>s.setDevice), setStatus=useDialer((s)=>s.setStatus), setIncoming=useDialer((s)=>s.setIncoming), setConference=useDialer((s)=>s.setConference), patchParticipants=useDialer((s)=>s.patchParticipants), appendTranscript=useDialer((s)=>s.appendTranscript), setMicPermission=useDialer((s)=>s.setMicPermission); const initOnce=useRef(false); const incoming=useDialer((s)=>s.incoming);
useEffect(()=>{ if (!authenticated || authStatus!=="authenticated") return; startSse(silo); const off=onSse((event,data)=>{ switch(event){ case "conference.update": if(data?.conference) setConference(data.conference, data.participants ?? []); else if(data?.participants) patchParticipants(data.participants); break; case "conference.incoming": void resolveAndSetIncoming({conferenceFriendly:data.conferenceFriendly, fromDisplay:data.fromDisplay}); break; case "conference.incoming.answered": setIncoming(null); break; case "transcript.live": appendTranscript({pid:data.pid,text:data.text,final:data.final,ts:data.ts}); break; }}); return ()=>{off(); stopSse();}; }, [authenticated,authStatus,silo,setConference,patchParticipants,setIncoming,appendTranscript]);
// BF_PORTAL_v817_IPAD_VOIP - iPad app: mirror native (CallKit) calls into the dialer UI; stop ringing this iPad on sign-out.
useEffect(()=>{ if (!authenticated || authStatus!=="authenticated") return; return bindNativeCallEvents(); }, [authenticated,authStatus]);
useEffect(()=>{ if (authenticated) return; /* BF_PORTAL_v817_IPAD_VOIP - only a real sign-out (the dialer booted this session), never the brief signed-out state of a cold launch */ if (!initOnce.current || (!useDialer.getState().nativeVoice && !nativeVoiceAvailable())) return; void teardownNativeIncoming(); try { useDialer.getState().device?.destroy(); } catch { /* noop */ } setDevice(null); initOnce.current=false; }, [authenticated,setDevice]);
useEffect(()=>{ if(initOnce.current) return; if(!authenticated || authStatus!=="authenticated") return; initOnce.current=true; (async()=>{ try { setStatus("preflight");
 // BF_PORTAL_v817_IPAD_VOIP - the iPad app asks for a token carrying its VoIP push credential; web unchanged.
 const native = nativeVoiceAvailable(); const tok = await fetchVoiceToken(native); if(!tok){setStatus("error","no_voice_token"); return;} const device = new Device(tok,{codecPreferences:["opus","pcmu"] as any, allowIncomingWhileBusy:false, logLevel:1});
 device.on("registered",()=>{ ringPush("device.registered"); setDevice(device); setStatus("ready");}); device.on("error",(e:any)=>{ringPush("device.error",{code:e?.code,msg:e?.message}); setStatus("error", e?.message ?? "device_error");}); device.on("unregistered",()=>{ringPush("device.unregistered"); if(!useDialer.getState().nativeVoice) setStatus("idle");}); device.on("tokenWillExpire", async()=>{ try{ const fresh=await fetchVoiceToken(native); if(fresh){ await device.updateToken(fresh); await refreshNativeToken(fresh);} }catch{}});
 device.on("incoming",(call)=>{
      // v193_no_autoaccept: previously called call.accept() unconditionally,
      // which made every PSTN-to-portal inbound auto-pick-up without staff
      // ever seeing a ring screen. Now we stash the pending call object on
      // the store and surface incoming UI; user has to click Answer.
      const params = (call as any).customParameters ?? {};
      const fromRaw = params.get?.("From") ?? (call as any).parameters?.From ?? "";
      ringPush("device.incoming",{params: Object.fromEntries(params)});
      // BF_PORTAL_LINE_LABELS_v1 - BF-Server names the business line that was called (none = the main Boreal Financial line).
      const line = String(params.get?.("line") ?? "").trim() || null;
      void resolveAndSetIncoming({ conferenceFriendly: "", fromDisplay: String(fromRaw || "Incoming call"), pendingCall: call as any, line });
      call.on("cancel",()=>{ useDialer.getState().setIncoming(null); });
      call.on("disconnect",()=>{ useDialer.getState().setCall(null); useDialer.getState().setStatus("ready"); useDialer.getState().setIncoming(null); });
    });
 /* BF_PORTAL_v817_IPAD_VOIP - native incoming (CallKit) = outgoing-only Device, never registered, so nothing rings twice. */ if (await setupIncoming(native, tok)) { setDevice(device); setStatus("ready"); } else { await device.register(); } if (native) startNativeTokenRefresh(()=>useDialer.getState().device ?? device); setMicPermission(await probeMicPermission()); const {inputs,outputs}=await listAudioDevices(); if(inputs[0]?.deviceId) useDialer.getState().setInputDevice(inputs[0].deviceId); if(outputs[0]?.deviceId) useDialer.getState().setOutputDevice(outputs[0].deviceId);
 } catch (e:any) { ringPush("device.bootstrap.fail", e?.message); setStatus("error", e?.message ?? "bootstrap_failed"); }})(); }, [authenticated,authStatus,setDevice,setStatus,setMicPermission]);
// BF_PORTAL_BLOCK_v789_INCOMING_RINGTONE — incoming calls only showed a silent
// visual toast, so a callee not watching the screen never knew (staff reported
// VOIP "didn't ring"). Loop a two-tone ring via Web Audio while a call is
// pending; stop on answer/decline/cancel.
useEffect(() => {
  if (!incoming) return;
  let stopped = false; let timer: any; let ctx: AudioContext | null = null;
  try {
    const AC: any = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = new AC(); void ctx?.resume?.();
    const beep = () => {
      if (stopped || !ctx) return;
      const now = ctx.currentTime;
      const gain = ctx.createGain(); gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.05);
      gain.gain.setValueAtTime(0.12, now + 1.6);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
      for (const f of [440, 480]) { const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f; o.connect(gain); o.start(now); o.stop(now + 1.8); }
      timer = setTimeout(beep, 3000);
    };
    beep();
  } catch { /* audio unavailable */ }
  return () => { stopped = true; clearTimeout(timer); try { ctx?.close(); } catch { /* noop */ } };
}, [incoming]);
return null; }
