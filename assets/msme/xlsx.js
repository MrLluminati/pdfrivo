"use strict";
import JSZip from 'jszip';
import { MSME } from './model.js';

export const MSMEXlsx = (() => {
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const doc = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pack = "http://schemas.openxmlformats.org/package/2006/relationships";
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const styleId = {text:0,amount:4,date:5,rate:6,integer:0};
  const escaping = {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"};
  const xml = value => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,"")
    .replace(/[&<>"']/g,ch=>escaping[ch]);

  function label(index) {
    let result = "";
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
      result = String.fromCharCode(65 + (n - 1) % 26) + result;
    }
    return result;
  }

  function cell(ref, value, kind = "text", style = styleId[kind]) {
    const base = '<c r="' + ref + '"' + (style ? ' s="' + style + '"' : "");
    if (value === null || value === undefined || value === "") return base + '/>';
    if (kind === "date") {
      const offset = value < "1900-03-01" ? 25568 : 25569;
      return base + '><v>' + (MSME.day(value) + offset) + '</v></c>';
    }
    if (kind !== "text") {
      if (!Number.isFinite(value)) throw new Error("Invalid number in the Excel report.");
      return base + '><v>' + value + '</v></c>';
    }
    return base + ' t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>';
  }

  function worksheet(data, report) {
    const lastColumn = label(data.columns.length - 1);
    const lastBodyRow = 5 + data.rows.length;
    const caseLabel = report.name + (report.respondent ? " v. " + report.respondent : "");
    const about = "Calculation date " + report.asOf + " | Default credit period " + (report.creditDays===null?"set per invoice":report.creditDays+" days") +
      (report.reference ? " | Reference " + report.reference : "") +
      (report.demo ? " | FICTIONAL DEMONSTRATION DATA" : "");
    const content = [
      '<row r="1" ht="25" customHeight="1">' + cell("A1",data.title,"text",1) + '</row>',
      '<row r="2" ht="23" customHeight="1">' + cell("A2",caseLabel,"text",2) + '</row>',
      '<row r="3" ht="22" customHeight="1">' + cell("A3",about,"text",2) + '</row>',
      '<row r="5" ht="34" customHeight="1">' + data.columns.map((c,i)=>cell(label(i)+"5",c.label,"text",3)).join("") + '</row>'
    ];
    const mergedCells = [1,2,3].map(row=>'A'+row+':'+lastColumn+row);
    data.rows.forEach((values,index)=>{
      const row=index+6, emphasized=data.emphasis?.includes(index);
      content.push('<row r="'+row+'">'+data.columns.map((c,i)=>{
        const style=emphasized?(c.kind==="amount"?8:7):styleId[c.kind];
        return cell(label(i)+row,values[i],c.kind,style);
      }).join("")+'</row>');
    });
    let lastRow = lastBodyRow;
    if (data.name === "Summary") {
      let row = lastBodyRow + 2;
      content.push('<row r="'+row+'">'+cell("A"+row,"Calculation basis","text",7)+'</row>');
      mergedCells.push("A"+row+":"+lastColumn+row);
      for (const note of report.notes) {
        row++;
        content.push('<row r="'+row+'" ht="45" customHeight="1">'+cell("A"+row,note,"text",9)+'</row>');
        mergedCells.push("A"+row+":"+lastColumn+row);
      }
      lastRow = row;
    }
    const columns=data.columns.map((c,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+c.width+'" customWidth="1"/>').join("");
    const filter=data.name!=="Summary"&&data.rows.length?'<autoFilter ref="A5:'+lastColumn+lastBodyRow+'"/>':"";
    return declaration+'<worksheet xmlns="'+ns+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'+
      '<dimension ref="A1:'+lastColumn+lastRow+'"/><sheetViews><sheetView showGridLines="0" workbookViewId="0">'+
      '<pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A6" sqref="A6"/>'+
      '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>'+columns+'</cols><sheetData>'+content.join("")+
      '</sheetData>'+filter+'<mergeCells count="'+mergedCells.length+'">'+mergedCells.map(ref=>'<mergeCell ref="'+ref+'"/>').join("")+
      '</mergeCells><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.15" footer="0.15"/>'+
      '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }

  const styles = declaration + '<styleSheet xmlns="'+ns+'">'+
    '<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00;(#,##0.00);0.00"/>'+
    '<numFmt numFmtId="165" formatCode="dd-mmm-yyyy"/><numFmt numFmtId="166" formatCode="0.00%"/></numFmts>'+
    '<fonts count="5"><font><sz val="10"/><color rgb="FF23392F"/><name val="Calibri"/></font>'+
    '<font><b/><sz val="17"/><color rgb="FF163B2E"/><name val="Calibri"/></font>'+
    '<font><b/><sz val="11"/><color rgb="FF23392F"/><name val="Calibri"/></font>'+
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'+
    '<font><b/><sz val="10"/><color rgb="FF163B2E"/><name val="Calibri"/></font></fonts>'+
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
    '<fill><patternFill patternType="solid"><fgColor rgb="FF214C3A"/><bgColor indexed="64"/></patternFill></fill>'+
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE5EFE6"/><bgColor indexed="64"/></patternFill></fill></fills>'+
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="10">'+[
      [0,0,0,"vertical"],
      [0,1,0,"wrap"],
      [0,2,0,"wrap"],
      [0,3,2,"wrap"],
      [164,0,0,"vertical"],
      [165,0,0,"vertical"],
      [166,0,0,"vertical"],
      [0,4,3,"wrap"],
      [164,4,3,"vertical"],
      [0,0,0,"wrap"]
    ].map(([num,font,fill,alignment])=>'<xf numFmtId="'+num+'" fontId="'+font+'" fillId="'+fill+'" borderId="0" xfId="0" applyAlignment="1"'+
      (num?' applyNumberFormat="1"':"")+(font?' applyFont="1"':"")+(fill?' applyFill="1"':"")+
      '><alignment vertical="center"'+(alignment==="wrap"?' wrapText="1"':"")+'/></xf>').join("")+
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function relationships(entries) {
    return declaration+'<Relationships xmlns="'+pack+'">'+entries.map(([id,kind,target])=>
      '<Relationship Id="'+id+'" Type="'+doc+'/'+kind+'" Target="'+target+'"/>'
    ).join("")+'</Relationships>';
  }

  async function workbook(report) {
    const tables = [report.summary,report.invoices,report.receipts,report.allocations,report.rates,report.periods];
    const archive = new JSZip();
    const overrides = tables.map((t,i)=>
      '<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
    ).join("");
    archive.file("[Content_Types].xml",declaration+
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
      '<Default Extension="xml" ContentType="application/xml"/>'+
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+
      overrides+'</Types>');
    archive.file("_rels/.rels",relationships([["rId1","officeDocument","xl/workbook.xml"]]));
    const sheetRelationships = tables.map((t,i)=>["rId"+(i+1),"worksheet","worksheets/sheet"+(i+1)+".xml"]);
    archive.file("xl/_rels/workbook.xml.rels",relationships([...sheetRelationships,["rId"+(tables.length+1),"styles","styles.xml"]]));
    archive.file("xl/workbook.xml",declaration+'<workbook xmlns="'+ns+'" xmlns:r="'+doc+'"><bookViews><workbookView activeTab="0"/></bookViews>'+
      '<sheets>'+tables.map((t,i)=>'<sheet name="'+xml(t.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+
      '</sheets><definedNames>'+tables.map((t,i)=>'<definedName name="_xlnm.Print_Titles" localSheetId="'+i+'">'+
        xml("'"+t.name+"'!$5:$5")+'</definedName>').join("")+'</definedNames></workbook>');
    archive.file("xl/styles.xml",styles);
    tables.forEach((table,i)=>archive.file("xl/worksheets/sheet"+(i+1)+".xml",worksheet(table,report)));
    return archive.generateAsync({type:"uint8array",compression:"DEFLATE",compressionOptions:{level:5}});
  }

  return {workbook};
})();
