import { describe,it,expect,vi,beforeEach } from "vitest";
import { fireEvent,render,screen,waitFor } from "@testing-library/react";
import { QueryClient,QueryClientProvider } from "@tanstack/react-query";
import HeyReachReport from "../HeyReachReport";
const {get,post}=vi.hoisted(()=>({get:vi.fn(),post:vi.fn()}));
vi.mock("@/api",()=>({api:{get,post}}));
vi.mock("@/auth/AuthContext",async()=>{
  const {createContext}=await import("react");
  return {AuthContext:createContext({user:{id:"admin"}})};
});
const base="/api/v1/bi/heyreach/v1";
function mount(){
  return render(<QueryClientProvider client={new QueryClient()}><HeyReachReport/></QueryClientProvider>);
}
beforeEach(()=>{
  get.mockReset();post.mockReset();
  get.mockImplementation(async(path:string)=>{
    if(path===base+"/status")return {enabled:true,listIds:[10],campaignIds:[20]};
    return {sync:null,counts:{observed:0,matched:0,replies:0},leads:[]};
  });
});
describe("HeyReach reporting panel",()=>{
  it("does not change the existing LinkedIn tab or make a request until expanded",async()=>{
    mount();
    expect(get).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:/HeyReach reporting/}));
    await screen.findByText("No leads observed yet. Sync the first page.");
    expect(get).toHaveBeenCalledWith(base+"/status",{headers:{"X-Silo":"BI"}});
    expect(post).not.toHaveBeenCalled();
  });
  it("syncs only the selected source when requested",async()=>{
    mount();
    post.mockResolvedValue({busy:false,complete:true});
    fireEvent.click(screen.getByRole("button",{name:/HeyReach reporting/}));
    fireEvent.change(await screen.findByLabelText("List or campaign"),{target:{value:"campaign/20"}});
    fireEvent.click(screen.getByRole("button",{name:"Sync next page"}));
    await waitFor(()=>expect(post).toHaveBeenCalledWith(base+"/campaign/20/sync",{},{headers:{"X-Silo":"BI"}}));
    expect(await screen.findByText("Sync pass complete.")).toBeInTheDocument();
  });
  it("does not show sending or enrollment controls",async()=>{
    mount();
    fireEvent.click(screen.getByRole("button",{name:/HeyReach reporting/}));
    await screen.findByLabelText("List or campaign");
    expect(screen.queryByRole("button",{name:/send|enroll|start campaign/i})).toBeNull();
  });
});
