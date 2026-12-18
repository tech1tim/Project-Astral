import type { HardwareHealthHistorySample } from "./hardware-health-history";
export type MaintenanceSeverity="critical"|"warning"|"info"|"unknown";
export type MaintenanceConfidence="low"|"moderate"|"insufficient";
export interface MaintenanceTrend {subject:string;metric:string;firstValue:number;latestValue:number;change:number;changePerDay:number;observations:number;spanDays:number;estimatedDaysToThreshold:number|null;threshold:number|null;}
export interface MaintenanceFinding {id:string;subject:string;severity:MaintenanceSeverity;confidence:MaintenanceConfidence;title:string;evidence:string;recommendation:string;trend:MaintenanceTrend|null;}
export interface PredictiveMaintenanceReport {generatedAt:number;sampleCount:number;firstSampleAt:number|null;latestSampleAt:number|null;coverageDays:number;trends:MaintenanceTrend[];findings:MaintenanceFinding[];summary:string;limitations:string[];}
const DAY=86_400_000;
const valid=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
function regression(points:Array<{at:number;value:number}>):{slopePerDay:number;spanDays:number}|null{
 const sorted=points.filter(p=>valid(p.at)&&valid(p.value)).sort((a,b)=>a.at-b.at);
 if(sorted.length<3)return null;
 const origin=sorted[0].at;const xs=sorted.map(p=>(p.at-origin)/DAY);const ys=sorted.map(p=>p.value);const spanDays=xs[xs.length-1];
 if(spanDays<7)return null;
 const meanX=xs.reduce((a,b)=>a+b,0)/xs.length;const meanY=ys.reduce((a,b)=>a+b,0)/ys.length;
 const denom=xs.reduce((sum,x)=>sum+(x-meanX)**2,0);if(denom<=0)return null;
 const slopePerDay=xs.reduce((sum,x,i)=>sum+(x-meanX)*(ys[i]-meanY),0)/denom;
 return Number.isFinite(slopePerDay)?{slopePerDay,spanDays}:null;
}
function makeTrend(subject:string,metric:string,points:Array<{at:number;value:number}>,threshold:number|null,falling=true):MaintenanceTrend|null{
 const validPoints=points.filter(p=>valid(p.at)&&valid(p.value)).sort((a,b)=>a.at-b.at);
 const fit=regression(validPoints);if(!fit)return null;
 const firstValue=validPoints[0].value,latestValue=validPoints[validPoints.length-1].value;
 const change=latestValue-firstValue;
 if(falling?fit.slopePerDay>=-0.001:fit.slopePerDay<=0.001)return null;
 const estimatedDaysToThreshold=threshold!==null&&fit.slopePerDay<0&&latestValue>threshold?Math.max(0,(threshold-latestValue)/fit.slopePerDay):null;
 return {subject,metric,firstValue,latestValue,change,changePerDay:fit.slopePerDay,observations:validPoints.length,spanDays:fit.spanDays,estimatedDaysToThreshold:estimatedDaysToThreshold!==null&&Number.isFinite(estimatedDaysToThreshold)?Math.round(estimatedDaysToThreshold):null,threshold};
}
function round(n:number):number{return Math.round(n*10)/10;}
export function analysePredictiveMaintenance(history:HardwareHealthHistorySample[],now=Date.now()):PredictiveMaintenanceReport{
 if(!valid(now)||now>8_640_000_000_000_000)throw new Error("Invalid maintenance analysis timestamp.");
 const samples=history.filter(s=>s&&valid(s.capturedAt)&&s.capturedAt<=now).sort((a,b)=>a.capturedAt-b.capturedAt).slice(-120);
 const latest=samples[samples.length-1]??null;const first=samples[0]??null;
 const trends:MaintenanceTrend[]=[];const findings:MaintenanceFinding[]=[];
 const add=(finding:MaintenanceFinding)=>findings.push(finding);
 if(latest){
  for(const device of latest.smartDevices??[]){
   const previousStatuses=samples.map(s=>s.smartDevices?.find(d=>d.device===device.device)?.status).filter((v):v is string=>typeof v==="string");
   if(device.status==="FAILED")add({id:"smart-failed:"+device.device,subject:device.device,severity:"critical",confidence:"moderate",title:"SMART reports a failing device",evidence:"Latest SMART status is FAILED; this is a device-reported health warning, not a remaining-life estimate.",recommendation:"Back up important data promptly. Review the manufacturer's diagnostics and arrange qualified storage replacement if the failure is confirmed.",trend:null});
   else if(device.status==="UNKNOWN"||device.status==="UNAVAILABLE")add({id:"smart-unknown:"+device.device,subject:device.device,severity:"unknown",confidence:"insufficient",title:"SMART health is unavailable",evidence:"The latest device health result is "+device.status+".",recommendation:"Check smartmontools availability, controller support and read permissions; do not interpret missing data as a healthy drive.",trend:null});
   const metricPoints=(key:"temperatureCelsius"|"percentageUsed"|"availableSparePercent"|"reallocatedSectors"|"ssdLifeRemainingPercent"|"powerOnHours"|"dataUnitsWritten")=>samples.flatMap(s=>{const v=s.smartDevices?.find(d=>d.device===device.device)?.[key];return valid(v)?[{at:s.capturedAt,value:v}]:[];});
   const addTrend=(key:Parameters<typeof metricPoints>[0],label:string,threshold:number|null,falling=true)=>{const trend=makeTrend(device.device,label,metricPoints(key),threshold,falling);if(trend)trends.push(trend);return trend;};
   const lifeTrend=addTrend("ssdLifeRemainingPercent","SSD life remaining",20,true);
   const wearTrend=addTrend("percentageUsed","SSD percentage used",80,false);
   const reallocTrend=addTrend("reallocatedSectors","Reallocated sectors",null,false);
   addTrend("temperatureCelsius","Drive temperature",null,false);
   addTrend("powerOnHours","Power-on hours",null,false);
   addTrend("dataUnitsWritten","Data units written",null,false);
   if(device.ssdLifeRemainingPercent!==null&&device.ssdLifeRemainingPercent!==undefined){
    const v=device.ssdLifeRemainingPercent;const trend=lifeTrend;
    if(v<=10)add({id:"ssd-life-critical:"+device.device,subject:device.device,severity:"critical",confidence:"moderate",title:"SSD life indicator is critically low",evidence:"Reported SSD life remaining is "+round(v)+"%.",recommendation:"Back up important data and review the drive vendor's health utility and replacement guidance.",trend});
    else if(v<=20)add({id:"ssd-life-warning:"+device.device,subject:device.device,severity:"warning",confidence:"moderate",title:"SSD life indicator is low",evidence:"Reported SSD life remaining is "+round(v)+"%.",recommendation:"Plan a verified backup and review replacement options against the manufacturer's specifications.",trend});
    else if(trend)add({id:"ssd-life-trend:"+device.device,subject:device.device,severity:"warning",confidence:"low",title:"SSD life indicator is declining",evidence:"Reported life remaining changed "+round(trend.change)+" percentage points across "+trend.observations+" samples over "+round(trend.spanDays)+" days.",recommendation:"Review write workload and drive documentation. Estimated threshold timing is a linear extrapolation, not a failure prediction.",trend});
   }
   if(device.percentageUsed!==null&&device.percentageUsed!==undefined){const v=device.percentageUsed;if(v>=90)add({id:"ssd-wear-critical:"+device.device,subject:device.device,severity:"critical",confidence:"moderate",title:"SSD endurance indicator is near its rated limit",evidence:"SMART Percentage Used is "+round(v)+"%.",recommendation:"Verify backups and consult the drive vendor's endurance and replacement guidance.",trend:wearTrend});else if(v>=80)add({id:"ssd-wear-warning:"+device.device,subject:device.device,severity:"warning",confidence:"moderate",title:"SSD endurance usage is elevated",evidence:"SMART Percentage Used is "+round(v)+"%.",recommendation:"Review write workload and plan ahead using vendor-specific endurance guidance.",trend:wearTrend});}
   if(device.availableSparePercent!==null&&device.availableSparePercent!==undefined){const v=device.availableSparePercent;if(v<=10)add({id:"ssd-spare-critical:"+device.device,subject:device.device,severity:"critical",confidence:"moderate",title:"SSD available spare is critically low",evidence:"SMART available spare is "+round(v)+"%.",recommendation:"Back up important data and review vendor diagnostics and replacement guidance.");else if(v<=20)add({id:"ssd-spare-warning:"+device.device,subject:device.device,severity:"warning",confidence:"moderate",title:"SSD available spare is low",evidence:"SMART available spare is "+round(v)+"%.",recommendation:"Monitor the vendor health utility and prepare a backup and replacement plan.");}
   if(reallocTrend&&reallocTrend.change>0)add({id:"reallocated-trend:"+device.device,subject:device.device,severity:"warning",confidence:"low",title:"Reallocated sector count increased",evidence:"Count increased by "+round(reallocTrend.change)+" across "+reallocTrend.observations+" samples.",recommendation:"Back up data and review drive diagnostics; a rising count warrants investigation.",trend:reallocTrend});
   if(device.temperatureCelsius!==null&&device.temperatureCelsius!==undefined){const v=device.temperatureCelsius;if(v>=85)add({id:"drive-temp-critical:"+device.device,subject:device.device,severity:"critical",confidence:"low",title:"Drive temperature is very high",evidence:"Latest reported drive temperature is "+round(v)+" °C.",recommendation:"Check airflow, cooling and the drive manufacturer's operating temperature range.");else if(v>=70)add({id:"drive-temp-warning:"+device.device,subject:device.device,severity:"warning",confidence:"low",title:"Drive temperature is elevated",evidence:"Latest reported drive temperature is "+round(v)+" °C.",recommendation:"Check airflow and compare the reading with the drive manufacturer's operating range.");}
  }
  if(latest.batteryPresent&&latest.healthPercent!==null){
   const points=samples.filter(s=>s.batteryPresent&&s.healthPercent!==null).map(s=>({at:s.capturedAt,value:s.healthPercent as number}));
   const trend=makeTrend("Battery","Battery health",points,80,true);if(trend)trends.push(trend);
   const v=latest.healthPercent;
   if(v<=70)add({id:"battery-critical",subject:"Battery",severity:"critical",confidence:"moderate",title:"Battery health is low",evidence:"Reported full-charge capacity is "+round(v)+"% of design capacity.",recommendation:"Check the device manufacturer's battery service guidance and plan replacement if runtime or reliability is affected.",trend});
   else if(v<=80)add({id:"battery-warning",subject:"Battery",severity:"warning",confidence:"moderate",title:"Battery health is reduced",evidence:"Reported full-charge capacity is "+round(v)+"% of design capacity.",recommendation:"Track capacity over time and compare with the manufacturer's service threshold.",trend});
   else if(trend)add({id:"battery-trend",subject:"Battery",severity:"info",confidence:"low",title:"Battery capacity trend is declining",evidence:"Reported health changed "+round(trend.change)+" percentage points across "+trend.observations+" samples over "+round(trend.spanDays)+" days.",recommendation:"This is a linear trend from manual checks, not a guaranteed remaining-life estimate.",trend});
  }
 }
 const critical=findings.filter(f=>f.severity==="critical").length;const warning=findings.filter(f=>f.severity==="warning").length;
 const summary=!samples.length?"No hardware health samples are available.":critical?critical+" critical maintenance finding(s) need review.":warning?warning+" maintenance warning(s) need review.":trends.length?trends.length+" measurable hardware trend(s) are available; no configured screening threshold is currently crossed.":"No screening threshold is currently crossed; trend confidence is limited by the available history.";
 const coverageDays=first&&latest?Math.max(0,(latest.capturedAt-first.capturedAt)/DAY):0;
 return {generatedAt:now,sampleCount:samples.length,firstSampleAt:first?.capturedAt??null,latestSampleAt:latest?.capturedAt??null,coverageDays,trends,findings,summary,limitations:["This analysis uses manually triggered read-only snapshots; it does not continuously monitor hardware or guarantee that failures will be predicted.","Trend estimates require at least three valid observations spanning seven days and use a simple linear regression. Sudden faults, workload changes and noisy firmware counters can invalidate extrapolations.","Estimated days to a threshold are rough straight-line extrapolations, not calibrated probabilities, warranties or predictions of failure.","Battery, SSD endurance, spare-capacity and temperature thresholds are general screening indicators. Follow the exact device manufacturer's specifications and service guidance.","SMART attributes vary by vendor, controller and firmware. Missing, unsupported or unavailable metrics are not treated as healthy values.","History is local and capped at 120 snapshots. Sparse sampling, cleared history and changed device identifiers reduce trend coverage.","No disk self-tests, stress tests, repair, replacement, configuration changes or automatic maintenance actions are performed."]};
}
export function predictiveMaintenanceMarkdown(report:PredictiveMaintenanceReport):string{
 const findings=report.findings.map(f=>"- ["+f.severity.toUpperCase()+"] "+f.subject+" — "+f.title+"\n  Evidence: "+f.evidence+"\n  Recommendation: "+f.recommendation+(f.trend?"\n  Trend: "+round(f.trend.change)+" "+f.trend.metric+" units across "+f.trend.spanDays.toFixed(1)+" days; "+round(f.trend.changePerDay)+" per day"+(f.trend.estimatedDaysToThreshold===null?"":"; rough threshold estimate "+f.trend.estimatedDaysToThreshold+" days"):"")).join("\n")||"- No current maintenance findings.";
 const trends=report.trends.map(t=>"- "+t.subject+" · "+t.metric+": "+round(t.firstValue)+" → "+round(t.latestValue)+" (Δ "+round(t.change)+", "+round(t.changePerDay)+"/day, "+t.observations+" samples, "+round(t.spanDays)+" days)").join("\n")||"- No trend met the minimum sample and coverage requirements.";
 return ["# Advanced Predictive Maintenance Report","","Generated: "+new Date(report.generatedAt).toISOString(),"Samples: "+report.sampleCount,"Coverage: "+round(report.coverageDays)+" days","Summary: "+report.summary,"","## Findings",findings,"","## Measured trends",trends,"","## Limitations",...report.limitations.map(x=>"- "+x),"","This report is advisory. It does not predict failure probability or perform maintenance.",""].join("\n");
}
