"use strict";
import { MSME } from './model.js';

export const MSMEReports = (() => {
  const date = new Intl.DateTimeFormat("en-GB", {day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"});
  const amount = new Intl.NumberFormat("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2});
  const col = (label, width, kind = "text") => ({label,width,kind});
  const fromPaise = cents => cents / 100;
  const fmtDate = day => date.format(new Date(day + "T00:00:00Z"));
  const iso = day => new Date(day * MSME.dayMs).toISOString().slice(0,10);
  const html = value => String(value ?? "").replace(/[&<>"']/g, char =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]
  );
  const calculationNotes = [
    "Receipt allocation follows invoice date, then entry order for invoices on the same date. A receipt with no eligible open principal remains unapplied.",
    "Interest starts the day after the invoice’s credit period ends, unless a specific start date is recorded. Interest on allocated principal runs through its receipt date and interest on open principal runs through the calculation date.",
    "Within each rate period, the balance is multiplied by (1 + annual MSMED rate / 12)^(12 x days / 365). The annual MSMED rate is three times the RBI bank rate.",
    "Totals use unrounded interest figures. Displayed amounts are rounded to two decimal places."
  ];

  function snapshot(matter, result, includePeriods = false) {
    if (result.error) throw new Error(result.error);
    const totals = [
      ["Invoice principal through cutoff",fromPaise(result.invoicePrincipal)],
      ["Receipts applied to principal",fromPaise(result.applied)],
      ["Outstanding principal",fromPaise(result.principal)],
      ["Interest on paid principal",result.settledInterest],
      ["Interest on outstanding principal",result.openInterest],
      ["Total interest",result.totalInterest],
      ["Total principal and interest due",result.totalDue],
      ["Receipts unapplied through cutoff",fromPaise(result.unapplied)]
    ];
    const invoices = {
      name:"Invoices", title:"Invoice-wise calculation",
      columns:[col("Invoice",24),col("Invoice date",14,"date"),col("Credit period",17),col("Interest starts",14,"date"),
        col("Invoice principal",19,"amount"),col("Principal applied",19,"amount"),col("Principal outstanding",21,"amount"),
        col("Interest to receipts",20,"amount"),col("Interest on balance",20,"amount"),col("Total due",20,"amount"),col("Status",17)],
      rows:result.rows.map(row=>[row.invoice,row.date,row.interestStart?"Specific date":(row.creditDays??matter.creditDays)+" days"+(row.creditDays==null?" (default)":""),iso(row.begins),fromPaise(row.paise),...(row.excluded?[null,null,null,null,null,"After cutoff"]:
        [fromPaise(row.paid),fromPaise(row.balance),row.paidInterest,row.outstandingInterest,row.total,
          row.balance===0?"Paid":row.paid>0?"Part paid":"Open"])])
    };
    const receipts = {
      name:"Receipts", title:"Receipt reconciliation",
      columns:[col("Receipt",10,"integer"),col("Receipt date",15,"date"),col("Reference",33),
        col("Received",19,"amount"),col("Principal applied",19,"amount"),col("Interest to receipt",20,"amount"),
        col("Unapplied",18,"amount"),col("Treatment",18)],
      rows:result.receipts.map((row,index)=>[index+1,row.date,row.reference,fromPaise(row.paise),
        ...(row.excluded?[null,null,null,"After cutoff"]:[fromPaise(row.applied),row.interest,fromPaise(row.unapplied),
          row.unapplied?"Unapplied balance":"Applied"])])
    };
    const allocations = {
      name:"Receipt allocation",title:"Invoice allocations by receipt",
      columns:[col("Receipt",10,"integer"),col("Receipt date",15,"date"),col("Receipt reference",28),
        col("Invoice",24),col("Invoice date",15,"date"),col("Principal applied",20,"amount"),col("Interest to receipt",20,"amount")],
      rows:result.receipts.flatMap((row,index)=>row.allocations.map(part=>
        [index+1,row.date,row.reference,part.invoice,part.date,fromPaise(part.amount),part.interest]))
    };
    const rates = {
      name:"RBI rates",title:"RBI bank-rate schedule",
      columns:[col("Effective date",16,"date"),col("RBI bank rate",18,"rate"),
        col("MSMED rate",16,"rate"),col("Circular or source reference",35),col("Source link",85)],
      rows:result.periods.filter(row=>row.date<=matter.asOf).map(row=>[row.date,row.bankRate/100,row.bankRate*3/100,row.notice,row.sourceUrl])
    };
    const periods = {
      name:"Rate periods",title:"Interest calculation by rate period",
      columns:[col("Invoice",24),col("Invoice date",15,"date"),col("Portion",24),col("End date",15,"date"),
        col("From",15,"date"),col("Through",15,"date"),col("Days",9,"integer"),
        col("Bank rate",14,"rate"),col("MSMED rate",15,"rate"),col("Source reference",29),col("Opening base",19,"amount"),
        col("Interest for period",20,"amount"),col("Closing base",19,"amount")],
      rows:[]
    };
    if (includePeriods) {
      const byId = new Map(result.rows.map(row=>[row.id,row]));
      function trace(invoice, principal, end, portion) {
        MSME.accrual(principal,invoice.begins,MSME.day(end),result.periods,item=>{
          periods.rows.push([invoice.invoice,invoice.date,portion,end,iso(item.from),iso(item.through),item.days,
            item.rate/100,item.rate*3/100,item.notice,item.opening,item.interest,item.closing]);
        });
      }
      result.receipts.forEach((payment,index)=>{
        for(const part of payment.allocations)trace(byId.get(part.invoiceId),part.amount,payment.date,"Receipt "+(index+1));
      });
      for(const invoice of result.rows) {
        if (!invoice.excluded && invoice.balance > 0) trace(invoice,invoice.balance,matter.asOf,"Outstanding principal");
      }
    }
    const summary = {
      name:"Summary",title:"MSME delayed-payment interest",
      columns:[col("Measure",49),col("INR",24,"amount")],rows:totals,emphasis:[2,5,6]
    };
    return {
      name:matter.name,respondent:matter.respondent,reference:matter.reference,asOf:matter.asOf,creditDays:matter.creditDays,demo:matter.demo,
      summary,invoices,receipts,allocations,rates,periods,notes:calculationNotes
    };
  }

  function table(data,options = {}) {
    const visible = data.columns.map((c,i)=>({...c,index:i})).filter(c=>!options.omit?.includes(c.label));
    const isNumeric = column => ["amount","rate","integer"].includes(column.kind);
    function display(value,kind) {
      if(value===null||value===undefined||value==="")return "—";
      if(kind==="amount")return amount.format(value);
      if(kind==="rate")return amount.format(value*100)+"%";
      if(kind==="date")return fmtDate(value);
      return html(value);
    }
    if(!data.rows.length)return '<p class="report-empty">No entries through this calculation date.</p>';
    return '<table class="report-table"><thead><tr>'+visible.map(c=>
      '<th scope="col"'+(isNumeric(c)?' class="number"':"")+'>'+html(c.label)+'</th>'
    ).join("")+'</tr></thead><tbody>'+data.rows.map((row,i)=>'<tr'+
      (data.emphasis?.includes(i)?' class="report-emphasis"':"")+'>'+visible.map(c=>
      '<td'+(isNumeric(c)?' class="number"':"")+'>'+display(row[c.index],c.kind)+'</td>'
    ).join("")+'</tr>').join("")+'</tbody></table>';
  }

  function printable(report) {
    const title = html(report.name) + (report.respondent ? " v. " + html(report.respondent) : "");
    const ref = report.reference ? '<div><dt>Matter reference</dt><dd>'+html(report.reference)+'</dd></div>' : "";
    const sections = [report.invoices,report.receipts,report.allocations].map((data,index)=>
      '<section class="report-section'+(index<2?" report-new-page":"")+'"><div class="report-running-title">'+title+
      ' · '+fmtDate(report.asOf)+(report.demo?' · FICTIONAL DATA':"")+'</div><h2>'+html(data.title)+'</h2>'+table(data)+'</section>'
    ).join("");
    return '<article class="report-paper">'+
      '<header class="report-title"><p>MSME delayed-payment interest</p><h1>'+title+
      '</h1>'+(report.demo?'<span class="report-demo">Fictional demonstration data</span>':"")+'</header>'+
      '<dl class="report-meta"><div><dt>Calculation date</dt><dd>'+fmtDate(report.asOf)+'</dd></div>'+
      '<div><dt>Default credit period</dt><dd>'+(report.creditDays===null?'Set per invoice':report.creditDays+' days')+'</dd></div>'+ref+'</dl>'+
      '<div class="report-cover-grid"><section><h2>Amounts due (INR)</h2>'+table(report.summary)+'</section>'+
      '<section><h2>RBI bank-rate schedule</h2>'+table(report.rates,{omit:["Source link"]})+'</section></div>'+
      '<h2>Calculation basis</h2><ul class="report-notes">'+report.notes.map(text=>'<li>'+html(text)+'</li>').join("")+'</ul>'+
      sections+'</article>';
  }

  function print(report) {
    const target=document.querySelector("#print-report");
    target.innerHTML=printable(report);
    document.body.classList.add("printing-report");
    window.addEventListener("afterprint",()=>document.body.classList.remove("printing-report"),{once:true});
    window.print();
  }

  return {snapshot,print};
})();
