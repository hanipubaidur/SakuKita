'use strict';
const $ = s=>document.querySelector(s);
const esc = v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n=>Math.round(n).toLocaleString('id-ID');
const rp = n=>'Rp '+fmt(n);
const number = v=>Number(String(v).replace(/\D/g,''));
const iso = d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const today = ()=>iso(new Date());
const dateLabel = d=>new Date(d+'T12:00').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'});
function month(offset=0,day=1) {
  const now=new Date();
  return iso(new Date(now.getFullYear(),now.getMonth()+offset,day));
}
const monthKey = offset=>month(offset).slice(0,7);
const sum = (arr,key='amount')=>arr.reduce((s,r)=>s+r[key],0);
const uid = ()=>crypto.randomUUID();
const icon = name=>`<i class="bi bi-${name}"></i>`;
const btn = (act,label,symbol='',style='',id='')=>`<button type="button" class="${style}" data-act="${act}" data-id="${esc(id)}">${symbol?icon(symbol):''}${label}</button>`;
const empty = label=>`<div class="empty">${label}</div>`;
const panel = (title,html,cls='')=>`<section class="panel ${cls}"><h3>${title}</h3>${html}</section>`;
const head = (title,actions='')=>`<div class="line"><h2>${title}</h2><div class="actions">${actions}</div></div>`;
const bar = (value,max,color='')=>`<div class="track"><div style="width:${Math.min(100,max?value/max*100:0)}%;${color?'background:'+color:''}"></div></div>`;
const percent = (v,m)=>m?Math.round(v/m*100)+'%':'—';
const modal = $('#modal'), view = $('#view'), notice = $('#notice');
const types = ['Pemasukan','Pengeluaran','Transfer'];
const defaults = {A:'Pasangan A',B:'Pasangan B',target:0,wedding:'',sheet:'',categories:'',savings_categories:'Nikah,Rumah,Liburan,Kendaraan,Pendidikan,Dana Darurat,Lainnya'};
const pages = [['Dashboard','grid'],['Tabungan','piggy-bank'],['Cashflow','arrow-left-right'],['Analisis','stars'],['Pengaturan','gear']];
let connection, data=emptyData(), settings, page=0, busy=false, toastTimer, charts=[], filters={}, currentStats;

