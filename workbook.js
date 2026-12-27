// Small dependency-free Open XML writer. Untrusted content is always literal text.
const utf8=new TextEncoder();
const xml=value=>String(value??"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,"")
 .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const types='application/vnd.openxmlformats-officedocument.spreadsheetml.';
function relationships(rows){
 return head+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
 rows.map(([kind,path],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+kind+'" Target="'+path+'"/>').join("")+'</Relationships>';
}
function worksheet(rows){
 const cols=rows[0].length;
 if(rows.length>1048576||cols>26)throw Error("Narrow the date range for Excel.");
 const width=rows[0].map((v,i)=>Math.min(50,Math.max(14,...rows.slice(0,150).map(r=>String(r[i]??"").length+4))));
 return head+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+
  width.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols><sheetData>'+
  rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,c)=>{
   const ref=String.fromCharCode(65+c)+(i+1);
   if(typeof v==="number"){
    if(!Number.isFinite(v))throw Error("Invalid amount in report.");
    return '<c r="'+ref+'" s="'+(Number.isInteger(v)?0:2)+'"><v>'+v+'</v></c>';
   }
   return '<c r="'+ref+'" s="'+(i?0:1)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
  }).join("")+'</row>').join("")+'</sheetData><autoFilter ref="A1:'+String.fromCharCode(64+cols)+rows.length+'"/></worksheet>';
}
const styles=head+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>'+
 '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF16432E"/><bgColor indexed="64"/></patternFill></fill></fills>'+
 '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
 '<cellXfs count="3"><xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf xfId="0" fontId="1" fillId="2" borderId="0" numFmtId="0" applyFont="1" applyFill="1"/><xf xfId="0" fontId="0" fillId="0" borderId="0" numFmtId="4" applyNumberFormat="1"/></cellXfs>'+
 '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
const crcTable=Array.from({length:256},(_,n)=>{
 for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;
 return n;
});
function crc32(bytes){
 let crc=-1;for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255];return (crc^-1)>>>0;
}
// Standard ZIP stored entries. All entry names are fixed ASCII paths.
function archive(files){
 const local=[],central=[];let offset=0,size=0;
 for(const [name,source] of files){
  const path=utf8.encode(name),body=utf8.encode(source),header=new Uint8Array(30+path.length);
  const h=new DataView(header.buffer);
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(12,33,true);
  h.setUint32(14,crc32(body),true);h.setUint32(18,body.length,true);h.setUint32(22,body.length,true);
  h.setUint16(26,path.length,true);header.set(path,30);local.push(header,body);
  const index=new Uint8Array(46+path.length),v=new DataView(index.buffer);
  v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);index.set(header.subarray(4,30),6);
  v.setUint32(42,offset,true);index.set(path,46);central.push(index);size+=index.length;
  offset+=header.length+body.length;
 }
 if(offset+size>0xffffffff)throw Error("Narrow the report period to export.");
 const end=new Uint8Array(22),v=new DataView(end.buffer);
 v.setUint32(0,0x06054b50,true);v.setUint16(8,files.length,true);v.setUint16(10,files.length,true);
 v.setUint32(12,size,true);v.setUint32(16,offset,true);
 return new Blob([...local,...central,end],{type:types+"sheet"});
}
export function workbook(sheets){
 const tabs=sheets.map((_,i)=>"worksheets/sheet"+(i+1)+".xml");
 const manifest=head+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
 '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
 [['workbook.xml','sheet.main'],['styles.xml','styles'],...tabs.map(p=>[p,'worksheet'])].map(([p,t])=>'<Override PartName="/xl/'+p+'" ContentType="'+types+t+'+xml"/>').join("")+'</Types>';
 const book=head+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+
 sheets.map(([title],i)=>'<sheet name="'+xml(title)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+'</sheets></workbook>';
 return archive([["[Content_Types].xml",manifest],["_rels/.rels",relationships([["officeDocument","xl/workbook.xml"]])],
   ["xl/workbook.xml",book],["xl/styles.xml",styles],
   ["xl/_rels/workbook.xml.rels",relationships([...tabs.map(p=>["worksheet",p]),["styles","styles.xml"]])],
   ...sheets.map(([,rows],i)=>["xl/"+tabs[i],worksheet(rows)])]);
}
