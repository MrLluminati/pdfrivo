import { legalRequest } from '../legal-access.js';
import { pricePerInvoicePaise } from '../legal-pricing.js';
import { MSME } from './model.js';
import { MSMEReports } from './report.js';
import { MSMEXlsx } from './xlsx.js';
import './theme.css';

openWorkspace().then(account => { if (account) start(account); });

async function openWorkspace() {
  try {
    return await legalRequest('status');
  } catch (error) {
    if (error.status === 401) {
      location.replace('/legal-tools/msme/');
    } else {
      document.querySelector('#workspace-loading').textContent = error.message;
    }
    return null;
  }
}

function start(account) {
  const $ = selector => document.querySelector(selector);
  const root = $("#view");
  const dialog = $("#editor");
  const storeKey = 'pdfrivo.msme.v1.' + account.accountId;
  const pendingKey = storeKey + '.pending';
  const tabs = {overview:"Overview", invoices:"Invoices", receipts:"Receipts", rates:"Bank rates", reports:"Reports"};
  const entity = {invoices:"invoice", receipts:"receipt", rates:"bank rate"};
  const headings = {
    invoices:["date","invoice","amount","interestStart","creditDays"],
    receipts:["date","amount","reference"], rates:["date","bankRate","notice","sourceUrl"]
  };
  const requiredFields = {invoices:3, receipts:2, rates:2};
  const example = {
    invoices:["2026-01-15","INV-001","50000.00","","30"],
    receipts:["2026-03-21","20000.00","Bank transfer"],
    rates:["2025-12-05","5.50","RBI notice number",""]
  };
  const niceDate = new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"});
  const rupees = new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2});
  const countFmt = new Intl.NumberFormat("en-IN");
  const fmtDate = value => niceDate.format(new Date(value+"T00:00:00Z"));
  const formatDay = n => niceDate.format(new Date(n * MSME.dayMs));
  const formatRate = n => n.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:6})+"%";
  const money = amount => amount === undefined ? "—" : rupees.format(amount);
  const fromPaise = amount => amount === undefined ? undefined : amount/100;
  const pMoney = amount => money(fromPaise(amount));
  const attrMap = {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => attrMap[ch]);
  const btn = (label,action,extra="",kind="button") =>
    '<button type="button" class="'+kind+'" data-action="'+action+'" '+extra+'>'+label+'</button>';
  const attrId = id => 'data-id="'+esc(id)+'"';
  const pill = (text,cls="") => '<span class="pill '+cls+'">'+text+'</span>';
  const sorted = rows => [...rows].sort((a,b)=>a.date.localeCompare(b.date));
  let state=loadState(), page=1, search="", filter="all", submitDialog=null, toastTimer, result, activeTab;
  let pendingRun = null, confirming = false;
  let checkingCheckout = false;
  const confirmed = new Map();
  const pageSize=12;

  function loadState() {
    try {
      const saved=JSON.parse(localStorage.getItem(storeKey)||"null");
      if(saved?.matters?.length){
        const matters=saved.matters.map(item=>({...MSME.normalizeMatter(item),id:item.id}));
        if(matters.every(item=>typeof item.id==="string")) return {
          matters,active:matters.some(item=>item.id===saved.active)?saved.active:matters[0].id
        };
      }
    } catch { /* Browser storage may be unavailable. */ }
    const blank=MSME.normalizeMatter({
      name:"Untitled matter", asOf:today(), creditDays:15, invoices:[], receipts:[], rates:[]
    });
    return {matters:[blank],active:blank.id};
  }
  const current=()=>state.matters.find(item=>item.id===state.active);
  function persist(){
    let saved=false;
    try { localStorage.setItem(storeKey,JSON.stringify(state)); saved=true; } catch { /* Allow backup instead. */ }
    $("#storage-text").textContent=saved?"Saved in this browser":"Download a backup to save";
    return saved;
  }
  function toast(message,error=false){
    const el=$("#toast");
    el.textContent=message; el.classList.toggle("failed",error); el.hidden=false;
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>{el.hidden=true;},4200);
  }
  function selectedTab(){
    const key=location.hash.slice(1);
    return Object.hasOwn(tabs,key)?key:"overview";
  }
  function update(){
    const m=current(), tab=selectedTab();
    if(tab!==activeTab){page=1;activeTab=tab;}
    const saved = confirmed.get(m.id);
    const entries = m.invoices.filter(row => row.date <= m.asOf).length;
    const ready = saved && saved.snapshot === calculationSnapshot(m);
    result = ready ? saved.result : { error: entries ? "Request the result to see interest and reports." : "Add an invoice dated on or before the calculation date." };
    const price = money(entries * pricePerInvoicePaise / 100);
    $("#entries-status").textContent = ready ? "Result unlocked · PDF and Excel reports available" : checkingCheckout
      ? "Checking payment…"
      : !entries ? "Enter invoices for free. Pay when you get the result."
      : account.balance >= entries ? countFmt.format(entries) + " prepaid " + (entries === 1 ? "entry" : "entries") + " for this result · " + countFmt.format(account.balance) + " available"
      : price + " for " + countFmt.format(entries) + (entries === 1 ? " invoice" : " invoices") + " · Pay when you get the result";
    $("#run-calculation").disabled = confirming || checkingCheckout || !entries || !!ready;
    $("#matter-select").replaceChildren(...state.matters.map(item=>new Option(item.name,item.id,false,item.id===m.id)));
    $("#view-label").textContent=tabs[tab];
    document.querySelectorAll(".nav-item").forEach(link=>{
      if(link.hash==="#"+tab)link.setAttribute("aria-current","page");
      else link.removeAttribute("aria-current");
    });
    $("#matter-title").textContent=m.name;
    $("#respondent").textContent=m.respondent?"v. "+m.respondent:"";
    $("#respondent").hidden=!m.respondent;
    $("#demo-banner").hidden=!m.demo;
    $("#cutoff").value=m.asOf;
    $("#credit-label").textContent=m.creditDays===null?"Set credit period":m.creditDays+"-day default";
    $("#headline-status").textContent=result.error || (result.unapplied?pMoney(result.unapplied)+" remains unapplied.":"");
    $("#header-export").hidden=tab==="reports";
    $("#header-export").disabled=tab==="rates"?m.rates.length===0:tab==="receipts"?m.receipts.length===0:m.invoices.length===0;
    if(tab==="overview")renderOverview(m);
    else if(tab==="invoices")renderInvoices(m);
    else if(tab==="receipts")renderReceipts(m);
    else if(tab==="rates")renderRates(m);
    else renderReports(m);
  }
  function num(value,css=""){return '<td class="num '+css+'">'+value+'</td>';}
  function rowTools(id,detail=false){
    return num('<span class="row-actions">'+(detail?btn("Allocation","detail",attrId(id),"text-action"):"")+
      btn("Edit","edit-record",attrId(id),"text-action")+"</span>");
  }
  function table(columns,content,label){
    const head=columns.map(item=>{
      const [name,right]=Array.isArray(item)?item:[item,false];
      return '<th scope="col"'+(right?' class="num"':"")+'>'+esc(name)+'</th>';
    }).join("");
    return '<div class="table-wrap"><table aria-label="'+esc(label)+'"><thead><tr>'+head+'</tr></thead><tbody>'+content+'</tbody></table></div>';
  }
  function statusFor(row){
    if(result.error)return pill("Recorded","gray");
    if(row.excluded)return pill("After cutoff","gray");
    if(row.balance===0)return pill("Paid");
    return row.paid?pill("Part paid","warn"):pill("Open","gray");
  }
  const invoiceRows=m=>result.rows||sorted(m.invoices);
  function metric(label,value,sub,strong=false){
    return '<article class="metric'+(strong?" strong":"")+'"><p class="label">'+label+
      '</p><strong class="amount">'+value+'</strong><p class="caption">'+sub+'</p></article>';
  }
  function renderOverview(m){
    const complete=!result.error;
    const open=complete?result.rows.filter(row=>!row.excluded&&row.balance>0).length:0;
    const receipts=(result.receipts||sorted(m.receipts)).filter(row=>row.date<=m.asOf);
    const meter=result.totalInterest?Math.min(100,Math.max(0,result.openInterest/result.totalInterest*100)):0;
    const latest=receipts.slice(-3).reverse().map(row=>
      '<li><div>'+(complete?btn(fmtDate(row.date),"detail",attrId(row.id),"text-action")+
      ' <span class="inline-note">'+(row.unapplied?"Unapplied balance":"Applied")+'</span>':fmtDate(row.date))+
      '</div><strong>'+pMoney(row.paise)+'</strong></li>'
    ).join("");
    const preview=invoiceRows(m).slice(0,5).map(row=>
      '<tr><td class="code">'+esc(row.invoice)+'</td><td>'+fmtDate(row.date)+'</td>'+
      num(pMoney(row.paise))+num(pMoney(row.excluded?undefined:row.balance))+num(money(row.totalInterest))+
      '<td>'+statusFor(row)+'</td></tr>'
    ).join("");
    root.innerHTML =
      '<section class="metrics" aria-label="Amounts due">'+
      metric("Outstanding principal",pMoney(result.principal),complete?countFmt.format(open)+" open invoices":"Principal balance at cutoff")+
      metric("Total interest",money(result.totalInterest),"On paid and outstanding principal")+
      metric("Total due",money(result.totalDue),"Outstanding principal + interest",true)+
      '</section><div class="dashboard-grid">'+
      '<section class="panel"><div class="panel-head"><h2>Interest breakdown</h2></div><div class="panel-body">'+
      '<div class="chart" aria-hidden="true">'+(result.totalInterest?'<span class="open" style="width:'+meter+
      '%"></span><span class="settled" style="width:'+(100-meter)+'%"></span>':"")+'</div>'+
      '<dl class="breakdown"><div><dt><span class="key"></span>On outstanding principal</dt><dd>'+money(result.openInterest)+
      '</dd></div><div><dt><span class="key settled"></span>To receipt dates</dt><dd>'+money(result.settledInterest)+'</dd></div></dl>'+
      '<p class="method-note">Three times the RBI bank rate, using the calculator’s monthly compounding and actual days over 365. '+
      '<a href="https://www.indiacode.nic.in/bitstream/123456789/5872/1/a2006-27.pdf#page=9" target="_blank" rel="noopener noreferrer">MSMED Act, sections 15–16</a></p></div></section>'+
      '<section class="panel"><div class="panel-head"><div><h2>Receipts at cutoff</h2><p class="panel-subtitle">'+
      (complete?pMoney(result.applied)+" applied to principal":"Oldest eligible invoice first")+
      '</p></div><a class="text-action" href="#receipts">View receipts <span aria-hidden="true">→</span></a></div><div class="panel-body">'+
      (latest?'<ul class="recent-receipts">'+latest+'</ul>':'<p class="inline-note">No receipts through the calculation date.</p>')+'</div></section></div>'+
      '<section class="panel"><div class="panel-head"><div><h2>Invoice schedule</h2><p class="panel-subtitle">'+
      countFmt.format(m.invoices.length)+' invoices recorded</p></div><a class="text-action" href="#invoices">View invoices <span aria-hidden="true">→</span></a></div>'+
      (preview?table(["Invoice","Invoice date",["Invoice amount",true],["Principal outstanding",true],["Interest",true],"Status"],preview,"Invoice schedule"):
      '<p class="empty">Add invoices to see the schedule.</p>')+'</section>';
  }
  function viewButtons(type, extra=""){
    return '<div class="row-actions">'+extra+btn("Import CSV","import-csv")+btn("+ Add "+entity[type],"add-record","","button primary")+'</div>';
  }
  function renderInvoices(m){
    root.innerHTML='<section class="panel"><div class="panel-head"><div><h2>Invoices</h2><p class="panel-subtitle">Principal, receipts and interest for each invoice.</p></div>'+
      viewButtons("invoices",m.invoices.length?btn("Edit credit periods","edit-credit-periods"):"")+'</div><div class="table-controls"><label class="sr-only" for="search">Search invoices</label>'+
      '<input type="search" id="search" placeholder="Search invoice number" value="'+esc(search)+'">'+
      '<label class="sr-only" for="invoice-filter">Invoice status</label><select id="invoice-filter">'+
      [["all","All invoices"],["open","Outstanding"],["paid","Paid"],["future","After cutoff"]].map(([key,label])=>
        '<option value="'+key+'"'+(key===filter?" selected":"")+(key!=="all"&&result.error?" disabled":"")+'>'+label+'</option>'
      ).join("")+'</select></div><div id="invoice-table"></div></section>';
    refreshInvoices(m);
  }
  function refreshInvoices(m){
    const records=invoiceRows(m).filter(row=>{
      if(!row.invoice.toLowerCase().includes(search.toLowerCase().trim()))return false;
      if(filter==="all"||result.error)return true;
      if(filter==="future")return row.excluded;
      return !row.excluded&&(filter==="paid"?row.balance===0:row.balance>0);
    });
    page=Math.min(page,Math.max(1,Math.ceil(records.length/pageSize)));
    const start=(page-1)*pageSize,end=Math.min(records.length,start+pageSize);
    const items=records.slice(start,end).map(row=>{
      const show=!result.error&&!row.excluded;
      const startDay=row.begins??MSME.interestDay(row,m.creditDays);
      const starts=startDay===null?"—":formatDay(startDay);
      return '<tr><td class="code">'+esc(row.invoice)+'</td><td>'+fmtDate(row.date)+'</td><td>'+creditDescription(row,m.creditDays)+'</td><td>'+starts+'</td>'+
        num(pMoney(row.paise))+num(show?pMoney(row.paid):"—")+num(show?pMoney(row.balance):"—")+
        num(show?money(row.paidInterest):"—")+num(show?money(row.outstandingInterest):"—")+
        num(show?money(row.total):"—","code")+'<td>'+statusFor(row)+'</td>'+rowTools(row.id)+'</tr>';
    }).join("");
    const counter=records.length?(start+1)+"–"+end+" of "+records.length:"0 invoices";
    $("#invoice-table").innerHTML=(items?table(["Invoice","Invoice date","Credit period","Interest starts",["Principal",true],["Paid",true],
      ["Outstanding",true],["Interest to receipts",true],["Interest on balance",true],["Total due",true],"Status",["Action",true]],items,"Invoice calculations"):
      '<p class="empty">'+(m.invoices.length?"No invoices match this search.":"Add an invoice or import a CSV to begin.")+'</p>')+
      '<div class="pagination"><span>'+counter+'</span><div class="pagination-actions">'+btn("Previous","prev",page<=1?"disabled":"")+
      btn("Next","next",end>=records.length?"disabled":"")+'</div></div>';
  }


  function renderReceipts(m){
    const items=(result.receipts||sorted(m.receipts)).map(row=>{
      const show=!result.error&&!row.excluded;
      const treatment=result.error?pill("Recorded","gray"):row.excluded?pill("After cutoff","gray"):
        row.unapplied?pill("Unapplied balance","warn"):pill("Applied");
      return '<tr><td class="code">'+fmtDate(row.date)+'</td><td>'+esc(row.reference||"—")+'</td>'+num(pMoney(row.paise))+
        num(show?pMoney(row.applied):"—")+num(show?money(row.interest):"—")+num(show?pMoney(row.unapplied):"—")+
        '<td>'+treatment+'</td>'+rowTools(row.id,show)+'</tr>';
    }).join("");
    root.innerHTML='<section class="panel"><div class="panel-head"><div><h2>Receipts</h2><p class="panel-subtitle">Payments are applied to the oldest invoice open on the receipt date.</p></div>'+
      viewButtons("receipts")+'</div>'+(items?table(["Date","Reference",["Received",true],["Principal applied",true],
      ["Interest to receipt",true],["Unapplied",true],"Treatment",["Actions",true]],items,"Payment receipts"):
      '<p class="empty">No receipts recorded for this matter.</p>')+'</section>';
  }
  function renderRates(m){
    const items=sorted(m.rates).map(row=>'<tr><td class="code">'+fmtDate(row.date)+'</td><td>'+(row.sourceUrl?'<a href="'+esc(row.sourceUrl)+'" target="_blank" rel="noopener noreferrer">'+esc(row.notice||"Source")+"</a>":esc(row.notice||"—"))+'</td>'+
      num(formatRate(row.bankRate))+num(formatRate(row.bankRate*3))+rowTools(row.id)+'</tr>').join("");
    root.innerHTML='<section class="panel"><div class="panel-head"><div><h2>RBI bank rates</h2><p class="panel-subtitle">Enter the rate effective on the first interest date and each change through the cutoff.</p></div>'+
      viewButtons("rates")+'</div>'+(items?table(["Effective date","RBI notice",["Bank rate",true],["MSMED rate",true],
      ["Action",true]],items,"RBI rate schedule"):'<p class="empty">No bank rates entered for this matter.</p>')+
      '<div class="panel-body indented"><a class="text-action" href="https://rbi.org.in/scripts/Bs_viewcontent.aspx?Id=624" target="_blank" rel="noopener noreferrer">RBI bank-rate history ↗</a></div></section>';
  }

  function calculationSnapshot(matter) {
    // Record IDs are regenerated when a draft is reopened. They do not affect the calculation.
    return JSON.stringify(matter, (key, value) => key === "id" ? undefined : value) + matter.id;
  }

  async function digest(snapshot) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(snapshot));
    return hex(new Uint8Array(hash));
  }

  function hex(bytes) {
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function pendingCredit(signature) {
    let pending = pendingRun;
    if (!pending) {
      try { pending = JSON.parse(sessionStorage.getItem(pendingKey) || 'null'); } catch { /* Keep it in memory. */ }
    }
    return pending?.signature === signature ? pending.requestId : null;
  }

  function runReference(signature) {
    const reference = pendingCredit(signature);
    if (reference) return reference;
    pendingRun = { signature, requestId: crypto.randomUUID() };
    try { sessionStorage.setItem(pendingKey, JSON.stringify(pendingRun)); } catch { /* Keep it in memory. */ }
    return pendingRun.requestId;
  }

  async function calculateDialog({ returning = false } = {}) {
    if (checkingCheckout || confirming) return;
    const matter = current();
    const calculated = MSME.calculate(matter);
    if (calculated.error) {
      if (!returning) toast(calculated.error, true);
      return;
    }
    const entries = calculated.rows.filter(row => !row.excluded).length;
    if (!entries) return;
    const units = countFmt.format(entries) + (entries === 1 ? " entry" : " entries");
    const snapshot = calculationSnapshot(matter);
    checkingCheckout = true;
    update();
    const unlock = message => {
      confirmed.set(matter.id, { snapshot, result: calculated });
      return message;
    };
    try {
      const signature = await digest(snapshot);
      const checkoutKey = storeKey + '.checkout.' + signature;
      let payment;
      try { payment = JSON.parse(localStorage.getItem(checkoutKey) || 'null'); } catch { /* Free drafting still works. */ }
      if (payment) {
        const status = await legalRequest('checkout-check', payment);
        if (status.state === 'paid' && status.entries === entries) {
          toast(unlock("Payment verified. Your result is ready."));
          return;
        }
        if (status.state === 'closed') {
          localStorage.removeItem(checkoutKey);
          payment = null;
          if (returning) {
            toast("The payment request closed. Select Get result to request a new one.", true);
            return;
          }
        }
      } else if (returning) {
        toast("Open the original draft in this browser to check its payment.", true);
        return;
      }

      if (returning) {
        toast("Payment is still pending. Select Get result to check again.", true);
        return;
      }
      if (current() !== matter || calculationSnapshot(matter) !== snapshot) {
        toast("The draft changed. Select Get result again to price the current draft.", true);
        return;
      }
      if (!payment && (account.balance >= entries || pendingCredit(signature))) {
        showDialog("Use prepaid entries", "<p>Unlock the result and reports using <strong>" + units + "</strong> from your firm’s balance.</p>", async () => {
          try {
            const requestId = runReference(signature);
            const response = await legalRequest('calculate', { accountId: account.accountId, requestId, entries });
            if (response.entries !== entries || !Number.isInteger(response.balance)) throw new Error("The result could not be confirmed. Retry to check its status.");
            account.balance = response.balance;
            pendingRun = null;
            try { sessionStorage.removeItem(pendingKey); } catch { /* A retry remains idempotent. */ }
            return unlock("Result unlocked. " + units + " used.");
          } catch (error) {
            if (Number.isInteger(error.balance)) account.balance = error.balance;
            if (error.status === 402) {
              pendingRun = null;
              try { sessionStorage.removeItem(pendingKey); } catch { /* A closed request stays retryable. */ }
            }
            throw error;
          }
        }, { submitLabel: "Use " + units + " and get result" });
        return;
      }
      const amount = money(entries * pricePerInvoicePaise / 100);
      showDialog(payment ? "Payment pending" : "Pay to get result",
        "<p><strong>" + amount + "</strong> for " + countFmt.format(entries) + (entries === 1 ? " invoice" : " invoices") +
        ". Your result and reports will be available once payment is verified.</p>", async () => {
          if (current() !== matter || calculationSnapshot(matter) !== snapshot) throw new Error("The draft changed. Close this request and select Get result again.");
          if (!persist()) throw new Error("Enable browser storage before opening checkout so you can recover the result after paying.");
          payment ??= { requestId: crypto.randomUUID(), claimToken: hex(crypto.getRandomValues(new Uint8Array(32))), entries };
          localStorage.setItem(checkoutKey, JSON.stringify(payment));
          const response = await legalRequest('checkout-start', payment);
          if (response.state === 'paid' && response.entries === entries) return unlock("Payment verified. Your result is ready.");
          if (response.state !== 'pending' || !response.url) throw new Error("The payment link is unavailable. Close this request and try Get result again.");
          location.assign(response.url);
          return "Opening secure payment…";
        }, { submitLabel: payment ? "Continue to payment" : "Pay " + amount });
    } catch (error) {
      toast(error.message, true);
    } finally {
      checkingCheckout = false;
      update();
    }
  }
  function renderReports(){
    const available=!result.error;
    const disable=available?"":"disabled";
    const stats=available
      ? '<div class="report-stats"><div><span>Calculation date</span><strong>'+fmtDate(current().asOf)+'</strong></div>'+
        '<div><span>Total interest</span><strong>'+money(result.totalInterest)+'</strong></div>'+
        '<div><span>Total due</span><strong>'+money(result.totalDue)+'</strong></div></div>'
      : '<p class="empty">'+esc(result.error)+'</p>';
    root.innerHTML='<section class="panel"><div class="panel-head"><div><h2>Matter reports</h2>'+
      '<p class="panel-subtitle">Create a dated copy of the calculation for review or filing.</p></div></div>'+stats+'</section>'+
      '<div class="export-options"><article class="panel export-card"><h2>PDF annexure</h2>'+
      '<p>Case summary, invoice schedule, receipts, payment allocations and the RBI rate table.</p>'+
      btn("Print / save PDF","report-pdf",disable,"button primary")+
      '<p class="inline-note">Choose Save as PDF in the print dialog.</p></article>'+
      '<article class="panel export-card"><h2>Excel calculation report</h2>'+
      '<p>Includes the same schedules plus a rate-period audit showing the opening base, rate, days and interest for each portion.</p>'+
      btn("Download Excel","report-xlsx",disable,"button primary")+'</article></div>';
  }

  function printReport(){
    if(result.error)return;
    try {
      MSMEReports.print(MSMEReports.snapshot(current(),result));
    } catch(error) { toast(error.message,true); }
  }
  async function exportExcel(button){
    if(result.error||button.disabled)return;
    button.disabled=true;
    button.textContent="Preparing Excel…";
    try {
      const report=MSMEReports.snapshot(current(),result,true);
      const bytes=await MSMEXlsx.workbook(report);
      download(filename(report.name)+"-MSME-interest-"+report.asOf+".xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",bytes);
      toast("Excel report downloaded.");
    } catch(error) {
      toast(error.message,true);
    } finally {
      button.disabled=false;
      button.textContent="Download Excel";
    }
  }


  function field(label,name,value="",options={}){
    const {type="text",required=false,extra=""}=options;
    return '<label class="field"><span>'+label+'</span><input type="'+type+'" name="'+name+'" value="'+esc(value)+
      '"'+(required?" required":"")+' '+extra+'></label>';
  }
  function dateField(label,name,value,required=true){
    return field(label,name,value,{type:"date",required,extra:'min="1900-01-01" max="9999-12-31"'});
  }
  function today(){
    const parts=Object.fromEntries(new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",year:"numeric",
      month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(({type,value})=>[type,value]));
    return parts.year+"-"+parts.month+"-"+parts.day;
  }
  function showDialog(title,fields,submit,options={}){
    const {submitLabel="Save",danger=false,wide=false,extra=""}=options;
    $("#dialog-title").textContent=title;
    $("#dialog-fields").innerHTML=fields;
    $("#dialog-error").hidden=true;
    $("#dialog-actions").innerHTML=extra+(extra?'<span class="flex-spacer"></span>':"")+
      btn(submit?"Cancel":"Close","close")+
      (submit?'<button type="submit" class="button '+(danger?"danger":"primary")+'">'+submitLabel+'</button>':"");
    dialog.classList.toggle("wide",wide);
    submitDialog=submit;
    if(!dialog.open)dialog.showModal();
  }
  function matterDialog(create){
    const m=create?{name:"",respondent:"",asOf:today(),creditDays:null}:current();
    showDialog(create?"New matter":"Matter settings",
      field("Matter name","name",m.name,{required:true,extra:'maxlength="240" placeholder="Supplier or case name"'})+
      field("Respondent","respondent",m.respondent,{extra:'maxlength="240"'})+
      field("Matter reference (optional)","reference",m.reference,{extra:'maxlength="240"'})+
      '<div class="form-grid">'+dateField("Calculation date","asOf",m.asOf)+
      field("Default credit days","creditDays",m.creditDays??"",{type:"number",extra:'min="0" max="45" step="1"'})+'</div>'+
      '<p class="inline-note">If an invoice uses different credit terms, choose its own period or specific interest start date.</p>',
      values=>{
        const data=MSME.settings(values);
        if(create){
          const entry={id:MSME.id(),...data,invoices:[],receipts:[],rates:[]};
          state.matters.push(entry);
          selectMatter(entry.id,true);
        } else Object.assign(m,data);
        return create?"Matter created.":"Matter settings saved.";
      },{submitLabel:create?"Create matter":"Save settings"});
  }
  function creditMode(invoice) {
    return invoice.interestStart ? "date" : String(invoice.creditDays ?? "");
  }

  function creditOptions(selected, defaultDays, includeDate = true) {
    const {min,max}=MSME.invoiceCreditRange;
    const options=[["","Matter default"+(defaultDays===null?"":" ("+defaultDays+" days)")]];
    for (let n=min;n<=max;n++) options.push([String(n),n+" days"]);
    if(includeDate)options.push(["date","Specific interest start date"]);
    return options.map(([key,label])=>'<option value="'+key+'"'+(selected===key?' selected':'')+'>'+label+'</option>').join("");
  }

  function creditTerm(invoice, mode, date) {
    if(mode==="date"&&!date)throw new Error("Enter a specific interest start date.");
    return MSME.invoiceTerm({date:invoice.date,creditDays:mode==="date"?"":mode,interestStart:mode==="date"?date:""});
  }

  function creditDescription(invoice, defaultDays) {
    if(invoice.interestStart)return "Specific date";
    if(invoice.creditDays!==null&&invoice.creditDays!==undefined)return invoice.creditDays+" days";
    return defaultDays===null?"Matter default":defaultDays+" days (default)";
  }

  function invoiceCreditFields(row) {
    return '<label class="field"><span>Credit period</span><select name="creditMode" id="invoice-credit-mode" aria-label="Credit period">'+
      creditOptions(creditMode(row),current().creditDays)+'</select></label>'+
      '<div id="invoice-specific-start">'+dateField("Specific interest start date","interestStart",row.interestStart??"")+'</div>'+
      '<p class="inline-note" id="invoice-start-preview" aria-live="polite"></p>';
  }

  function watchInvoiceCredit() {
    const mode=$("#invoice-credit-mode");
    const date=$("#dialog-fields input[name=date]");
    const specific=$("#invoice-specific-start");
    const start=specific.querySelector("input");
    const preview=$("#invoice-start-preview");
    function refresh(){
      specific.hidden=mode.value!=="date";
      start.disabled=specific.hidden;
      if(!MSME.dateOk(date.value)){
        preview.textContent="Credit days are counted from the invoice date.";
        return;
      }
      try{
        const term=creditTerm({date:date.value},mode.value,start.value);
        const calculated=MSME.interestDay({date:date.value,...term},current().creditDays);
        preview.textContent=calculated===null?"Set a matter default or choose a credit period for this invoice.":"Interest starts on "+formatDay(calculated)+".";
      }catch(error){preview.textContent=error.message;}
    }
    for(const input of [mode,date,start])input.addEventListener("input",refresh);
    refresh();
  }

  function creditPeriodsDialog(){
    const m=current();
    if(!m.invoices.length)return;
    const draft=new Map(sorted(m.invoices).map(invoice=>[invoice.id,{
      invoice,mode:creditMode(invoice),start:invoice.interestStart,selected:false
    }]));
    showDialog("Edit invoice credit periods",
      '<p class="inline-note">Choose a period for each invoice, or select several invoices and apply one period. Credit days are counted from the invoice date. Interest starts the day after the credit period ends.</p>'+
      '<div class="credit-bulk-bar"><label class="field"><span>Find invoices</span><input type="search" id="credit-search" placeholder="Invoice number"></label>'+
      '<label class="field"><span>Set period for selected</span><select id="credit-bulk" aria-label="Set period for selected"><option value="choose" disabled selected>Choose a period</option>'+creditOptions("choose",m.creditDays,false)+'</select></label>'+
      '<button class="button" type="button" id="credit-apply">Apply to selected</button></div>'+
      '<p class="inline-note" id="credit-count" role="status"></p>'+
      '<div class="credit-table table-wrap"><table aria-label="Invoice credit periods"><thead><tr>'+
      '<th><label class="credit-select-label"><input type="checkbox" id="credit-select-shown" aria-label="Select shown invoices"><span>Select shown</span></label></th>'+
      '<th scope="col">Invoice</th><th scope="col">Invoice date</th><th scope="col">Credit period</th><th scope="col">Interest starts</th>'+
      '</tr></thead><tbody id="credit-rows"></tbody></table></div>',
      ()=>{
        let changed=0;
        const invoices=m.invoices.map(invoice=>{
          const entry=draft.get(invoice.id);
          try{
            const term=creditTerm(invoice,entry.mode,entry.start);
            if(term.creditDays!==(invoice.creditDays??null)||term.interestStart!==(invoice.interestStart??""))changed++;
            return {...invoice,...term};
          }catch(error){throw new Error(invoice.invoice+": "+error.message);}
        });
        m.invoices=invoices;
        return changed===0?"Credit periods checked.":changed===1?"Updated 1 invoice.":"Updated "+changed+" invoices.";
      },{submitLabel:"Save credit periods",wide:true});

    const search=$("#credit-search");
    const shownCheckbox=$("#credit-select-shown");
    const apply=$("#credit-apply");
    const bulkPeriod=$("#credit-bulk");
    const rows=$("#credit-rows");
    function shown(){
      const query=search.value.trim().toLowerCase();
      return [...draft.values()].filter(({invoice})=>invoice.invoice.toLowerCase().includes(query));
    }
    function describeStart(entry){
      try{
        const term=creditTerm(entry.invoice,entry.mode,entry.start);
        const value=MSME.interestDay({...entry.invoice,...term},m.creditDays);
        return value===null?"—":formatDay(value);
      }catch{return "—";}
    }
    function syncSelection(){
      const visible=shown();
      const checked=visible.filter(entry=>entry.selected).length;
      const count=[...draft.values()].filter(entry=>entry.selected).length;
      shownCheckbox.checked=visible.length>0&&checked===visible.length;
      shownCheckbox.indeterminate=checked>0&&checked<visible.length;
      shownCheckbox.disabled=visible.length===0;
      apply.disabled=count===0||bulkPeriod.value==="choose";
      $("#credit-count").textContent=count+" selected"+(count>checked?" ("+(count-checked)+" hidden by search)":"")+". Applying a period replaces a specific start date on those invoices.";
    }
    function renderRows(){
      rows.innerHTML=shown().map(entry=>{
        const {invoice}=entry;
        const label=esc(invoice.invoice);
        return '<tr data-key="'+esc(invoice.id)+'"><td><input type="checkbox" class="credit-check" aria-label="Select '+label+'"'+
          (entry.selected?" checked":"")+'></td><td class="code">'+label+'</td><td>'+fmtDate(invoice.date)+'</td><td>'+
          '<select class="credit-mode" aria-label="Credit period for '+label+'">'+creditOptions(entry.mode,m.creditDays)+'</select></td>'+
          '<td><span class="credit-preview"'+(entry.mode==="date"?" hidden":"")+'>'+describeStart(entry)+'</span>'+
          '<input class="credit-start" type="date" aria-label="Interest start date for '+label+'" min="'+esc(invoice.date)+
          '" max="9999-12-31" value="'+esc(entry.start)+'"'+(entry.mode==="date"?"":" hidden disabled")+'></td></tr>';
      }).join("")||'<tr><td colspan="5">No invoices match this search.</td></tr>';
      syncSelection();
    }
    rows.addEventListener("change",event=>{
      const entry=draft.get(event.target.closest("tr")?.dataset.key);
      if(!entry)return;
      if(event.target.matches(".credit-check")){
        entry.selected=event.target.checked;
        syncSelection();
      }
      if(event.target.matches(".credit-mode")){
        entry.mode=event.target.value;
        const tr=event.target.closest("tr");
        const specific=entry.mode==="date";
        const preview=tr.querySelector(".credit-preview");
        const input=tr.querySelector(".credit-start");
        input.hidden=input.disabled=!specific;
        preview.hidden=specific;
        preview.textContent=describeStart(entry);
      }
    });
    rows.addEventListener("input",event=>{
      if(event.target.matches(".credit-start"))draft.get(event.target.closest("tr").dataset.key).start=event.target.value;
    });
    search.addEventListener("input",renderRows);
    shownCheckbox.addEventListener("change",()=>{
      for(const entry of shown())entry.selected=shownCheckbox.checked;
      renderRows();
      shownCheckbox.focus();
    });
    bulkPeriod.addEventListener("change",syncSelection);
    apply.addEventListener("click",()=>{
      for(const entry of draft.values())if(entry.selected)entry.mode=bulkPeriod.value;
      renderRows();
    });
    renderRows();
  }


  function recordDialog(type,existing){
    const row=existing??{};
    const amount=field("Amount in rupees","amount",row.paise===undefined?"":MSME.paiseDecimal(row.paise),
      {required:true,extra:'inputmode="decimal" placeholder="50000.00"'});
    const date=dateField(type==="rates"?"Effective date":type==="receipts"?"Receipt date":"Invoice date","date",row.date??"");
    let fields;
    if(type==="invoices")fields=field("Invoice number","invoice",row.invoice,{required:true,extra:'maxlength="100"'})+
      '<div class="form-grid">'+date+amount+'</div>'+invoiceCreditFields(row);
    if(type==="receipts")fields='<div class="form-grid">'+date+amount+'</div>'+field("Receipt reference","reference",row.reference);
    if(type==="rates")fields='<div class="form-grid">'+date+
      field("Bank rate (%)","bankRate",row.bankRate??"",{required:true,extra:'inputmode="decimal" placeholder="5.50"'})+
      '</div>'+field("RBI notice number or reference","notice",row.notice)+
      field("Source link (optional)","sourceUrl",row.sourceUrl,{type:"url",extra:'placeholder="https://..."' });
    showDialog((existing?"Edit ":"Add ")+entity[type],fields,values=>{
      const m=current();
      const fields=type==="invoices"?{...values,...creditTerm(values,values.creditMode,values.interestStart)}:values;
      const item=MSME.record(type,fields,existing?.id);
      const records=existing?m[type].map(value=>value.id===existing.id?item:value):[...m[type],item];
      MSME.ensureUnique(type,records);
      m[type]=records;
      return existing?"Changes saved.":"Record added.";
    },{extra:existing?btn("Remove "+entity[type],"remove-record",attrId(existing.id),"text-action"):""});
    if(type==="invoices")watchInvoiceCredit();
  }
  function removeDialog(type,id){
    const m=current(), target=m[type].find(row=>row.id===id);
    if(!target)return;
    showDialog("Remove "+entity[type]+"?",'<p>The record for <strong>'+esc(target.invoice||fmtDate(target.date))+
      '</strong> will be removed from this matter and the calculation will update.</p>',
      ()=>{m[type]=m[type].filter(row=>row.id!==id); return "Record removed.";},{submitLabel:"Remove",danger:true});
  }
  function receiptDialog(id){
    const row=result.receipts?.find(item=>item.id===id);
    if(!row)return;
    const items=row.allocations.map(item=>'<tr><td class="code">'+esc(item.invoice)+'</td><td>'+fmtDate(item.date)+
      '</td>'+num(pMoney(item.amount))+num(money(item.interest))+'</tr>').join("");
    showDialog("Receipt allocation · "+fmtDate(row.date),
      '<p class="inline-note">'+pMoney(row.applied)+" applied. "+pMoney(row.unapplied)+' unapplied.</p><div class="indented">'+
      (items?table(["Invoice","Invoice date",["Principal applied",true],["Interest to receipt",true]],items,"Receipt allocation detail"):
      '<p class="empty">No invoice principal was applied.</p>')+'</div>',null,{wide:true});
  }

  function csvData(rows){
    return rows.map(row=>row.map(value=>{
      let cell=String(value??"");
      if(typeof value==="string"&&/^[\s]*[=+\-@]/.test(cell))cell="'"+cell;
      return /[,"\r\n]/.test(cell)?'"'+cell.replaceAll('"','""')+'"':cell;
    }).join(",")).join("\r\n")+"\r\n";
  }
  function filename(value){
    return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g," ").trim().replace(/\s+/g,"-").slice(0,90)||"msme-matter";
  }
  function download(name,type,body){
    const url=URL.createObjectURL(new Blob([body],{type}));
    const anchor=document.createElement("a");
    anchor.href=url; anchor.download=name;
    document.body.append(anchor);anchor.click();anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const printed=n=>n===undefined?"":n.toFixed(2);
  function exportCsv(){
    const m=current(), tab=selectedTab();
    let target, rows;
    if(tab==="receipts"){
      target="receipts";
      rows=[["date","reference","amount","principalApplied","interestToReceipt","unapplied","cutoff"],
        ...(result.receipts||sorted(m.receipts)).map(r=>[
          r.date,r.reference,printed(r.paise/100),printed(r.excluded?undefined:fromPaise(r.applied)),printed(r.excluded?undefined:r.interest),
          printed(r.excluded?undefined:fromPaise(r.unapplied)),m.asOf
        ])];
    }else if(tab==="rates"){
      target="bank-rates";
      rows=[headings.rates,...sorted(m.rates).map(row=>[row.date,row.bankRate,row.notice,row.sourceUrl])];
    }else{
      target="invoice-calculation";
      rows=[["date","invoice","amount","interestStart","principalApplied","outstandingPrincipal","interestToReceipts",
        "interestOnOutstanding","totalInterest","totalDue","status","cutoff","creditDays","interestStartOverride"],...invoiceRows(m).map(r=>{
        const show=!result.error&&!r.excluded;
        const startDay=r.begins??MSME.interestDay(r,m.creditDays);
        const start=startDay===null?"":new Date(startDay*MSME.dayMs).toISOString().slice(0,10);
        return [r.date,r.invoice,printed(r.paise/100),start,printed(show?r.paid/100:undefined),
          printed(show?r.balance/100:undefined),printed(show?r.paidInterest:undefined),printed(show?r.outstandingInterest:undefined),
          printed(r.totalInterest),printed(r.total),
          result.error?"Recorded":r.excluded?"After cutoff":r.balance===0?"Paid":r.paid?"Part paid":"Open",m.asOf,r.creditDays??"",r.interestStart];
      })];
    }
    download(filename(m.name)+"-"+target+".csv","text/csv;charset=utf-8","\uFEFF"+csvData(rows));
    toast("CSV downloaded.");
  }


  function importDialog(type){
    const columns=headings[type];
    const hint='<p class="inline-note">Use ISO dates such as 2026-01-15. The CSV header should contain <strong>'+
      columns.join(", ")+'</strong>. Columns after the required fields are optional.</p>'+
      (type==="invoices"?'<p class="inline-note">Use creditDays (15–45) or interestStart for an invoice with its own terms.</p>':"");
    showDialog("Import "+tabs[type].toLowerCase(),hint+
      '<label class="field indented"><span>CSV file</span><input type="file" id="csv-file" accept=".csv,.tsv,text/csv,text/tab-separated-values"></label>'+
      '<label class="field"><span>Or paste CSV / tab-separated rows</span><textarea name="csv" id="csv-paste" spellcheck="false" placeholder="'+
      esc(columns.join(",")+"\n"+example[type].join(","))+'"></textarea></label>',
      values=>{
        const [header,...incoming]=MSME.parseCsv(values.csv);
        const index=new Map(header.map((name,j)=>[name.trim().toLowerCase(),j]));
        if(index.size!==header.length||columns.slice(0,requiredFields[type]).some(key=>!index.has(key.toLowerCase()))){
          throw new Error("Use the specified headers. Download the template to check the format.");
        }
        const records=incoming.map((row,j)=>{
          const fields=Object.fromEntries(columns.map(key=>[key,row[index.get(key.toLowerCase())]??""]));
          if(type==="invoices"&&index.has("intereststartoverride")){
            fields.interestStart=row[index.get("intereststartoverride")]??"";
          }
          try { return MSME.record(type,fields); }
          catch(error){throw new Error("CSV row "+(j+2)+": "+error.message);}
        });
        const m=current(), combined=[...m[type],...records];
        MSME.ensureUnique(type,combined);
        m[type]=combined;
        return records.length+" "+tabs[type].toLowerCase()+" imported.";
      },{submitLabel:"Import records",extra:btn("Download CSV template","csv-template","","text-action")}
    );
    $("#csv-file").addEventListener("change",async event=>{
      try {
        const picked=event.target.files[0];
        const paste=$("#csv-paste");
        if(picked&&paste)paste.value=await picked.text();
      }catch{
        $("#dialog-error").textContent="The selected CSV could not be read.";
        $("#dialog-error").hidden=false;
      }
    });
  }
  function selectMatter(id,goOverview){
    state.active=id;
    page=1; search=""; filter="all";
    if(goOverview)location.hash="#overview";
  }
  document.addEventListener("click",event=>{
    const control=event.target.closest("[data-action]");
    if(!control)return;
    const type=selectedTab(), id=control.dataset.id;
    switch(control.dataset.action){
      case "new": matterDialog(true); break;
      case "edit-matter": matterDialog(false); break;
      case "calculate": calculateDialog(); break;
      case "sign-out":
        legalRequest('sign-out', {}).then(() => location.replace('/legal-tools/msme/')).catch(error => toast(error.message, true));
        break;
      case "add-record": recordDialog(type); break;
      case "edit-credit-periods": creditPeriodsDialog(); break;
      case "edit-record": recordDialog(type,current()[type].find(row=>row.id===id)); break;
      case "remove-record": removeDialog(type,id); break;
      case "detail": receiptDialog(id); break;
      case "export": exportCsv(); break;
      case "report-pdf": printReport(); break;
      case "report-xlsx": exportExcel(control); break;
      case "import-csv": importDialog(type); break;
      case "csv-template": download("msme-"+type+"-template.csv","text/csv;charset=utf-8","\uFEFF"+csvData([headings[type]])); break;
      case "next": page++; refreshInvoices(current()); break;
      case "prev": page--; refreshInvoices(current()); break;
      case "backup":
        download(filename(current().name)+"-matter.json","application/json",JSON.stringify({version:1,matter:current()},null,2));
        toast("Matter backup downloaded.");
        break;
      case "restore": $("#backup-file").click(); break;
      case "close": dialog.close(); break;
    }
  });
  $("#dialog-close").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("cancel", event => { if (confirming) event.preventDefault(); });
  $("#dialog-form").addEventListener("submit",async event=>{
    event.preventDefault();
    if(!submitDialog || confirming)return;
    confirming = true;
    const controls = Array.from(dialog.querySelectorAll("button:not(:disabled)"));
    try {
      const values=Object.fromEntries(new FormData(event.currentTarget));
      controls.forEach(button => { button.disabled = true; });
      const message=await submitDialog(values);
      persist(); dialog.close(); toast(message);
    }catch(error){
      $("#dialog-error").textContent=error.message;
      $("#dialog-error").hidden=false;
    }finally{
      controls.forEach(button => { button.disabled = false; });
      confirming = false;
      update();
    }
  });
  $("#cutoff").addEventListener("change",event=>{
    if(!MSME.dateOk(event.target.value)){
      event.target.value=current().asOf;
      toast("Enter a valid calculation date.",true);
      return;
    }
    current().asOf=event.target.value;
    persist(); update();
  });
  $("#matter-select").addEventListener("change",event=>{selectMatter(event.target.value,false);persist();update();});
  $("#backup-file").addEventListener("change",async event=>{
    const picked=event.target.files[0];
    event.target.value="";
    if(!picked)return;
    try {
      const backup=JSON.parse(await picked.text());
      if(backup.version!==1)throw new Error("This file is not a supported matter backup.");
      const matter=MSME.normalizeMatter(backup.matter);
      state.matters.push(matter);
      selectMatter(matter.id,true);
      persist(); update(); toast("Matter backup opened.");
    }catch(error){toast(error.message,true);}
  });
  root.addEventListener("input",event=>{
    if(event.target.id==="search"){search=event.target.value;page=1;refreshInvoices(current());}
  });
  root.addEventListener("change",event=>{
    if(event.target.id==="invoice-filter"){filter=event.target.value;page=1;refreshInvoices(current());}
  });
  window.addEventListener("hashchange",()=>{if(dialog.open)dialog.close();update();});
  window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
  $("#workspace-loading").hidden = true;
  $(".app").hidden = false;
  persist();
  update();
  if (new URLSearchParams(location.search).has('payment_return')) {
    history.replaceState(null, '', location.pathname + location.hash);
    calculateDialog({ returning: true });
  }
}
