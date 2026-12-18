export type AutomationTaskType = "system-diagnostics";
export type AutomationFrequency = "hourly" | "daily" | "weekly";
export interface AutomationPlan { id: string; name: string; taskType: AutomationTaskType; frequency: AutomationFrequency; enabled: boolean; createdAt: number; nextRunAt: number; lastRunAt: number | null; lastStatus: "never" | "completed" | "failed"; lastError: string | null; }
export interface AutomationStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; }
export const AUTOMATION_STORAGE_KEY = "astral-background-automation-v1";
const intervals: Record<AutomationFrequency, number> = { hourly: 60*60*1000, daily: 24*60*60*1000, weekly: 7*24*60*60*1000 };
const frequencies: AutomationFrequency[] = ["hourly", "daily", "weekly"];
function validPlan(value: unknown): value is AutomationPlan {
 if (!value || typeof value !== "object") return false; const p=value as AutomationPlan;
 return typeof p.id==="string" && /^[a-zA-Z0-9_-]{1,80}$/.test(p.id) && typeof p.name==="string" && p.name.length>0 && p.name.length<=100 && p.taskType==="system-diagnostics" && frequencies.includes(p.frequency) && typeof p.enabled==="boolean" && Number.isSafeInteger(p.createdAt) && Number.isSafeInteger(p.nextRunAt) && (p.lastRunAt===null || Number.isSafeInteger(p.lastRunAt)) && ["never","completed","failed"].includes(p.lastStatus) && (p.lastError===null || typeof p.lastError==="string");
}
export function readAutomationPlans(storage: AutomationStorage | null): AutomationPlan[] {
 if (!storage) return []; try { const raw=storage.getItem(AUTOMATION_STORAGE_KEY); if (!raw) return []; const parsed: unknown=JSON.parse(raw); if (!Array.isArray(parsed)) return []; return parsed.filter(validPlan).slice(-50).map(p=>({...p,lastError:p.lastError?.slice(0,240) ?? null})); } catch { return []; }
}
export function writeAutomationPlans(storage: AutomationStorage | null, plans: AutomationPlan[]): boolean {
 if (!storage) return false; try { storage.setItem(AUTOMATION_STORAGE_KEY,JSON.stringify(plans.filter(validPlan).slice(-50))); return true; } catch { return false; }
}
export function createAutomationPlan(input: {id:string;name:string;frequency:AutomationFrequency}, now=Date.now()): AutomationPlan {
 if (!/^[a-zA-Z0-9_-]{1,80}$/.test(input.id) || !input.name.trim() || input.name.length>100 || !frequencies.includes(input.frequency) || !Number.isSafeInteger(now) || now<0) throw new Error("Invalid automation plan.");
 return {id:input.id,name:input.name.trim(),taskType:"system-diagnostics",frequency:input.frequency,enabled:true,createdAt:now,nextRunAt:now+intervals[input.frequency],lastRunAt:null,lastStatus:"never",lastError:null};
}
export function dueAutomationPlans(plans: AutomationPlan[], now=Date.now()): AutomationPlan[] { return plans.filter(p=>validPlan(p)&&p.enabled&&p.nextRunAt<=now).sort((a,b)=>a.nextRunAt-b.nextRunAt); }
export function recordAutomationRun(plan: AutomationPlan, now=Date.now(), error: string|null=null): AutomationPlan {
 if (!validPlan(plan)||!Number.isSafeInteger(now)||now<0) throw new Error("Invalid automation run.");
 const interval=intervals[plan.frequency]; const nextRunAt=Math.max(plan.nextRunAt+interval,now+interval);
 return {...plan,lastRunAt:now,nextRunAt,lastStatus:error?"failed":"completed",lastError:error?.slice(0,240)??null};
}
export function automationMarkdown(plans: AutomationPlan[], now=Date.now()): string {
 const lines=plans.map(p=>"- "+p.name+" — "+p.frequency+" — "+(p.enabled?"enabled":"paused")+" — next: "+new Date(p.nextRunAt).toISOString()+" — last: "+p.lastStatus+(p.lastError?" ("+p.lastError+")":""));
 return ["# Project Astral Background Automation","", "Generated: "+new Date(now).toISOString(),"","Only registered in-app task types are supported. Schedules are stored locally; due tasks run only while Astral is open and the user has enabled the plan. Missed runs are coalesced into one run; no catch-up storm is created. No shell commands or external processes are scheduled.","", "## Plans",...(lines.length?lines:["- No plans configured."]),""] .join("\n");
}