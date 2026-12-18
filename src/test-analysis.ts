export type ImportedTest = { name:string; suite:string; status:"passed"|"failed"|"skipped"|"unknown"; durationMs?:number; message?:string; stack?:string; source:string };
export type TestRun = { source:string; tests:ImportedTest[]; errors:string[]; summary:{total:number;passed:number;failed:number;skipped:number;unknown:number}; };
export type TestAnalysis = { runs:TestRun[]; tests:ImportedTest[]; flaky:string[]; recurringFailures:Array<{name:string;count:number;message:string}>; logErrors:Array<{source:string;line:number;text:string}>; summary:{runs:number;total:number;passed:number;failed:number;skipped:number;flaky:number} };
function attr(tag:string,name:string):string { const match=tag.match(new RegExp(name+"\\s*=\\s*(['\"])(.*?)\\1","i"));return match?.[2]||""; }
function decode(value:string):string{return value.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&");}
function summarize(source:string,tests:ImportedTest[],errors:string[]=[]):TestRun{return {source,tests,errors,summary:{total:tests.length,passed:tests.filter(x=>x.status==="passed").length,failed:tests.filter(x=>x.status==="failed").length,skipped:tests.filter(x=>x.status==="skipped").length,unknown:tests.filter(x=>x.status==="unknown").length}};}
function parseJUnit(source:string,text:string):TestRun|null {
 if(!/<(?:testsuite|testsuites)\b/i.test(text))return null;
 const tests:ImportedTest[]=[];const suites=[...text.matchAll(/<testsuite\b[^>]*>/gi)];
 for(let s=0;s<suites.length;s++){const start=suites[s].index||0;const next=suites[s+1]?.index??text.length;const chunk=text.slice(start,next);const suite=attr(suites[s][0],"name")||"Test suite";const cases=[...chunk.matchAll(/<testcase\b[^>]*>([\s\S]*?)<\/testcase>|<testcase\b[^>]*\/>/gi)];
  for(const match of cases){const tag=match[0].slice(0,match[0].indexOf(">")+1);const body=match[1]||"";const failure=body.match(/<(failure|error)\b[^>]*>([\s\S]*?)<\/\1>/i);const skipped=/<skipped\b/i.test(body);const name=attr(tag,"name")||"Unnamed test";const klass=attr(tag,"classname");const message=failure?decode(attr(failure[0],"message")||failure[2].replace(/<[^>]*>/g," ").trim()).slice(0,1500):undefined;tests.push({name:klass?klass+" › "+name:name,suite:klass||suite,status:failure?"failed":skipped?"skipped":"passed",durationMs:Number(attr(tag,"time"))*1000||undefined,message,stack:failure?decode(failure[2].replace(/<[^>]*>/g," ").trim()).slice(0,5000):undefined,source});}
 }
 if(!tests.length){const count=Number(attr(suites[0]?.[0]||"","tests"));if(count)return summarize(source,Array.from({length:0},()=>({name:"",suite:"",status:"unknown",source})),["JUnit suite summary found, but no individual test cases were available."]);}
 return summarize(source,tests);
}
function parseVitest(source:string,text:string):TestRun|null {
 let data:any;try{data=JSON.parse(text);}catch{return null;}
 const raw=Array.isArray(data.testResults)?data.testResults:Array.isArray(data.files)?data.files:null;if(!raw)return null;
 const tests:ImportedTest[]=[];
 for(const file of raw){const suite=String(file.name||file.file||file.assertionResults?.[0]?.ancestorTitles?.join(" › ")||"Test file");for(const item of file.assertionResults||file.tests||[]){const state=String(item.status||item.result||"").toLowerCase();const status:ImportedTest["status"]=state==="passed"||state==="pass"?"passed":state==="failed"||state==="fail"?"failed":state==="pending"||state==="skipped"||state==="todo"?"skipped":"unknown";const message=(item.failureMessages||item.errors||[]).map((x:any)=>typeof x==="string"?x:JSON.stringify(x)).join("\n").slice(0,1500);tests.push({name:String(item.fullName||[...(item.ancestorTitles||[]),item.title||item.name||"Unnamed test"].join(" › ")),suite,status,durationMs:Number(item.duration)||undefined,message:message||undefined,stack:message||undefined,source});}}
 return summarize(source,tests);
}
function parseLog(source:string,text:string):TestRun {
 const tests:ImportedTest[]=[];const errors:string[]=[];for(const line of text.split(/\r?\n/)){if(/(?:^|\s)(?:FAIL|FAILED|ERROR)\s+(?:[\w./-]+|at\s)/i.test(line)||/AssertionError|TypeError:|ReferenceError:|SyntaxError:/i.test(line))errors.push(line.trim().slice(0,1200));}
 return summarize(source,tests,errors.slice(0,250));
}
export function analyzeTestReports(files:Array<{name:string;text:string}>):TestAnalysis {
 const runs:TestRun[]=files.map(file=>parseJUnit(file.name,file.text)||parseVitest(file.name,file.text)||parseLog(file.name,file.text));
 const grouped=new Map<string,ImportedTest[]>();for(const run of runs)for(const test of run.tests){const list=grouped.get(test.name)||[];list.push(test);grouped.set(test.name,list);}
 const flaky=[...grouped.entries()].filter(([,items])=>new Set(items.map(x=>x.status)).size>1).map(([name])=>name);
 const failures=new Map<string,{count:number;message:string}>();for(const run of runs)for(const test of run.tests.filter(x=>x.status==="failed")){const item=failures.get(test.name)||{count:0,message:test.message||"No failure message supplied."};item.count++;if(!item.message&&test.message)item.message=test.message;failures.set(test.name,item);}
 const logErrors=runs.flatMap(run=>run.errors.map((text,index)=>({source:run.source,line:index+1,text})));
 return {runs,tests:runs.flatMap(x=>x.tests),flaky,recurringFailures:[...failures.entries()].filter(([,v])=>v.count>1).map(([name,v])=>({name,count:v.count,message:v.message})),logErrors,summary:{runs:runs.length,total:runs.reduce((n,x)=>n+x.summary.total,0),passed:runs.reduce((n,x)=>n+x.summary.passed,0),failed:runs.reduce((n,x)=>n+x.summary.failed,0),skipped:runs.reduce((n,x)=>n+x.summary.skipped,0),flaky:flaky.length}};
}
export function testAnalysisMarkdown(report:TestAnalysis):string {
 const lines=["# Project Astral — Test & Debug Analysis","","- Imported reports/logs: "+report.summary.runs,"- Test cases: "+report.summary.total,"- Passed: "+report.summary.passed,"- Failed: "+report.summary.failed,"- Skipped: "+report.summary.skipped,"- Potentially flaky tests: "+report.summary.flaky,"","## Failed tests"];
 for(const test of report.tests.filter(x=>x.status==="failed"))lines.push("- "+test.name+" ("+test.source+")"+(test.message?": "+test.message:""));
 lines.push("","## Potentially flaky tests",...(report.flaky.length?report.flaky.map(x=>"- "+x):["- None identified across imported reports"]),"","## Log errors",...(report.logErrors.length?report.logErrors.map(x=>"- "+x.source+":"+x.line+" — "+x.text):["- None detected"]),"","## Scope","- Astral imports existing JUnit XML, Vitest/Jest JSON and text logs. It does not execute tests or access the host shell.","- Flaky detection compares outcomes for the same test name across imported reports; this is a signal, not proof of nondeterminism.","- Log error extraction uses text patterns and may miss or misclassify messages.");
 return lines.join("\n");
}
