import{S as e,i as t,r as n}from"./profiles-HNAfQ56r.js";import{Gt as r,Kt as i,St as a,ht as o,ut as s,vt as c,yt as l}from"./index-vmS4ICFy.js";var u={get(e,t){try{return JSON.parse(localStorage.getItem(e)||`null`)??t}catch{return t}},set(e,t){try{return localStorage.setItem(e,JSON.stringify(t)),!0}catch{return!1}}},d=e=>String(e??``).replace(/[&<>"']/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&#39;`})[e]),f=t=>new Intl.DateTimeFormat(`ar-SY-u-nu-latn`,{timeZone:e,hour:`2-digit`,minute:`2-digit`}).format(new Date(t)),p=`pv-paper`,m={width:80,kitchen:{font:120,min:81,extra:2},invoice:{font:100,min:81,extra:4}},h={font:[70,150],min:[59,300],extra:[0,40]};function g(e){let t=t=>{let n=e?.[t]||{},r={...m[t]};return Object.keys(h).forEach(e=>{let t=n[e],i=typeof t==`number`?t:a(t);t!==``&&t!=null&&i!==null&&Number.isFinite(i)&&(r[e]=Math.min(h[e][1],Math.max(h[e][0],Math.round(i))))}),r};return{width:Number(e?.width)===58?58:80,kitchen:t(`kitchen`),invoice:t(`invoice`)}}var _=()=>g(u.get(p,null)),v=e=>u.set(p,g(e)),y=`pv-autoprint`,ee=()=>u.get(y,!1)===!0,te=e=>u.set(y,!!e),b={classic:`الكلاسيكي`,lines:`خطوط عريضة`,boxed:`إطارات`,simple:`بسيط`},x={same:`في العمود نفسه (الأصلي مشطوب)`,col:`في عمود ثالث «بعد الخصم»`},S={style:`classic`,title:``,titleSize:`normal`,header:``,address:``,phone:``,footer:`شكراً لزيارتكم`,footer2:``,cup:!0,price:!0,count:!0,totalDark:!1,disc:`same`},C={title:40,header:120,address:120,phone:40,footer:200,footer2:200},w=e=>({...S,footer:i(e).receipt.footer});function T(e,t){let n=e||{},r={...w(t)};return Object.keys(r).forEach(e=>{typeof n[e]==typeof r[e]&&(r[e]=n[e])}),n.footer===S.footer&&(r.footer=i(t).receipt.footer),Object.keys(C).forEach(e=>{r[e]=String(r[e]).slice(0,C[e])}),String(r.style)in b||(r.style=`classic`),String(r.disc)in x||(r.disc=`same`),r.titleSize!==`big`&&(r.titleSize=`normal`),r}var E=null;async function D(e,n=!1){if(E&&!n&&E.cafeId===e)return E;let{data:r,error:i}=await t.rpc(`print_settings`,{p_cafe:e});if(i)throw i;let a=r;return E={cafeId:e,cafe:a.cafe,role:a.role,kind:a.kind||`cafe`,receipt:T(a.receipt,a.kind)}}var O={cash:`نقداً`,card:`بطاقة`,transfer:`تحويل`},k=e=>`<svg viewBox="0 0 24 24">${e}</svg>`,A=(e,t)=>String(e||``).split(`
`).map(e=>e.trim()).filter(Boolean).map(e=>`<div class="${t}">${d(e)}</div>`).join(``),j=(e,t)=>`طاولة ${t||(e??``)}`;function M(e,t=E?.kind){if(e.kind===`table`)return j(e.table,e.table_label);let n=r(t);return e.kind===`takeaway`?`${n.take}${e.name?` · ${e.name}`:``}`:`${n.counter}${e.name?` · ${e.name}`:``}`}function ne(e){let t=new Map;return(e||[]).forEach(e=>{let n=`${e.name}|${e.price}`,r=t.get(n);r?(r.qty+=Number(e.qty),e.note&&!r.notes.includes(e.note)&&r.notes.push(e.note)):t.set(n,{...e,qty:Number(e.qty),notes:e.note?[e.note]:[]})}),[...t.values()].map(e=>({...e,note:e.notes.join(` · `)}))}function N(e){let t=Number(e.discount)||0,n=t>0?Number(e.total)/(Number(e.total)+t):1,r=0,i=0;return ne(e.lines).map(e=>{r+=e.price*e.qty*n;let t=Math.round(r)-i;return i+=t,{...e,unit:Math.round(t/Math.max(1,e.qty)),sum:t}})}var P=(e,t)=>e>t?`<del>${d(c(e))}</del>`:``;function F(e,t=E){let n=i(t?.kind).receipt,r=T(t?.receipt,t?.kind),a=n.place||e.kind===`takeaway`?M(e,t?.kind):e.name||``,o=N(e),u=r.price&&r.disc===`col`&&o.some(e=>e.price>e.unit),f=e.discount_pct?Number(e.discount_pct):Math.round(Number(e.discount)/Math.max(1,Number(e.total)+Number(e.discount))*1e3)/10,p=(e.lines||[]).reduce((e,t)=>e+Number(t.qty),0);return`<div class="receipt st-${r.style}${r.totalDark?` total-dark`:``}">
    <h1 class="${r.titleSize===`big`?`huge`:``}">${r.cup?`<span class="cup">${k(n.icon)}</span> `:``}${d(r.title||t?.cafe||``)}</h1>
    ${r.address?`<div class="center small">${d(r.address)}</div>`:``}
    ${r.phone?`<div class="center small" dir="ltr">${d(r.phone)}</div>`:``}
    ${A(r.header,`center head-note`)}
    ${a?`<div class="big place">${d(a)}</div>`:``}
    <div class="center small">${d(n.doc)} #${d(e.no)} · ${d(s(e.created_at||Date.now()))}</div>
    ${e.phone?`<div class="center small" dir="ltr">${d(e.phone)}</div>`:``}
    <hr>
    <table class="items">
      <thead><tr><th>${d(n.itemCol)}</th>${r.price?`<th>السعر</th>`:``}${u?`<th>بعد الخصم</th>`:``}<th>العدد</th><th>الإجمالي</th></tr></thead>
      <tbody>${o.map(e=>`<tr><td>${d(e.name)}${e.note?`<div class="note">ملاحظة: ${d(e.note)}</div>`:``}</td>
        ${r.price?`<td class="n">${u?d(c(e.price)):`${P(e.price,e.unit)}${d(c(e.unit))}`}</td>`:``}${u?`<td class="n">${d(c(e.unit))}</td>`:``}<td class="n">${d(c(e.qty))}</td><td class="n">${r.price?``:P(e.price*e.qty,e.sum)}${d(c(e.sum))}</td></tr>`).join(``)}</tbody>
    </table>
    <hr>
    ${r.count?`<div class="line"><span>${d(n.countLabel)}</span><span>${d(c(p))}</span></div>`:``}
    ${Number(e.discount)>0?`<div class="line"><span>المجموع قبل الخصم</span><span>${d(l(Number(e.total)+Number(e.discount)))}</span></div>
      <div class="line"><span>الخصم</span><span>(${d(c(f))}%) −${d(l(Number(e.discount)))}</span></div>`:``}
    <div class="line total"><span>${d(n.totalLabel)}</span><span>${d(l(e.total))}</span></div>
    ${e.paid&&e.pay_method?`<div class="line"><span>الدفع</span><span>${d(O[e.pay_method]||e.pay_method)}</span></div>
      ${e.pay_method===`cash`&&e.got!=null?`<div class="line"><span>المستلم</span><span>${d(l(e.got))}</span></div>
        <div class="line"><span>الباقي</span><span>${d(l(e.change??0))}</span></div>`:``}`:`<div class="line"><span>الحالة</span><span>غير مدفوع</span></div>`}
    ${e.copy?`<div class="center small copy">نسخة</div>`:``}
    ${r.footer.trim()||r.footer2.trim()?`<div class="end">${A(r.footer,`thanks`)}${A(r.footer2,`small`)}</div>`:``}
  </div>`}function I(e){return`<div class="ticket">
    <div class="big">${d(M(e))}</div>
    <div class="center small">ورقة المطبخ · طلب #${d(e.no)} · ${d(f(e.created_at||Date.now()))}${e.copy?` · نسخة`:``}</div>
    <hr>
    ${(e.lines||[]).map(e=>`<div class="item">${d(c(e.qty))}× ${d(e.name)}${e.note?`<div class="note">ملاحظة: ${d(e.note)}</div>`:``}</div>`).join(``)}
    ${e.note?`<hr><div class="note">ملاحظة الطلب: ${d(e.note)}</div>`:``}
  </div>`}var re=[`id`,`opened_at`,`opened_by`,`closed_at`,`closed_by`,`opening_cash`,`cash`,`card`,`transfer`,`sales`,`orders`,`drawer_expenses`,`other_in`,`expected_cash`,`counted_cash`,`diff`,`note`];function L(e,t=E?.cafe||``){let n=(e,t)=>`<div class="line"><span>${e}</span><span>${t}</span></div>`,r=e=>d(l(e??0));return`<div class="receipt"><h1>${d(t)}</h1><div class="big">تقرير وردية</div>
    ${n(`الفتح`,d(s(e.opened_at)))}${n(`فتحها`,d(e.opened_by||`—`))}
    ${n(`الإغلاق`,e.closed_at?d(s(e.closed_at)):`—`)}${n(`أغلقها`,d(e.closed_by||`—`))}<hr>
    ${n(`رصيد البداية`,r(e.opening_cash))}${n(`مبيعات نقدية`,r(e.cash))}${n(`بطاقة`,r(e.card))}${n(`تحويل`,r(e.transfer))}
    ${n(`مجموع المبيعات`,r(e.sales))}${n(`عدد الطلبات`,d(c(e.orders??0)))}${e.other_in?n(`مقبوضات أخرى`,r(e.other_in)):``}${n(`مصاريف من الدرج`,r(e.drawer_expenses))}<hr>
    ${n(`المتوقع في الدرج`,r(e.expected_cash))}${n(`المعدود`,e.counted_cash==null?`—`:r(e.counted_cash))}
    <div class="line total"><span>الفرق</span><span>${e.diff==null?`—`:`${e.diff>0?`+`:e.diff<0?`−`:``}${r(Math.abs(e.diff))}`}</span></div>
    ${e.note?`<p class="small">ملاحظة: ${d(e.note)}</p>`:``}
    ${e.copy?`<div class="center small copy">نسخة</div>`:``}</div>`}function R(e,t=E?.cafe||``){let n=(e,t)=>`<div class="line"><span>${d(e)}</span><span>${d(t)}</span></div>`;return`<div class="receipt"><h1>${d(t)}</h1><div class="big">${d(e.title)}</div>
    ${n(`رقم الإيصال`,e.no)}${n(`التاريخ`,s(e.at))}${e.by?n(`المستلم`,e.by):``}<hr>
    ${(e.lines||[]).map(([e,t])=>n(e,t)).join(``)}
    <div class="line total"><span>${d(e.total?.[0])}</span><span>${d(l(e.total?.[1]))}</span></div>
    ${e.after?.length?`<hr>${e.after.map(([e,t])=>n(e,t)).join(``)}`:``}
    ${e.note?`<p class="small">ملاحظة: ${d(e.note)}</p>`:``}
    <div class="center small" style="margin-top:3mm">التوقيع: ..................</div>
    ${e.copy?`<div class="center small copy">نسخة</div>`:``}</div>`}var z=(e,t)=>{let n=e=>`${Math.round(e*t*10)/1e3}px`;return`* { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #fff; color: #000; }
  body { width: ${e}mm; margin: 0 auto; padding: 1mm 0; display: flow-root; font-family: Tahoma, Arial, sans-serif; font-size: ${n(14)}; line-height: 1.5; overflow-wrap: anywhere; }
  svg { width: 1em; height: 1em; vertical-align: -.15em; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  h1 { font-size: ${n(24)}; text-align: center; }
  .center { text-align: center; } .small { font-size: ${n(12)}; }
  .big { text-align: center; font-size: ${n(22)}; font-weight: bold; }
  .copy { font-weight: bold; margin-top: 1mm; }
  hr { border: 0; border-top: 1px dashed #000; margin: 2mm 0; }
  .line { display: flex; justify-content: space-between; gap: 3mm; padding: .6mm 0; }
  .line span:last-child { white-space: nowrap; }
  .note { font-size: ${n(13)}; padding-inline-start: 4mm; }
  .total { font-size: ${n(19)}; font-weight: bold; }
  .items { width: 100%; border-collapse: collapse; }
  .items th { font-size: ${n(12)}; font-weight: bold; border-bottom: 1px solid #000; padding: .4mm .8mm; text-align: center; }
  .items th:first-child, .items td:first-child { text-align: start; padding-inline-start: 0; }
  .items td { padding: .8mm .8mm; vertical-align: top; border-bottom: 1px dotted #000; }
  .items td.n { text-align: center; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .items td.n:last-child { font-weight: bold; padding-inline-end: 0; }
  .items tr:last-child td { border-bottom: 0; }
  .items del { display: block; font-size: ${n(12)}; font-weight: normal; text-decoration: line-through; text-decoration-thickness: 1.5px; }
  .items .note { padding-inline-start: 0; }
  .ticket { line-height: 1.35; } .ticket hr { margin: 1mm 0; }
  .ticket .item { font-size: ${n(17)}; font-weight: bold; padding: .4mm 0; }
  .ticket .note { font-size: ${n(14)}; }
  .end { text-align: center; margin-top: 3mm; padding-top: 2mm; border-top: 1px dashed #000; }
  .receipt h1.huge { font-size: ${n(31)}; line-height: 1.3; }
  .head-note { font-size: ${n(13)}; font-weight: bold; margin-top: 1mm; }
  .thanks { font-weight: bold; }
  .st-lines hr { border-top: 2px solid #000; } .st-lines .items th { border-bottom: 2px solid #000; }
  .st-lines .items td { border-bottom: 1px solid #000; } .st-lines .items tr:last-child td { border-bottom: 0; } .st-lines .end { border-top: 2px solid #000; }
  .st-boxed .place { border: 2px solid #000; border-radius: 2mm; padding: .8mm; margin: 1.5mm 0 1mm; }
  .st-boxed .total { border: 2px solid #000; border-radius: 2mm; padding: 1.2mm 1.5mm; margin: 1mm 0; }
  .st-boxed .end { border: 1px solid #000; border-radius: 2mm; padding: 1.5mm; }
  .st-simple hr { border-top: 0; margin: 1.5mm 0; } .st-simple .items th { border-bottom: 1px solid #000; }
  .st-simple .items td { border-bottom: 0; } .st-simple .end { border-top: 0; }
  .total-dark .total { background: #000; color: #fff; padding: 1.2mm 1.5mm; border-radius: 1.5mm; margin: 1mm 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }`};function B(e,t,n,r){document.getElementById(n)?.remove();let i=document.createElement(`iframe`);i.id=n,i.tabIndex=-1,r?(i.title=`معاينة الورقة`,i.className=`receipt-frame`,i.style.width=`${t.width}mm`,r.replaceChildren(i)):(i.setAttribute(`aria-hidden`,`true`),i.style.cssText=`position:fixed;inset-inline-start:-10000px;top:0;width:${t.width}mm;height:10px;border:0;visibility:hidden`,document.body.appendChild(i));let a=i.contentDocument;a.open(),a.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>طباعة</title></head><body></body></html>`),a.close(),a.body.innerHTML=e;let o=t[a.body.querySelector(`.ticket`)?`kitchen`:`invoice`],s=a.createElement(`style`);s.textContent=z(t.width===58?48:72,o.font),a.head.appendChild(s);let c=Math.max(o.min,t.width+1,Math.ceil(a.body.getBoundingClientRect().height*25.4/96)+o.extra),l=a.createElement(`style`);return l.textContent=`@page { size: ${t.width}mm ${c}mm; margin: 0; }`,a.head.appendChild(l),{frame:i,height:c}}function ie(e,t,n){let{frame:r}=B(e,t,`pc-preview-${n.dataset.previewId||`x`}`,n);r.style.height=`${Math.ceil(r.contentDocument.body.getBoundingClientRect().height)+12}px`}function ae(e,t){let{frame:n,height:r}=B(e,t,`pc-measure`);return n.remove(),r}var V=[],H=!1;function U(){let e=V.shift();if(!e){H=!1;return}H=!0;let{frame:t}=B(e,_(),`pc-print-frame`);setTimeout(()=>{try{t.contentWindow?.focus(),t.contentWindow?.print()}finally{setTimeout(U,700)}},150)}function W(e){V.push(e),H||U()}var G=`pv-print-log`,K=()=>{let e=u.get(G,[]);return Array.isArray(e)?e:[]},q=e=>u.set(G,e.slice(-300)),J=!1;async function Y(){if(J)return;let{data:e}=await t.auth.getSession(),n=e.session?.user?.id;if(n){J=!0;try{for(let e of K().filter(e=>e.by===n)){let{error:n}=await t.rpc(`log_print`,{p_cafe:e.cafe,p_ref:e.ref,p_kind:e.kind,p_order:e.order,p_doc_no:e.doc_no,p_total:e.total,p_snapshot:e.snap,p_at:e.at});if(!n){q(K().filter(t=>t.ref!==e.ref));continue}if(!navigator.onLine||/fetch|network|JWT|Gateway|Unavailable/i.test(n.message||``)||[`PGRST301`,`PGRST303`].includes(n.code))break;let r=(e.tries||0)+1;q(K().flatMap(t=>t.ref===e.ref?r<10?[{...t,tries:r}]:[]:[t]))}}catch{}finally{J=!1}}}typeof window<`u`&&(window.addEventListener(`online`,()=>{Y()}),setInterval(()=>{K().length&&Y()},3e4),setTimeout(()=>{K().length&&Y()},3e3));var X=e=>({no:e.no,kind:e.kind,table:e.table??null,table_label:e.table_label??null,name:e.name??``,phone:e.phone||``,note:e.note||``,created_at:e.created_at,total:e.total,paid:!!e.paid,pay_method:e.pay_method||null,got:e.got??null,change:e.change??null,discount:e.discount||0,discount_pct:e.discount_pct??null,lines:(e.lines||[]).map(e=>({name:e.name,price:e.price,qty:e.qty,note:e.note||``}))});async function Z(e,n,r){try{let{data:i}=await t.auth.getSession();q([...K(),{ref:crypto.randomUUID(),by:i.session?.user?.id||null,cafe:e,kind:n,at:new Date().toISOString(),...r,doc_no:r.doc_no.slice(0,40)}])}catch{return}Y()}var Q=e=>({order:typeof e.id==`number`?e.id:null,doc_no:String(e.no??``),total:e.total??null,snap:X(e)});async function oe(e,r,{mark:i=!0}={}){if(W(I(r)),Z(e,`kitchen`,Q(r)),!i||r.ticket_at||typeof r.id!=`number`)return null;let{data:a,error:o}=await t.rpc(`order_mark_ticket`,{p_cafe:e,p_id:r.id});if(o)throw Error(n(o));return a}async function se(e,r){await D(e);let{data:i,error:a}=await t.rpc(`order_mark_printed`,{p_cafe:e,p_id:r.id});if(a)throw Error(n(a));let o={...i,got:r.got??null,change:r.change??null};return W(F(o)),Z(e,`invoice`,Q(o)),i}async function ce(e,t){try{await D(e)}catch{}W(F(t)),Z(e,`invoice`,Q(typeof t.id==`number`&&t.id>0?t:{...t,id:void 0}))}async function le(e,t){try{await D(e)}catch{}W(L(t)),Z(e,`shift`,{order:null,doc_no:`وردية ${t.id}`,total:t.sales??null,snap:Object.fromEntries(re.map(e=>[e,t[e]??null]))})}async function ue(e,t){try{await D(e)}catch{}W(R(t)),Z(e,`invoice`,{order:null,doc_no:`${t.title} ${t.no}`,total:t.total[1],snap:{...t,doc:!0}})}function $(e,t=!1){let n={...e.snapshot,copy:t};return e.kind===`shift`?L(n):e.kind===`kitchen`?I(n):n.doc||n.title?R(n):F(n)}async function de(e,t){try{await D(e)}catch{}W($(t,!0)),Z(e,t.kind,{order:t.order_id,doc_no:t.doc_no,total:t.total,snap:t.snapshot})}function fe(e){let t=i(e).receipt.sample,n=t.lines.reduce((e,t)=>e+t.price*t.qty,0),r=Math.round(n*.1),a=n-r,s=o(a).at(-1)??a;return{no:`تجربة`,kind:t.kind,table:t.table??null,name:t.name??``,created_at:new Date().toISOString(),total:a,discount:r,discount_pct:10,paid:!0,pay_method:`cash`,got:s,change:s-a,lines:t.lines.map(e=>({...e,note:e.note??``}))}}export{F as C,v as D,te as E,j as O,T as S,fe as T,oe as _,b as a,W as b,Y as c,D as d,ae as f,ce as g,se as h,C as i,$ as k,_ as l,ie as m,m as n,ee as o,M as p,x as r,g as s,h as t,I as u,ue as v,de as w,w as x,le as y};