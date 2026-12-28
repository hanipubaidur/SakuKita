// Aturan data yang sama dipakai oleh mode lokal dan Code.gs.
function emptyData() {
  return {transactions:[], goals:[], deposits:[], budgets:[], settings:{}};
}

function validate(d) {
  const check = (v, msg) => { if (!v) throw Error(msg || 'Struktur data tidak valid.'); };
  const text = x => typeof x === 'string' && x.trim() && x.length <= 2000;
  const amount = x => check(Number.isSafeInteger(x) && x > 0, 'Nominal harus berupa Rupiah positif.');
  const date = x => check(/^\d{4}-\d\d-\d\d$/.test(x) && isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x, 'Tanggal tidak valid.');
  const ids = new Set();
  for (const key of ['transactions','goals','deposits','budgets']) {
    check(Array.isArray(d[key]));
    for (const r of d[key]) {
      if (key === 'budgets') {
        check(text(r.category) && !ids.has(':'+r.category), 'Kategori budget ganda atau kosong.');
        ids.add(':'+r.category);
        amount(r.monthly_limit);
        continue;
      }
      check(text(r.id) && /^[\w-]+$/.test(r.id) && !ids.has(r.id), 'ID ganda atau tidak valid.');
      ids.add(r.id);
      check(typeof r.notes === 'string' && r.notes.length <= 2000 && text(r.created_at));
      if (key === 'goals') {
        if (!r.goal_type) r.goal_type = 'Nikah';
        check(text(r.goal_type), 'Pilih kategori tabungan.');
        check(text(r.name), 'Isi nama pos.');
        amount(r.target_amount);
        if (!r.default_account_owner) r.default_account_owner = 'Bersama';
        if (!r.default_account_name) r.default_account_name = 'Rekening bersama';
        check(['A','B','Bersama'].includes(r.default_account_owner) && typeof r.default_account_name === 'string' && r.default_account_name.trim().length > 0 && r.default_account_name.trim().length <= 100, 'Rekening tujuan pos tidak valid.');
        continue;
      }
      date(r.date);
      amount(r.amount);
      check(['A','B','Bersama'].includes(r.contributor) && ['Cash','Bank','E-Wallet'].includes(r.payment_method), 'Kontributor atau metode tidak valid.');
      if (key === 'transactions') check(['Pemasukan','Pengeluaran'].includes(r.type) && text(r.category), 'Jenis atau kategori tidak valid.');
      else {
        const goal = d.goals.find(g => g.id === r.goal_id);
        check(goal, 'Pos tidak ditemukan. Buat pos terlebih dahulu.');
        r.goal_name = goal.name;
        if (r.funding_source == null || r.funding_source === '') r.funding_source = 'shared';
        check(['personal','shared'].includes(r.funding_source), 'Sumber dana setoran tidak valid.');
        if (!r.account_owner) r.account_owner = goal.default_account_owner || 'Bersama';
        if (!r.account_name) r.account_name = goal.default_account_name || 'Rekening belum diberi nama';
        check(['A','B','Bersama'].includes(r.account_owner) && typeof r.account_name === 'string' && r.account_name.trim().length > 0 && r.account_name.trim().length <= 100, 'Tentukan pemilik dan nama rekening tujuan setoran.');
      }
    }
  }
  const s = d.settings;
  check(s && typeof s === 'object' && !Array.isArray(s));
  for (const [k,v] of Object.entries(s)) {
    check(['A','B','target','wedding','categories','savings_categories','sheet'].includes(k));
    if (k === 'target') amount(v);
    else if (k === 'wedding') date(v);
    else if (k === 'sheet') check(!v || (text(v) && /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/.test(v)), 'Link Google Sheets tidak valid.');
    else check((['categories','savings_categories'].includes(k) && v === '') || text(v), 'Isi nama pasangan.');
  }
  return d;
}

function changeData(d, action, payload) {
  if (action === 'getAll') return validate(d);
  if (action === 'resetAll') return emptyData();
  if (['seedDemo','restore'].includes(action)) return validate(payload);
  if (action === 'saveSettings') d.settings = payload;
  else if (action === 'saveBudgets') d.budgets = payload;
  else {
    const match = /^(add|update|delete)(Transaction|Deposit|Goal)$/.exec(action);
    if (!match) throw Error('Aksi tidak dikenali.');
    const [,op,type] = match;
    const key = type === 'Goal' ? 'goals' : type === 'Deposit' ? 'deposits' : 'transactions';
    const source = key;
    const index = d[source].findIndex(x=>x.id===payload.id);
    if (op === 'add' && index >= 0) return d;
    if (op !== 'add' && index < 0) throw Error('Data sudah berubah. Silakan sinkronkan ulang.');
    if (op === 'delete' && key === 'goals' && d.deposits.some(x=>x.goal_id===payload.id)) throw Error('Pindahkan atau hapus setoran di pos ini dahulu.');
    if (index >= 0) d[source].splice(index,1);
    if (op !== 'delete') d[key].push(payload);
  }
  return validate(d);
}

const API = (() => {
  const key = 'sakukita.v1';
  const read = () => JSON.parse(localStorage.getItem(key) || 'null');
  function save(connection,data) {
    localStorage.setItem(key,JSON.stringify({connection,data}));
    return data;
  }
  let verifiedUrl;
  async function remote({url,token},action,payload) {
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) throw Error('Gunakan URL deployment script.google.com yang berakhir /exec.');
    if (action !== 'getAll' && verifiedUrl !== url) await remote({url,token},'getAll');
    const control = new AbortController();
    const timer = setTimeout(()=>control.abort(),45000);
    let response;
    try {
      const res = await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},redirect:'follow',signal:control.signal,body:JSON.stringify({token,action,payload})});
      if (!res.ok) throw Error();
      response = await res.json();
    } catch {
      throw Error('Koneksi gagal. Periksa internet, URL /exec dan akses Anyone. Sinkronkan untuk memeriksa hasil penyimpanan.');
    } finally { clearTimeout(timer); }
    if (!response.ok) throw Error(response.message || 'Permintaan ditolak.');
    if (response.apiVersion !== 3) throw Error('Backend Apps Script perlu diperbarui untuk fitur sumber dana. Tempel Code.gs terbaru, jalankan setupSheets(), lalu deploy New version.');
    verifiedUrl = url;
    return validate(response.data);
  }
  async function request(connection,action='getAll',payload,cache=true) {
    const data = connection.local ? changeData(read()?.data || emptyData(),action,payload) : await remote(connection,action,payload);
    return cache ? save(connection,data) : data;
  }
  return {read,request,clear:()=>localStorage.removeItem(key)};
})();
