import {describe,expect,it} from "vitest";
import {createMapSettingsBackup,parseMapSettingsBackup} from "./map-settings";
describe("map settings backup",()=>{
 it("exports only allowlisted settings",()=>expect(createMapSettingsBackup([["astral-layer-route","false"],["unknown","x"],["astral-layer-pois",null]])).toEqual({"astral-layer-route":"false"}));
 it("round trips supported settings",()=>{const settings={"astral-layer-route":"false","astral-routing-url":"http://127.0.0.1:5000"};expect(parseMapSettingsBackup(JSON.stringify({version:1,settings}))).toEqual(settings);});
 it("rejects malformed JSON and unsupported versions",()=>{expect(()=>parseMapSettingsBackup("{")).toThrow(/JSON/);expect(()=>parseMapSettingsBackup(JSON.stringify({version:2,settings:{}}))).toThrow(/Unsupported/);});
 it("ignores unknown keys",()=>expect(parseMapSettingsBackup(JSON.stringify({version:1,settings:{"not-allowed":"value"}}))).toEqual({}));
 it("rejects non-string and oversized values",()=>{expect(()=>parseMapSettingsBackup(JSON.stringify({version:1,settings:{"astral-layer-route":false}}))).toThrow(/Invalid value/);expect(()=>parseMapSettingsBackup(JSON.stringify({version:1,settings:{"astral-layer-route":"x".repeat(100001)}}))).toThrow(/Invalid value/);});
});