function toast(text,fail=false) {
  (modal.open?modal:document.body).append(notice);
  notice.textContent=text;
  notice.style.background=fail?'#963f32':'';
  notice.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>notice.hidden=true,fail?8000:3300);
}
function popup(title,body,submit) {
  modal.innerHTML=`<div class="line"><h3>${title}</h3>${btn('close','','x-lg','mini')}</div>${submit?`<form>${body}<button class="primary">Simpan</button></form>`:body}`;
  if(submit) modal.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    const form=e.target;
    const values=Object.fromEntries(new FormData(form));
    for (const k in values) values[k]=values[k].trim();
    for (const input of form.querySelectorAll('[data-money]')) {
      values[input.name]=number(input.value);
      if(input.required && !values[input.name]) return toast('Masukkan nominal lebih dari nol.',true);
    }
    submit(values);
  };
  if(!modal.open) modal.showModal();
}
let confirmed;
function confirmAction(message,fn,twice=false) {
  confirmed=twice?()=>confirmAction('Semua data saat ini akan diganti. Sudah membuat backup?',fn):fn;
  popup('Konfirmasi',`<p>${esc(message)}</p><div class="actions">${btn('close','Batal')}${btn('yes','Ya, lanjutkan','','primary')}</div>`);
}
function theme(value) {
  localStorage.setItem('sakukita.theme',value);
  document.documentElement.dataset.bsTheme=value;
  $('#theme').innerHTML=icon(value==='dark'?'sun':'moon');
}
function status(text,spin=false) {
  $('#status').innerHTML=(spin?'<span class="spinner-border spinner-border-sm"></span> ':'')+text;
}
async function run(action='getAll',payload,conn=connection,test=false,auto=false) {
  if(busy) return;
  busy=true;
  document.body.classList.add('busy');
  const loading=action==='getAll';
  status(loading?'Memuat...':'Menyimpan...',true);
  const root=modal.open?modal:document;
  const controls=[...root.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')];
  controls.forEach(el=>el.disabled=true);
  try {
    const result=await API.request(conn,action,payload,!test);
    if(test) {toast('Koneksi berhasil.'); return;}
    const changed=JSON.stringify(result)!==JSON.stringify(data);
    data=result;
    connection=conn;
    if(!auto) modal.close();
    if(!auto || changed) render();
    if(!loading) toast(conn.local?'Data lokal tersimpan.':'Data tersimpan di Google Sheets.');
  } catch(err) {
    toast(err.message,true);
    status('Gagal / Offline');
    return;
  } finally {
    controls.forEach(el=>el.disabled=false);
    busy=false;
    document.body.classList.remove('busy');
    if(test) status(connection.local?'Demo lokal':'Tes selesai');
  }
  status(connection.local?'Demo lokal':'Tersinkronisasi');
}
function demo() {
  const d=emptyData();
  const base=()=>({id:uid(),created_at:new Date().toISOString(),notes:''});
  d.settings={...defaults,A:'Dimas',B:'Alya',target:75000000,wedding:month(12,21)};
  d.goals=['Gedung','Katering','Mahar','Dokumentasi','MUA & Busana','Cincin'].map((name,i)=>({...base(),name,goal_type:'Nikah',target_amount:[22,25,8,7,8,5][i]*1e6,default_account_owner:i%2?'B':'A',default_account_name:i%2?'Tabungan Alya':'Tabungan Dimas'}));
  for(let i=0;i<6;i++) {
    const date=month(-i);
    ['Gaji','Gaji','Makanan','Transportasi','Belanja','Tagihan'].forEach((category,j)=>d.transactions.push({...base(),date,category,type:types[+(j>=2)],amount:[7200,6100,2100+i*120,820,1560-i*90,1800][j]*1000,contributor:['A','B','Bersama'][j%3],payment_method:['Bank','Bank','E-Wallet','Cash'][j%4]}));
    for(const j of [0,1]) {
      const goal=d.goals[(i+j)%6];
      d.deposits.push({...base(),date,goal_id:goal.id,amount:2450000-i*100000+j*250000,contributor:j?'A':'B',payment_method:'Bank',account_owner:goal.default_account_owner,account_name:goal.default_account_name});
    }
  }
  d.budgets=['Makanan','Transportasi','Belanja'].map((category,i)=>({category,monthly_limit:[2500000,1500000,1500000][i]}));
  return validate(d);
}
const nameOf = key=>settings[key]||'Bersama';
const collected = id=>sum(data.deposits.filter(r=>r.goal_id===id));
const allRows = ()=>data.transactions.concat(data.deposits.map(r=>({...r,category:r.goal_name,type:'Transfer'}))).sort((a,b)=>b.date.localeCompare(a.date)||b.created_at.localeCompare(a.created_at));
const categories = ()=>[...new Set(['Gaji','Bonus','Makanan','Transportasi','Belanja','Tagihan','Kesehatan','Hiburan','Lainnya',...settings.categories.split(',').map(s=>s.trim()),...data.transactions.map(t=>t.category),...data.budgets.map(b=>b.category)].filter(Boolean))];
const savingsCategories = ()=>[...new Set([...settings.savings_categories.split(',').map(s=>s.trim()),...data.goals.map(g=>g.goal_type||'Nikah')].filter(Boolean))];
const totals = rows=>types.map(type=>sum(rows.filter(r=>r.type===type)));
const sourceLabel = r=>r.funding_source==='personal'?'Uang pribadi':'Saldo bersama';
const sharedTotal = rows=>sum(rows.filter(r=>r.funding_source!=='personal'));
function stats() {
  const rows=allRows(), current=rows.filter(r=>r.date.startsWith(monthKey(0)));
  const [income,expense,deposit]=totals(current);
  const [received,spent,saved]=totals(rows);
  const weddingSaved=sum(data.deposits.filter(r=>data.goals.find(g=>g.id===r.goal_id)?.goal_type==='Nikah'));
  const weddingDeposit=sum(data.deposits.filter(r=>r.date.startsWith(monthKey(0))&&data.goals.find(g=>g.id===r.goal_id)?.goal_type==='Nikah'));
  const groups=new Map();
  current.filter(r=>r.type===types[1]).forEach(r=>groups.set(r.category,(groups.get(r.category)||0)+r.amount));
  const days=settings.wedding?(Date.parse(settings.wedding)-Date.parse(today()))/86400000:null;
  return {rows,current,income,expense,deposit,saved,weddingSaved,weddingDeposit,balance:received-spent-sharedTotal(data.deposits),rate:percent(sharedTotal(current.filter(r=>r.type==='Transfer')),income),groups,days};
}
function wedding() {
  const {days,weddingSaved}=currentStats;
  return `<section class="panel hero"><div class="line"><div><small>${icon('heart')} Tabungan Nikah · ${percent(weddingSaved,settings.target)}</small><h4>${rp(weddingSaved)} <small>/ ${settings.target?rp(settings.target):'Belum ada target'}</small></h4></div><div>${days===null?'Atur tanggal pernikahan':days<0?'Tanggal sudah lewat':days===0?'Hari pernikahan!':`${days} hari lagi`}<br><small>${settings.wedding?dateLabel(settings.wedding):''}</small></div>${btn('profile','Atur target','sliders','mini')}</div>${bar(weddingSaved,settings.target,'#b1d7ae')}</section>`;
}
function dashboard() {
  const s=currentStats;
  const list=[['Saldo Bersama',rp(s.balance)],['Total Tabungan',rp(s.saved)],['Pemasukan',rp(s.income)],['Pengeluaran',rp(s.expense)],['Setoran Bulan Ini',rp(s.deposit)],['Rasio Menabung dari Saldo Bersama',s.rate]];
  const chart=(title,id,visible)=>panel(title,visible?`<div class="chart"><canvas id="${id}"></canvas></div>`:empty('Belum ada data.'));
  return head(`Halo, ${esc(settings.A)} & ${esc(settings.B)}!`,btn('transaction','Transaksi','plus-lg','primary'))+wedding()+`<small>Saldo tersedia sepanjang waktu · Cashflow ${new Date().toLocaleDateString('id-ID',{month:'long',year:'numeric'})}</small><div class="grid stats">${list.map(([k,v])=>`<div class="panel"><small>${k}</small><h4>${v}</h4></div>`).join('')}</div><div class="grid">${chart('Tren Cashflow','trend',s.rows.length)}${chart('Pengeluaran Bulan Ini','composition',s.expense)}</div>${chart('Alokasi Dana Nikah','allocation',data.goals.length)}`;
}
function drawCharts() {
  if(!window.Chart) return;
  const colors=['#489675','#d78966','#829bc3','#d7bb68','#ab8bb7','#6c9593'];
  Chart.defaults.color=getComputedStyle(document.body).color;
  function plot(id,type,labels,datasets) {
    const canvas=$('#'+id);
    if(!canvas) return;
    charts.push(new Chart(canvas,{type,data:{labels,datasets},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom'},tooltip:{callbacks:{label:c=>`${c.dataset.label||c.label}: ${rp(c.raw)}`}}},scales:type==='doughnut'?{}:{y:{beginAtZero:true,ticks:{callback:n=>new Intl.NumberFormat('id-ID',{notation:'compact'}).format(n)}}}}}));
  }
  const months=[-5,-4,-3,-2,-1,0].map(monthKey);
  const values=months.map(m=>totals(currentStats.rows.filter(r=>r.date.startsWith(m))));
  plot('trend','line',months.map(m=>new Date(m+'-01T12:00').toLocaleDateString('id-ID',{month:'short'})),types.map((label,i)=>({label,data:values.map(v=>v[i]),borderColor:colors[i],backgroundColor:colors[i],tension:.32})));
  plot('composition','doughnut',[...currentStats.groups.keys()],[{backgroundColor:colors,data:[...currentStats.groups.values()]}]);
  const weddingGoals=data.goals.filter(g=>(g.goal_type||'Nikah')==='Nikah');
  plot('allocation','bar',weddingGoals.map(g=>g.name),[{label:'Target',backgroundColor:'#bbcec5',data:weddingGoals.map(g=>g.target_amount)},{label:'Terkumpul',backgroundColor:colors[0],data:weddingGoals.map(g=>collected(g.id))}]);
}

function goalCard(g) {
  const got=collected(g.id);
  const owner=g.default_account_owner||'Bersama';
  return `<section class="panel"><div class="line"><div><small>${esc(g.goal_type||'Nikah')}</small><h3>${esc(g.name)}</h3><small>${percent(got,g.target_amount)} · ${rp(got)} dari ${rp(g.target_amount)}</small></div><div>${btn('deposit','Setor','plus','mini primary',g.id)} ${btn('goalEdit','','pencil','mini',g.id)} ${btn('deleteGoal','','trash','mini',g.id)}</div></div>${bar(got,g.target_amount)}<small>${icon('bank')} Rekening tujuan: ${esc(nameOf(owner))}${g.default_account_name?' · '+esc(g.default_account_name):''}</small><br><small>${esc(g.notes||'Belum ada catatan')}</small></section>`;
}
function savingsPage() {
  const deposits=data.deposits.slice().sort((a,b)=>b.date.localeCompare(a.date));
  const groups=savingsCategories().filter(category=>data.goals.some(g=>(g.goal_type||'Nikah')===category)).map(category=>{
    const goals=data.goals.filter(g=>(g.goal_type||'Nikah')===category);
    const target=sum(goals,'target_amount'),saved=sum(goals.map(g=>({amount:collected(g.id)})));
    return `<section><div class="line"><div><h3>${esc(category)}</h3><small>${rp(saved)} terkumpul dari target pos ${rp(target)}</small></div></div><div class="grid">${goals.map(goalCard).join('')}</div></section>`;
  }).join('');
  return head('Tabungan',btn('goal','Buat tabungan','plus-lg','primary'))+(data.goals.some(g=>(g.goal_type||'Nikah')==='Nikah')?wedding():'')+`<div class="grid">${groups||empty('Belum ada tabungan. Buat kategori dan pos tabungan pertama kalian.')}</div>`+panel(`Riwayat Setoran (${deposits.length})`,deposits.length?`<div class="scroll"><table><thead><tr><th>Tanggal</th><th>Kategori</th><th>Pos</th><th>Sumber dana</th><th>Rekening tujuan</th><th>Kontributor</th><th>Nominal</th><th>Catatan</th><th></th></tr></thead><tbody>${deposits.map(r=>{const goal=data.goals.find(g=>g.id===r.goal_id);return `<tr><td>${dateLabel(r.date)}</td><td>${esc(goal?.goal_type||'Nikah')}</td><td>${esc(r.goal_name)}</td><td>${sourceLabel(r)}</td><td>${esc(nameOf(r.account_owner||goal?.default_account_owner||'Bersama'))}${r.account_name?' · '+esc(r.account_name):''}</td><td>${esc(nameOf(r.contributor))}</td><td>${rp(r.amount)}</td><td>${esc(r.notes||'—')}</td><td>${btn('depositEdit','','pencil','mini',r.id)} ${btn('deleteDeposit','','trash','mini',r.id)}</td></tr>`}).join('')}</tbody></table></div>`:empty('Belum ada setoran.'));
}
function transactionsPage() {
  const f=filters;
  const rows=allRows().filter(r=>(!f.from||r.date>=f.from)&&(!f.to||r.date<=f.to)&&(!f.type||r.type===f.type)&&(!f.category||r.category===f.category)&&(!f.contributor||r.contributor===f.contributor)&&(!f.q||`${r.notes} ${r.category}`.toLowerCase().includes(f.q.toLowerCase()))).sort((a,b)=>f.sort==='old'?a.date.localeCompare(b.date):f.sort==='amount'?b.amount-a.amount:b.date.localeCompare(a.date));
  return head('Cashflow',`${btn('transaction','Catat transaksi','plus-lg','primary')} ${btn('setoran','Transfer ke tabungan','piggy-bank')} ${btn('export','Ekspor','download')}`)+`<section class="panel"><div class="filters"><input aria-label="Dari tanggal" type="date" data-filter="from" value="${esc(f.from||'')}"><input aria-label="Sampai tanggal" type="date" data-filter="to" value="${esc(f.to||'')}"><select aria-label="Filter jenis" data-filter="type"><option value="">Semua jenis</option>${types.map(x=>`<option ${f.type===x?'selected':''}>${x}</option>`).join('')}</select><select aria-label="Filter kategori" data-filter="category"><option value="">Semua kategori</option>${categories().map(x=>`<option ${f.category===x?'selected':''}>${esc(x)}</option>`).join('')}</select><select aria-label="Kontributor" data-filter="contributor"><option value="">Semua kontributor</option>${['A','B','Bersama'].map(x=>`<option value="${x}" ${f.contributor===x?'selected':''}>${esc(nameOf(x))}</option>`).join('')}</select><select aria-label="Urutkan transaksi" data-filter="sort"><option value="new" ${f.sort!=='old'&&f.sort!=='amount'?'selected':''}>Terbaru dahulu</option><option value="old" ${f.sort==='old'?'selected':''}>Terlama dahulu</option><option value="amount" ${f.sort==='amount'?'selected':''}>Nominal terbesar</option></select><input aria-label="Cari catatan" data-filter="q" placeholder="Cari catatan / kategori" value="${esc(f.q||'')}"></div><div class="line"><small>${rows.length} transaksi</small><small>Masuk ${rp(sum(rows.filter(r=>r.type==='Pemasukan')))} · Keluar ${rp(sum(rows.filter(r=>r.type==='Pengeluaran')))} · Tabungan ${rp(sum(rows.filter(r=>r.type==='Transfer')))}</small></div><div class="scroll">${rows.length?`<table><thead><tr><th>Tanggal</th><th>Jenis</th><th>Kategori</th><th>Nominal</th><th>Sumber dana</th><th>Rekening tujuan</th><th>Kontributor</th><th>Metode</th><th>Catatan</th><th></th></tr></thead><tbody>${rows.map(r=>{const d=data.deposits.find(x=>x.id===r.id);return `<tr><td>${dateLabel(r.date)}</td><td>${esc(r.type)}</td><td>${esc(r.category)}</td><td class="${r.type==='Pemasukan'?'good':r.type==='Pengeluaran'?'bad':''}">${rp(r.amount)}</td><td>${d?sourceLabel(d):'?'}</td><td>${d?esc(nameOf(d.account_owner||'Bersama'))+(d.account_name?' · '+esc(d.account_name):''):'—'}</td><td>${esc(nameOf(r.contributor))}</td><td>${esc(r.payment_method||'Bank')}</td><td>${esc(r.notes||'—')}</td><td>${r.type==='Transfer'?btn('depositEdit','','pencil','mini',r.id):`${btn('transactionEdit','','pencil','mini',r.id)} ${btn('deleteTransaction','','trash','mini',r.id)}`}</td></tr>`}).join('')}</tbody></table>`:empty('Tidak ada transaksi yang cocok.')}</div></section>`+budgetPanel();
}
function budgetPanel() {
  const entries=data.budgets.map(b=>{
    const spent=sum(currentStats.current.filter(r=>r.type==='Pengeluaran'&&r.category===b.category));
    const ratio=spent/b.monthly_limit;
    const cls=ratio>=1?'bad':ratio>=.8?'warn':'good';
    return `<div class="line"><span>${esc(b.category)} · ${rp(spent)} / ${rp(b.monthly_limit)}</span><span class="${cls}">${ratio>=1?'Melebihi':ratio>=.8?'Mendekati':'Aman'}</span></div>${bar(spent,b.monthly_limit,ratio>=1?'#b34637':ratio>=.8?'#c18b40':'#61a186')}`;
  }).join('');
  return panel('Budget Bulanan',`${entries||empty('Budget belum diatur.')}${btn('budgets','Atur budget','sliders')}`);
}
function analysisData(extra=0) {
  const s=currentStats;
  const weddingIds=new Set(data.goals.filter(g=>(g.goal_type||'Nikah')==='Nikah').map(g=>g.id));
  const windowRows=data.deposits.filter(r=>weddingIds.has(r.goal_id)&&r.date>=month(-5));
  const monthly=Math.round(sum(windowRows)/6);
  const remaining=Math.max(0,settings.target-s.weddingSaved);
  const due=settings.wedding?Math.max(0,(Date.parse(settings.wedding)-Date.parse(today()))/86400000/30.4375):0;
  const required=due?Math.ceil(remaining/due):0;
  const rate=monthly+extra;
  const months=rate?Math.ceil(remaining/rate):Infinity;
  const eta=Number.isFinite(months)?new Date(new Date().getFullYear(),new Date().getMonth()+months,1):null;
  const onTime=months<=due;
  const lastSpent=sum(s.rows.filter(r=>r.type==='Pengeluaran'&&r.date.startsWith(monthKey(-1))));
  const largest=[...s.groups.entries()].sort((a,b)=>b[1]-a[1])[0];
  const daysThisMonth=new Date().getDate();
  let score=55;
  score+=s.rate==='—'?0:Math.min(20,Math.floor(Number(s.rate.replace('%',''))/5));
  if(s.balance>0) score+=10;
  if(s.income>=s.expense) score+=10;
  if(data.budgets.every(b=>sum(s.current.filter(r=>r.type==='Pengeluaran'&&r.category===b.category))<=b.monthly_limit)) score+=5;
  score=Math.max(0,Math.min(100,score));
  const label=score>=80?'Sehat':score>=60?'Cukup sehat':'Perlu perhatian';
  return {monthly,remaining,due,required,rate,months,eta,onTime,lastSpent,largest,daysThisMonth,score,label,extra};
}
function analysisPage() {
  const a=analysisData(number(filters.whatif||'0'));
  const change=a.lastSpent?Math.round((currentStats.expense-a.lastSpent)/a.lastSpent*100):null;
  const latest=a.largest?`Kategori terbesar bulan ini adalah <b>${esc(a.largest[0])}</b> sebesar <b>${rp(a.largest[1])}</b>.`:'Belum ada pengeluaran bulan ini untuk dibandingkan.';
  const trend=change===null?'Belum ada data bulan lalu.':`Pengeluaran ${change>0?'naik':change<0?'turun':'sama'} ${Math.abs(change)}% dibanding bulan lalu (${rp(a.lastSpent)}).`;
  const progress=a.monthly?`Dengan rata-rata setoran nikah ${rp(a.monthly)}/bulan, estimasi target tercapai <b>${dateLabel(iso(a.eta))}</b> (${a.onTime?'lebih cepat atau sesuai':'tertinggal'} dari target).`:'Tambahkan setoran nikah untuk melihat proyeksi tanggal tercapai.';
  return head('Smart Analisis')+`<div class="grid stats"><div class="panel"><small>Kesehatan keuangan</small><h4>${a.score}/100 · ${a.label}</h4></div><div class="panel"><small>Run rate setoran nikah</small><h4>${rp(a.monthly)}/bln</h4></div><div class="panel"><small>Rekomendasi nikah hingga tanggal acara</small><h4>${rp(a.required)}/bln</h4><small>≈ ${rp(Math.ceil(a.required/2))} per orang</small></div><div class="panel"><small>Total semua tabungan</small><h4>${rp(currentStats.saved)}</h4></div></div>${panel('Ringkasan untuk kalian',`<p>${progress}</p><p>${latest} ${trend}</p><p>Pengeluaran rata-rata saat ini sekitar <b>${rp(Math.round(currentStats.expense/a.daysThisMonth))}/hari</b>.</p><small>Poin evaluasi: saldo ${currentStats.balance>0?'positif':'belum positif'}; setoran bulan ini ${rp(currentStats.deposit)}; pengeluaran bulan ini ${rp(currentStats.expense)}; budget ${data.budgets.length?'sudah dipantau':'belum diatur'}.</small>`)}${panel('Simulasi What-If',`<label>Tambahan setoran nikah per bulan<input id="whatif" type="number" min="0" step="50000" value="${a.extra}"></label><div id="whatifResult"><p>${a.extra?`Dengan tambahan ${rp(a.extra)}/bulan, estimasi target tercapai dalam <b>${Number.isFinite(a.months)?a.months+' bulan':'belum dapat diproyeksikan'}</b>.`:'Masukkan tambahan setoran bulanan untuk melihat perubahan estimasi.'}</p></div>`)}`;
}
function settingsPage() {
  const conn=connection.local?'Mode lokal':esc(connection.url);
  const exportActions=`${btn('export','Excel / CSV','file-earmark-spreadsheet')} ${btn('backup','Backup JSON','download')} ${btn('restore','Restore JSON','upload')} ${settings.sheet?`<a class="button" target="_blank" rel="noopener" href="${esc(settings.sheet)}">${icon('google')} Buka Google Sheets</a>`:''}`;
  return head('Pengaturan')+panel('Pasangan & target',`<p>${esc(settings.A)} & ${esc(settings.B)} · ${settings.target?rp(settings.target):'Target belum diatur'} · ${settings.wedding?dateLabel(settings.wedding):'Tanggal belum diatur'}</p>${btn('profile','Ubah profil & target','pencil')}`)+panel('Kategori kustom',`<p>Tabungan: ${esc(settings.savings_categories)}<br>Cashflow: ${esc(settings.categories||'Belum ada kategori tambahan')}</p>`)+budgetPanel()+panel('Ekspor & cadangan',exportActions)+panel('Koneksi Google Sheets',`<p>${conn}</p>${connection.local?btn('connect','Hubungkan Google Sheets','link'):btn('test','Tes koneksi','wifi')}`)+panel('Reset data',btn('reset','Reset semua data','trash'));
}
function render() {
  settings={...defaults,...data.settings};
  currentStats=stats();
  $('#login').hidden=true;
  $('#app').hidden=false;
  $('#sync').hidden=false;
  $('#logout').hidden=false;
  $('#status').textContent=connection.local?'Demo lokal':'Tersinkronisasi';
  document.querySelector('#app nav').innerHTML=pages.map(([label,bi],i)=>`<button data-page="${i}" class="${i===page?'active':''}">${icon(bi)}${label}</button>`).join('');
  view.innerHTML=[dashboard,savingsPage,transactionsPage,analysisPage,settingsPage][page]();
  charts.forEach(c=>c.destroy()); charts=[];
  if(page===0) drawCharts();
  document.title=pages[page][0]+' — SakuKita';
}
function input(label,name,value='',type='text',opts='') {
  return `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${opts}></label>`;
}
function select(label,name,choices,value) {
  return `<label>${label}<select name="${name}" required>${choices.map(([v,l])=>`<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(l)}</option>`).join('')}</select></label>`;
}
function txForm(row={}) {
  const edit=!!row.id;
  const opts=[...categories().map(c=>[c,c]),['__custom','＋ Kategori baru…']];
  const body=select('Jenis','type',types.filter(t=>t!=='Transfer').map(t=>[t,t]),row.type||'Pengeluaran')+`<label>Kategori<select id="txCat" name="category" required>${opts.map(([v,l])=>`<option value="${esc(v)}" ${v===row.category?'selected':''}>${esc(l)}</option>`).join('')}</select></label><div id="customCat"></div>`+input('Nominal (Rupiah)','amount',row.amount||'','number','min="1" step="1" data-money required')+input('Tanggal','date',row.date||today(),'date','required')+select('Kontributor','contributor',[['A',nameOf('A')],['B',nameOf('B')],['Bersama','Bersama']],row.contributor||'Bersama')+select('Metode pembayaran','payment_method',['Cash','Bank','E-Wallet'].map(x=>[x,x]),row.payment_method||'Bank')+input('Catatan','notes',row.notes||'','text','maxlength="2000"');
  popup(edit?'Ubah transaksi':'Catat transaksi',body,async values=>{
    if(values.category==='__custom') values.category='';
    const chosen=$('#txCat').value;
    if(chosen==='__custom') {
      const cat=$('#newCategory').value.trim();
      if(!cat) return toast('Isi nama kategori baru.',true);
      values.category=cat;
    }
    if(!values.category) return toast('Pilih atau isi kategori.',true);
    const next={...row,...values,amount:values.amount,created_at:row.created_at||new Date().toISOString(),id:row.id||uid()};
    if(chosen==='__custom') await saveSettings({...settings,categories:[...new Set([...settings.categories.split(',').map(s=>s.trim()).filter(Boolean),values.category])].join(',')});
    run(edit?'updateTransaction':'addTransaction',next);
  });
  const cat=$('#txCat');
  cat.onchange=()=>$('#customCat').innerHTML=cat.value==='__custom'?input('Kategori baru','custom_category','','text','id="newCategory" maxlength="80" required'):'';
}
function goalForm(row={}) {
  const edit=!!row.id;
  const typeOptions=savingsCategories().map(x=>`<option value="${esc(x)}">`).join('');
  const body=input('Kategori tabungan','goal_type',row.goal_type||'Nikah','text',`required maxlength="80" list="savingTypes"`)+`<datalist id="savingTypes">${typeOptions}</datalist>`+input('Nama pos / tujuan','name',row.name||'','text','required maxlength="80"')+input('Target nominal (Rupiah)','target_amount',row.target_amount||'','number','min="1" data-money required')+select('Rekening tujuan default','default_account_owner',[['A',nameOf('A')],['B',nameOf('B')],['Bersama','Rekening bersama']],row.default_account_owner||'Bersama')+input('Nama rekening / bank','default_account_name',row.default_account_name||'Rekening bersama','text','required maxlength="100" placeholder="Contoh: BCA ••1234"')+input('Catatan','notes',row.notes||'','text','maxlength="2000"');
  popup(edit?'Ubah tabungan':'Buat tabungan',body,v=>run(edit?'updateGoal':'addGoal',{...row,...v,target_amount:v.target_amount,id:row.id||uid(),created_at:row.created_at||new Date().toISOString()}));
}
function depositForm(row={}) {
  const edit=!!row.id;
  const goal=data.goals.find(g=>g.id===(row.goal_id||data.goals[0]?.id));
  const body=select('Pos tabungan','goal_id',data.goals.map(g=>[g.id,`${g.goal_type||'Nikah'} · ${g.name}`]),goal?.id||'').replace('<select name="goal_id"','<select id="depositGoal" name="goal_id"')+select('Uang masuk ke rekening','account_owner',[['A',nameOf('A')],['B',nameOf('B')],['Bersama','Rekening bersama']],row.account_owner||goal?.default_account_owner||'Bersama').replace('<select name="account_owner"','<select id="depositOwner" name="account_owner"')+input('Nama rekening / bank','account_name',row.account_name||goal?.default_account_name||'Rekening belum diberi nama','text','id="depositAccount" required maxlength="100" placeholder="Contoh: BCA ••1234"')+input('Nominal setoran (Rupiah)','amount',row.amount||'','number','min="1" data-money required')+input('Tanggal','date',row.date||today(),'date','required')+select('Disetor oleh','contributor',[['A',nameOf('A')],['B',nameOf('B')],['Bersama','Bersama']],row.contributor||'Bersama')+select('Metode pembayaran','payment_method',['Cash','Bank','E-Wallet'].map(x=>[x,x]),row.payment_method||'Bank')+input('Catatan','notes',row.notes||'','text','maxlength="2000"');
  const source=select('Sumber dana','funding_source',[['personal','Uang pribadi'],['shared','Saldo bersama']],row.funding_source||(edit?'shared':'personal'));
  popup(edit?'Ubah setoran':'Setor tabungan',source+'<small>Uang pribadi langsung masuk tabungan. Pilih Saldo bersama jika uang diambil dari Cashflow.</small>'+body,v=>run(edit?'updateDeposit':'addDeposit',{...row,...v,amount:v.amount,id:row.id||uid(),created_at:row.created_at||new Date().toISOString()}));
  $('#depositGoal').onchange=()=>{
    const selected=data.goals.find(g=>g.id===$('#depositGoal').value);
    if(!selected) return;
    $('#depositOwner').value=selected.default_account_owner||'Bersama';
    $('#depositAccount').value=selected.default_account_name||'';
  };
}
function goalDeposit(id,funding_source='personal') { if(!data.goals.length) return toast('Buat pos tabungan dahulu.',true); depositForm({goal_id:id,funding_source}); }
function saveSettings(s) { return run('saveSettings',s); }
function profileForm() {
  popup('Profil & target',input('Nama pasangan A','A',settings.A,'text','required maxlength="80"')+input('Nama pasangan B','B',settings.B,'text','required maxlength="80"')+input('Target total nikah (Rupiah)','target',settings.target||'','number','min="1" data-money required')+input('Tanggal pernikahan','wedding',settings.wedding||'','date','required')+input('Kategori tabungan (pisahkan koma)','savings_categories',settings.savings_categories,'text','required maxlength="500"')+input('Kategori cashflow kustom (pisahkan koma)','categories',settings.categories,'text','maxlength="500"')+input('Link Google Sheets','sheet',settings.sheet,'url','placeholder="https://docs.google.com/spreadsheets/d/..."'),v=>saveSettings({...v,target:v.target}));
}
function budgetsForm() {
  popup('Budget bulanan',`<div class="grid">${categories().map(cat=>input(cat,'budget_'+cat,data.budgets.find(b=>b.category===cat)?.monthly_limit||'','number','min="0" step="1"')).join('')}</div>`,v=>{
    const budgets=Object.entries(v).filter(([k,val])=>k.startsWith('budget_')&&val).map(([k,val])=>({category:k.slice(7),monthly_limit:number(val)})).filter(b=>b.monthly_limit>0);
    run('saveBudgets',budgets);
  });
}
function csvCell(value) { return '"'+String(value??'').replace(/"/g,'""')+'"'; }
function exportBook(format) {
  const deposits=data.deposits.map(r=>({Tanggal:r.date,Kategori:data.goals.find(g=>g.id===r.goal_id)?.goal_type||'Nikah',Pos:r.goal_name,Sumber_Dana:sourceLabel(r),Pemilik_Rekening:nameOf(r.account_owner||'Bersama'),Nama_Rekening:r.account_name||'',Kontributor:nameOf(r.contributor),Nominal:r.amount,Catatan:r.notes||''}));
  const cash=allRows().map(r=>({Tanggal:r.date,Jenis:r.type,Sumber_Dana:r.type==='Transfer'?sourceLabel(r):'',Kategori:r.category,Nominal:r.amount,Kontributor:nameOf(r.contributor),Metode:r.payment_method||'',Catatan:r.notes||''}));
  const goals=data.goals.map(g=>({Kategori:g.goal_type||'Nikah',Pos:g.name,Rekening_Default:nameOf(g.default_account_owner||'Bersama'),Nama_Rekening:g.default_account_name||'',Target:g.target_amount,Terkumpul:collected(g.id),Persentase:percent(collected(g.id),g.target_amount),Catatan:g.notes}));
  const summary=[{Pasangan_A:settings.A,Pasangan_B:settings.B,Saldo_Bersama:currentStats.balance,Target_Nikah:settings.target,Tabungan_Nikah:currentStats.weddingSaved,Total_Semua_Tabungan:currentStats.saved,Pemasukan_Bulan_Ini:currentStats.income,Pengeluaran_Bulan_Ini:currentStats.expense,Rasio_Menabung:currentStats.rate,Tanggal_Pernikahan:settings.wedding}];
  if(format==='csv') {
    const sections=[['Ringkasan',summary],['Cashflow',cash],['Tabungan',goals],['Riwayat_Setoran',deposits]];
    const text=sections.map(([name,rows])=>name+'\r\n'+(rows.length?[Object.keys(rows[0]).map(csvCell).join(','),...rows.map(r=>Object.values(r).map(csvCell).join(','))].join('\r\n'):'')).join('\r\n\r\n');
    const blob=new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'});
    download(blob,`sakukita-${today()}.csv`);
  } else {
    const wb=XLSX.utils.book_new();
    [['Ringkasan',summary],['Cashflow',cash],['Tabungan',goals],['Riwayat_Setoran',deposits]].forEach(([name,rows])=>{
      const ws=XLSX.utils.json_to_sheet(rows.length?rows:[{}]);
      ws['!cols']=Object.keys(rows[0]||{Data:''}).map(k=>({wch:Math.min(36,Math.max(14,k.length+4))}));
      XLSX.utils.book_append_sheet(wb,ws,name);
    });
    XLSX.writeFile(wb,`sakukita-${today()}.${format}`);
  }
}
function download(blob,name) { const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000); }
function backup() {
  download(new Blob([JSON.stringify({format:'SakuKita',version:1,exported_at:new Date().toISOString(),data},null,2)],{type:'application/json'}),`sakukita-backup-${today()}.json`);
}
function restore() {
  const file=document.createElement('input');file.type='file';file.accept='.json,application/json';
  file.onchange=async()=>{
    if(!file.files[0]) return;
    try {
      const parsed=JSON.parse(await file.files[0].text());
      confirmAction('Data saat ini akan diganti dengan isi backup JSON.',()=>run('restore',validate(parsed.data),connection),true);
    } catch(e) {toast('File backup tidak valid: '+e.message,true);}
  };
  file.click();
}
function connectForm() {
  popup('Hubungkan Google Sheets',input('URL Web App Apps Script','url',connection.local?'':connection.url||'','url','required placeholder="https://script.google.com/macros/s/.../exec"')+input('Passcode','token',connection.local?'':connection.token||'','password','required autocomplete="current-password"'),async v=>{
    const next={url:v.url.trim(),token:v.token};
    await run('getAll',undefined,next);
    if(!busy && !connection.local && connection.url===next.url) {
      localStorage.setItem('sakukita.v1',JSON.stringify({connection:next,data}));
      modal.close();toast('Google Sheets tersambung.');
    }
  });
}
function guide() {
  popup('Panduan mulai',`<ol><li>Buat Google Sheets baru, buka <b>Extensions → Apps Script</b>, lalu tempel seluruh isi <code>apps-script/Code.gs</code>.</li><li>Di <b>Project Settings → Script properties</b>, tambahkan <code>ACCESS_TOKEN</code> dengan passcode panjang buatan kalian.</li><li>Pilih fungsi <code>setupSheets</code> lalu Run. Izinkan akses spreadsheet.</li><li><b>Deploy → New deployment → Web app</b>; Execute as <b>Me</b>, Who has access <b>Anyone</b>. Salin URL berakhiran <code>/exec</code>.</li><li>Masukkan URL dan passcode di halaman masuk. URL Sheet bisa disimpan dari Pengaturan.</li><li>Push folder ini ke GitHub. Buka <b>Settings → Pages</b>, pilih branch (misalnya <code>main</code>) dan folder <code>/(root)</code>, lalu Save.</li></ol><p><b>Penting:</b> Web App harus dapat diakses publik agar GitHub Pages dapat menghubungi endpoint. Passcode disimpan di perangkat browser; siapa pun yang memilikinya bisa mengakses data.</p>`);
}
function deleteBy(action,id,label) {
  confirmAction(`Hapus ${label}? Tindakan ini tidak bisa dibatalkan.`,()=>run(action,{id}));
}
document.addEventListener('click',e=>{
  const nav=e.target.closest('[data-page]');
  if(nav) {page=Number(nav.dataset.page);filters={};render();return;}
  const button=e.target.closest('[data-act]');
  if(!button||button.disabled) return;
  const {act,id}=button.dataset;
  if(act==='close') modal.close();
  else if(act==='yes') {const fn=confirmed;confirmed=null;modal.close();fn?.();}
  else if(act==='theme') theme(document.documentElement.dataset.bsTheme==='dark'?'light':'dark');
  else if(act==='guide') guide();
  else if(act==='demo') {connection={local:true};data=demo();localStorage.setItem('sakukita.v1',JSON.stringify({connection,data}));render();}
  else if(act==='reset') confirmAction('Seluruh transaksi, setoran, pos, budget, dan pengaturan akan dihapus.',()=>run('resetAll'),true);
  else if(act==='sync') run('getAll');
  else if(act==='connect') connectForm();
  else if(act==='disconnect') confirmAction(connection.local?'Keluar dari demo dan hapus data demo yang tersimpan di perangkat ini?':'Keluar dan hapus koneksi serta cache perangkat ini?',()=>{API.clear();connection={local:true};data=emptyData();page=0;$('#app').hidden=true;$('#login').hidden=false;$('#sync').hidden=true;$('#logout').hidden=true;status('Belum terhubung');document.title='SakuKita — Tabungan Pasangan & Cashflow';});
  else if(act==='test') run('getAll',undefined,connection,true);
  else if(act==='eye') {const input=button.parentElement.querySelector('input');input.type=input.type==='password'?'text':'password';}
  else if(act==='profile') profileForm();
  else if(act==='transaction') txForm();
  else if(act==='transactionEdit') txForm(data.transactions.find(r=>r.id===id));
  else if(act==='goal') goalForm();
  else if(act==='goalEdit') goalForm(data.goals.find(r=>r.id===id));
  else if(act==='deposit') goalDeposit(id);
  else if(act==='setoran') goalDeposit(data.goals[0]?.id,'shared');
  else if(act==='depositEdit') depositForm(data.deposits.find(r=>r.id===id));
  else if(act==='deleteTransaction') deleteBy(act,id,'transaksi');
  else if(act==='deleteDeposit') deleteBy(act,id,'setoran');
  else if(act==='deleteGoal') deleteBy(act,id,'pos tabungan');
  else if(act==='budgets') budgetsForm();
  else if(act==='export') popup('Ekspor data',`<p>Pilih format unduhan.</p>${btn('xls','Excel (.xls)','file-earmark-spreadsheet','primary')} ${btn('xlsx','Excel (.xlsx)','file-earmark-spreadsheet')} ${btn('csv','Spreadsheet (.csv)','filetype-csv')}`);
  else if(['xls','xlsx','csv'].includes(act)) {modal.close();exportBook(act);}
  else if(act==='backup') backup();
  else if(act==='restore') restore();
});
document.addEventListener('change',e=>{
  if(e.target.dataset.filter) {filters[e.target.dataset.filter]=e.target.value;render();}
});
document.addEventListener('input',e=>{
  if(e.target.dataset.filter==='q') {filters.q=e.target.value;render();const q=$('[data-filter="q"]');q.focus();q.setSelectionRange(q.value.length,q.value.length);}
  if(e.target.id==='whatif') {
    filters.whatif=e.target.value;
    const a=analysisData(number(filters.whatif));
    $('#whatifResult').innerHTML=`<p>Dengan tambahan ${rp(a.extra)}/bulan, estimasi target tercapai dalam <b>${Number.isFinite(a.months)?a.months+' bulan':'belum dapat diproyeksikan'}</b>${a.eta?' (sekitar '+dateLabel(iso(a.eta))+')':''}.</p>`;
  }
});
document.querySelector('#connect').addEventListener('submit',async e=>{
  e.preventDefault();
  const values=Object.fromEntries(new FormData(e.target));
  const next={url:values.url.trim(),token:values.token};
  await run('getAll',undefined,next);
  if(connection===next) toast('Google Sheets tersambung.');
});
async function init() {
  theme(localStorage.getItem('sakukita.theme')||'light');
  const saved=API.read();
  if(saved) {
    data=saved.data;
    connection=saved.connection;
    if(connection?.local) {render();return;}
    render();
    await run('getAll',undefined,connection,false,true);
    return;
  }
  connection={local:true};
  status('Belum terhubung');
}
init();
