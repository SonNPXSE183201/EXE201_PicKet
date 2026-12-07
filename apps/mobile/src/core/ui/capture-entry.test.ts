import { paperShape, paperSpace } from "../theme/paper-foundations";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { prepareCapture } from "../ocr/capture-work";
import { restoreCaptureSnapshot } from "../ocr/capture-journal";
import { receiptCurrencyWarning } from "../ocr/receipt-currency";
import { receiptImagePickerOptions } from "../ocr/image-picker-policy";

import * as receiptAi from "../ocr/receipt-ai";
import type { ReceiptAiResult, ReceiptAiQuota } from "../ocr/receipt-ai";

const paidQuota = { limit: 30, used: 1, remaining: 29 };
const purchase: ReceiptAiResult = {
  documentType: "ecommerce_order", isPurchaseDocument: true, merchant: "Digital shop",
  currency: "VND", date: "2026-11-05", total: 30000, subtotal: null, fee: null, tax: null, discount: null,
  unreadable: null, items: [{ name: "Tea", quantity: 2, unitPrice: 15000, lineTotal: 30000 }],
};

type Element={type:unknown;props:Record<string,unknown>};
type PickerResult = { canceled: boolean; assets?: { uri: string }[] };
function harness(options: { picker?: () => Promise<PickerResult>; localRawText?: string; localEligible?: boolean; complete?: boolean; consent?: boolean; quota?: ReceiptAiQuota | null; result?: ReceiptAiResult; localDate?: string | null; explicitDate?: string; waitForAi?: Promise<void> } = {}) {
  const slots:unknown[]=[];let cursor=0;
  const effects:(()=>unknown)[]=[];let focusEffect:(()=>unknown)|undefined;
  const calls={load:0,imageRestore:0,recognize:0,persist:0};
  const aiEvents:string[]=[];
  const pickerCalls={launch:0,begin:0,complete:0};
  let localRawText=options.localRawText??"sample";
  let finishPersist!:(value:{id:string;imageRef:string})=>void;
  const persistence=new Promise<{id:string;imageRef:string}>(resolve=>{finishPersist=resolve;});
  const saved={version:1 as const,id:"old",imageRef:"file:///old.enc",title:"Old store",amount:"1000",purchasedAt:"2026-10-26T00:00:00.000Z",explicitDate:null,attachReceipt:true,provider:"manual" as const,localConfidence:0,needsFallback:false,rawText:null,lineItems:[],fallbackStoragePath:null};
  const hooks={
    useState(initial:unknown){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==="function"?(initial as ()=>unknown)():initial;return [slots[i],(value:unknown)=>{slots[i]=typeof value==="function"?(value as (previous:unknown)=>unknown)(slots[i]):value;}];},
    useRef(initial:unknown){const i=cursor++;if(!(i in slots))slots[i]={current:initial};return slots[i];},
    useMemo(fn:()=>unknown){cursor++;return fn();},
    useEffect(fn:()=>unknown,deps:unknown[]){const i=cursor++;const old=slots[i] as unknown[]|undefined;if(!old||deps.some((value,index)=>!Object.is(value,old[index]))){slots[i]=deps;effects.push(fn);}},
    useCallback(fn:unknown){cursor++;return fn;},
  };
  const element=(type:unknown,props:Record<string,unknown>):Element=>({type,props});
  const fallback=new Proxy({}, {get:(_target,key)=>String(key)});
  const modules:Record<string,unknown>={
    "@/core/ui/picket-text": { PicketText: "Text" },
    "@/core/ui/picket-scroll-view": { PicketScrollView: "ScrollView" },
    "@/core/theme/paper-foundations": { paperShape, paperSpace },
    react:hooks,"react/jsx-runtime":{jsx:element,jsxs:element},
    "react-native":{...Object.fromEntries(["ActivityIndicator","Image","ScrollView","Text","View"].map(name=>[name,name])),StyleSheet:{create:(value:unknown)=>value},Alert:{alert(_title:string,_message:string,buttons?:{onPress?:()=>void}[]){buttons?.find(button=>button.onPress)?.onPress?.();}}},
    "react-native-safe-area-context":{SafeAreaView:"SafeAreaView"},
    "expo-crypto":{randomUUID:()=>"operation"},
    "expo-image-picker":{launchImageLibraryAsync:async()=>{pickerCalls.launch++;return options.picker?.()??{canceled:true};}},
    "expo-router":{router:{back(){},replace(){},push(){}},useLocalSearchParams:()=>({date:options.explicitDate}),useFocusEffect:(fn:()=>unknown)=>{focusEffect=fn;}},
    "@/core/theme/use-mobile-styles":{useMobileStyles:()=>({colors:fallback,styles:fallback})},
    "@/features/auth/auth-context":{useAuth:()=>({session:{user:{id:"owner"},access_token:"test-token"},localMode:false})},
    "@/core/ui/receipt-flow-policy":{receiptCalendarDate:(v:unknown)=>v??null,receiptCaptureDate:(chosen:string|null,read:string|null)=>read??chosen??"DEFAULT_TODAY"},
    "@/core/ui/receipt-calendar":{calendarReceiptDay:(v:{purchasedAt:string})=>v.purchasedAt},
    "@/core/i18n/formatters":{formatMoney:(amount:number)=>String(amount)},
    "@/core/ocr/capture-work":{prepareCapture},
    "@/core/ocr/capture-journal":{restoreCaptureSnapshot},
    "@/core/ocr/capture-storage":{
      captureJournal:{load:async()=>{calls.load++;return saved;},save:async()=>true},
      cleanupCaptureImages:async()=>{},pickerRecovery:{pending:async()=>false,begin:async()=>{pickerCalls.begin++;},complete:async()=>{pickerCalls.complete++;}},
      restoreCaptureImage:async()=>{calls.imageRestore++;return "file:///old.jpg";},
      persistCaptureImage:()=>{calls.persist++;return persistence;},
    },
    "@/core/ocr/receipt-eligibility":{canAttachReceipt:()=>options.localEligible!==false},
    "@/core/ocr/receipt-currency":{receiptCurrencyWarning},
    "@/core/ocr/image-picker-policy":{receiptImagePickerOptions},
    "@/core/ocr/receipt-ai":receiptAi,
    "@/core/ocr/receipt-ai-client":{
      receiptAiEnabled:true,
      receiptAiAllowance:async()=>{aiEvents.push("allowance");return options.quota===undefined?paidQuota:options.quota;},
      readAiConsent:async()=>{aiEvents.push("consent");return options.consent??true;},
      readReceiptWithAi:async()=>{aiEvents.push("gemini");await options.waitForAi;return {kind:"ok",quota:paidQuota,result:options.result??purchase};},
    },
    "@/core/ocr/mlkit-receipt-ocr":{recognizeReceipt:async()=>{
      calls.recognize++;aiEvents.push("local");
      const lineItems=options.complete?[{name:"Rice",quantity:1,unitPrice:1000,total:1000,confidence:1}]:[];
      return {durationMs:10,draft:{rawText:localRawText,amount:1000,merchant:"Store",date:options.localDate===undefined?saved.purchasedAt:options.localDate,lineItems,needsReview:false,recognizedLineCount:4,amountConfidence:1}};
    }},
  };
  const source=readFileSync(new URL("../../app/capture/index.tsx",import.meta.url),"utf8");
  const exports:{default?:()=>Element}={};
  vm.runInNewContext(ts.transpileModule(source,{fileName:"capture.tsx",compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,
    {exports,require:(name:string)=>modules[name]??fallback,process:{env:{}},AbortController,__DEV__:false,console:{info(){}}});
  const render=()=>{cursor=0;return exports.default!();};
  const flush=async()=>{for(const effect of effects.splice(0))effect();await new Promise(resolve=>setImmediate(resolve));};
  return {render,flush,calls,pickerCalls,aiEvents,setLocalRawText:(value:string)=>{localRawText=value;},focus:()=>focusEffect?.(),finishPersist:()=>finishPersist({id:"new",imageRef:"file:///new.enc"})};
}

function findAction(node:Element,label:string):Element {
  if(typeof node.props.onPress==="function"&&JSON.stringify(node).includes(label))return node;
  for(const child of [node.props.children].flat(Infinity)){
    if(child&&typeof child==="object"&&"props" in child){
      try{return findAction(child as Element,label);}catch{/* Try the next branch. */}
    }
  }
  throw new Error(`Action not found: ${label}`);
}

test("entering capture opens camera without reading or decrypting the old draft",async()=>{
  const app=harness();let tree=app.render();await app.flush();tree=app.render();
  assert.equal(tree.type,"ReceiptCamera");
  assert.deepEqual(app.calls,{load:0,imageRestore:0,recognize:0,persist:0});
  assert.equal(tree.props.onResumeDraft,undefined);
});

test("a new capture starts recognition and displays processing before photo persistence completes",async()=>{
  const app=harness({complete:true});app.render();await app.flush();const camera=app.render();
  (camera.props.onCapture as (uri:string)=>void)("file:///new.jpg");
  await app.flush();const tree=app.render();
  assert.equal(app.calls.recognize,1);assert.equal(app.calls.persist,1);
  assert.notEqual(tree.type,"ReceiptCamera");
  assert.match(JSON.stringify(tree),/Đang đọc hóa đơn/);
  assert.doesNotMatch(JSON.stringify(tree),/Kiểm tra và tạo giao dịch/);
  app.finishPersist();await app.flush();
});

test("returning to the capture route opens camera while preserving explicit draft recovery",async()=>{
  const app=harness();app.render();await app.flush();const camera=app.render();
  (camera.props.onCapture as (uri:string)=>void)("file:///new.jpg");
  await app.flush();app.finishPersist();await app.flush();app.render();
  app.focus();const tree=app.render();
  assert.equal(tree.type,"ReceiptCamera");assert.equal(app.calls.load,0);
});

test("repeated library taps launch only one picker until cancellation, then allow retry",async()=>{
  let cancel!:(result:PickerResult)=>void;
  const app=harness({picker:()=>new Promise(resolve=>{cancel=resolve;})});
  app.render();await app.flush();const camera=app.render();
  const open=camera.props.onLibrary as ()=>void;
  open();open();await app.flush();
  assert.equal(app.pickerCalls.launch,1);
  assert.equal(app.pickerCalls.begin,1);
  cancel({canceled:true});await app.flush();
  assert.equal(app.pickerCalls.complete,1);
  assert.equal(app.render().type,"ReceiptCamera");
  open();await app.flush();
  assert.equal(app.pickerCalls.launch,2);
  cancel({canceled:true});await app.flush();
});

test("a rejected picker releases its attempt so another library selection can start",async()=>{
  let attempts=0;
  const app=harness({picker:async()=>{
    if(++attempts===1)throw new Error("Selected media unavailable");
    return {canceled:true};
  }});
  app.render();await app.flush();const camera=app.render();
  const open=camera.props.onLibrary as ()=>void;
  open();await app.flush();open();await app.flush();
  assert.deepEqual(app.pickerCalls,{launch:2,begin:2,complete:2});
  assert.equal(app.calls.recognize,0);
  assert.equal(app.render().type,"ReceiptCamera");
});

test("a library photo starts OCR once and keeps the picker locked through persistence",async()=>{
  const app=harness({complete:true,picker:async()=>({canceled:false,assets:[{uri:"file:///selected.jpg"}]})});
  app.render();await app.flush();const camera=app.render();
  const open=camera.props.onLibrary as ()=>void;
  open();await app.flush();open();await app.flush();
  assert.equal(app.pickerCalls.launch,1);
  assert.equal(app.calls.recognize,1);
  assert.equal(app.calls.persist,1);
  assert.match(JSON.stringify(app.render()),/Đang đọc hóa đơn/);
  app.finishPersist();await app.flush();
  assert.equal(app.pickerCalls.complete,1);
  assert.match(JSON.stringify(app.render()),/Kiểm tra và tạo giao dịch/);
});

async function scan(app: ReturnType<typeof harness>) {
  app.render();await app.flush();
  (app.render().props.onCapture as (uri:string)=>void)("file:///sample.jpg");
  app.finishPersist();await app.flush();
  return app.render();
}

function field(tree:Element,label:string):Element | undefined {
  if(tree.props.accessibilityLabel===label)return tree;
  for(const child of [tree.props.children].flat(Infinity)){
    if(child&&typeof child==="object"&&"props" in child){
      const match=field(child as Element,label);
      if(match)return match;
    }
  }
}

test("a complete device reading opens review without contacting the server",async()=>{
  const app=harness({complete:true});
  const tree=await scan(app);
  assert.deepEqual(app.aiEvents,["local"]);
  assert.equal(field(tree,"Tổng tiền hóa đơn")?.props.value,"1000");
});

test("automatic AI reading recovers an electronic receipt rejected by the local parser",async()=>{
  const app=harness({localEligible:false});
  const tree=await scan(app);
  assert.deepEqual(app.aiEvents,["local","allowance","consent","gemini"]);
  assert.equal(field(tree,"Tên cửa hàng hoặc nội dung hóa đơn")?.props.value,"Digital shop");
  assert.equal(field(tree,"Tổng tiền hóa đơn")?.props.value,"30000");
  assert.equal(field(tree,"Ngày hóa đơn")?.props.value,purchase.date);
  assert.match(JSON.stringify(tree),/29\/30/);
});

test("an unrecognized image remains ineligible when Gemini rejects it",async()=>{
  const app=harness({localEligible:false,result:{...purchase,isPurchaseDocument:false,documentType:"other",items:[],total:null}});
  const tree=await scan(app);
  assert.ok(app.aiEvents.includes("gemini"));
  assert.equal(field(tree,"Tổng tiền hóa đơn"),undefined);
});

test("no image is sent after a denied consent or without a monthly allowance",async()=>{
  for(const options of [{consent:false},{quota:{limit:0,used:0,remaining:0}},{quota:{limit:30,used:30,remaining:0}},{quota:null}]){
    const app=harness(options);
    const tree=await scan(app);
    assert.equal(field(tree,"Tổng tiền hóa đơn")?.props.value,"1000");
    assert.ok(!app.aiEvents.includes("gemini"));
    if("quota" in options)assert.ok(!app.aiEvents.includes("consent"));
  }
});

test("a missing Gemini date preserves the local date or defaults with a warning",async()=>{
  for(const localDate of ["2026-10-01",null]){
    const tree=await scan(harness({localDate,result:{...purchase,date:null}}));
    assert.equal(field(tree,"Ngày hóa đơn")?.props.value,localDate??"DEFAULT_TODAY");
    assert.equal(JSON.stringify(tree).includes("chưa đọc được trên ảnh"),!localDate);
  }
  const selected=await scan(harness({localDate:null,explicitDate:"2026-10-02",result:{...purchase,date:null}}));
  assert.equal(field(selected,"Ngày hóa đơn")?.props.value,"2026-10-02");
});

test("cancelling an AI reading discards a late provider response",async()=>{
  let finish!:()=>void;
  const app=harness({waitForAi:new Promise<void>(resolve=>{finish=resolve;})});
  const reading=await scan(app);
  assert.equal(reading.type,"CaptureReading");
  (reading.props.onCancel as ()=>void)();
  finish();await app.flush();
  assert.doesNotMatch(JSON.stringify(app.render()),/Digital shop/);
});

test("Gemini preserves local currency evidence and a new image resets it",async()=>{
  const app=harness({localRawText:"SHOP\nTOTAL 25 USD"});
  const review=await scan(app);
  assert.ok(app.aiEvents.includes("gemini"));
  assert.equal(findAction(review,"Kiểm tra và tạo giao dịch").props.disabled,true);
  assert.match(JSON.stringify(review),/ngoại tệ/);
  app.setLocalRawText("SHOP\nTOTAL 25000 VND");
  (findAction(review,"Chụp lại").props.onPress as ()=>void)();
  (app.render().props.onCapture as (uri:string)=>void)("file:///vnd.jpg");
  await app.flush();
  assert.equal(findAction(app.render(),"Kiểm tra và tạo giao dịch").props.disabled,false);
});
