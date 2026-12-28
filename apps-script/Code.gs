const schema = {
  Transactions: ['id','date','type','category','amount','contributor','payment_method','notes','created_at'],
  Savings_Goals: ['id','name','goal_type','target_amount','notes','created_at','default_account_owner','default_account_name'],
  Savings_Deposits: ['id','goal_id','goal_name','date','amount','contributor','notes','created_at','account_owner','account_name','funding_source'],
  Budgets: ['category','monthly_limit'],
  Settings: ['key','value']
};
const API_VERSION = 3;

function locked_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); }
  finally { try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); } }
}

// Gunakan urutan fisik yang sama untuk membaca dan menulis. Tolak header
// ambigu sebelum mengubah sheet agar data tidak bergeser ke kolom lain.
function columns_(sheet,name,setup=false) {
  const expected = schema[name];
  const width = sheet.getLastColumn();
  const cols = width ? sheet.getRange(1,1,1,width).getValues()[0].map(v=>String(v).trim().toLowerCase()) : [];
  const additions = name === 'Savings_Goals' ? ['goal_type','default_account_owner','default_account_name'] :
    name === 'Savings_Deposits' ? ['account_owner','account_name','funding_source'] : [];
  const invalid = cols.findIndex((c,i)=>!expected.includes(c) || cols.indexOf(c)!==i);
  if (invalid >= 0) throw Error('Periksa header '+name+' kolom '+(invalid+1)+': kosong, ganda, atau tidak dikenal. Header yang didukung: '+expected.join(', '));
  const missing = expected.filter(c=>!cols.includes(c));
  if (missing.length && (!setup || (width && missing.some(c=>!additions.includes(c))))) {
    throw Error('Header '+name+' kurang: '+missing.join(', ')+'. '+(setup?'Periksa baris pertama sebelum melanjutkan.':'Jalankan setupSheets() dari spreadsheet terkait, lalu deploy versi terbaru.'));
  }
  return cols;
}

function setupSheets() {
  locked_(() => {
    const book = SpreadsheetApp.getActiveSpreadsheet();
    if (!book) throw Error('Buka Apps Script dari spreadsheet yang akan digunakan.');
    for (const name of Object.keys(schema)) {
      const sheet = book.getSheetByName(name);
      if (sheet) columns_(sheet,name,true);
    }
    for (const [name,cols] of Object.entries(schema)) {
      const sheet = book.getSheetByName(name) || book.insertSheet(name);
      const current = columns_(sheet,name,true);
      const missing = cols.filter(c=>!current.includes(c));
      if (missing.length) {
        while (sheet.getMaxColumns() < cols.length) sheet.insertColumnAfter(sheet.getMaxColumns());
        sheet.getRange(1,current.length+1,1,missing.length).setValues([missing]).setBackground('#28664f').setFontColor('white').setFontWeight('bold');
        if (missing.includes('goal_type') && sheet.getLastRow()>1) {
          const ids = sheet.getRange(2,current.indexOf('id')+1,sheet.getLastRow()-1,1).getValues();
          sheet.getRange(2,current.length+missing.indexOf('goal_type')+1,ids.length,1).setValues(ids.map(([id])=>[id ? 'Nikah' : '']));
        }
      }
      sheet.setFrozenRows(1);
    }
    PropertiesService.getScriptProperties().setProperty('BOOK_ID',book.getId());
  });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() { return json_({ok:true,message:'API aktif',apiVersion:API_VERSION}); }

function doPost(e) {
  try {
    const {token,action,payload} = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const secret = props.getProperty('ACCESS_TOKEN');
    if (!secret || token !== secret) throw Error('Passcode salah atau ACCESS_TOKEN belum diatur.');
    return locked_(() => {
      const bookId = props.getProperty('BOOK_ID');
      if (!bookId) throw Error('Spreadsheet belum disiapkan. Buka Apps Script dari Google Sheets ini, jalankan setupSheets(), lalu deploy ulang Web App.');
      const book = SpreadsheetApp.openById(bookId);
      const rows = {}, layout = {};
      for (const name of Object.keys(schema)) {
        const sheet = book.getSheetByName(name);
        if (!sheet) throw Error('Jalankan setupSheets terlebih dahulu.');
        const cols = layout[name] = columns_(sheet,name);
        const values = sheet.getRange(1,1,Math.max(1,sheet.getLastRow()),cols.length).getValues().slice(1);
        rows[name] = values.filter(r=>r.some(v=>v!=='')).map(row=>Object.fromEntries(cols.map((k,i)=>{
          const v = row[i];
          return [k,v instanceof Date ? Utilities.formatDate(v,book.getSpreadsheetTimeZone(),'yyyy-MM-dd') : v];
        })));
      }
      // changeData mutates the arrays supplied here. Keep the Sheets snapshot
      // separate so the persistence comparison can detect every modification.
      const originalRows = JSON.parse(JSON.stringify(rows));
      const methods = new Map(rows.Transactions.filter(t=>t.type==='Transfer').map(t=>[t.id,t.payment_method]));
      let data = {
        transactions:rows.Transactions.filter(t=>t.type!=='Transfer'),
        goals:rows.Savings_Goals,
        deposits:rows.Savings_Deposits.map(r=>({...r,payment_method:methods.get(r.id)||'Bank'})),
        budgets:rows.Budgets,
        settings:Object.fromEntries(rows.Settings.map(r=>[r.key,r.value]))
      };
      if (action === 'getAll') return json_({ok:true,apiVersion:API_VERSION,data:validate(data)});
      data = changeData(data,action,payload);
      const tables = {
        Transactions:data.transactions.concat(data.deposits.map(r=>({...r,type:'Transfer',category:r.goal_name}))),
        Savings_Goals:data.goals, Savings_Deposits:data.deposits, Budgets:data.budgets,
        Settings:Object.entries(data.settings).map(([key,value])=>({key,value}))
      };
      for (const [name,records] of Object.entries(tables)) {
        const cols = layout[name];
        const cells = list=>list.map(r=>cols.map(c=>r[c]));
        const values = cells(records);
        if (JSON.stringify(values) === JSON.stringify(cells(originalRows[name]))) continue;
        const sheet = book.getSheetByName(name);
        const count = Math.max(values.length,sheet.getLastRow()-1);
        if (!count) continue;
        if (count >= sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(),count+1-sheet.getMaxRows());
        while (values.length < count) values.push(cols.map(()=>''));
        // Format teks mencegah string yang diawali '=' dievaluasi sebagai formula.
        // Jangan menambahkan apostrof ke nilai: setValues dapat menyimpannya sebagai data literal.
        const range = sheet.getRange(2,1,count,cols.length);
        range.setNumberFormat('@');
        range.setValues(values);
      }
      return json_({ok:true,apiVersion:API_VERSION,data});
    });
  } catch(err) { return json_({ok:false,apiVersion:API_VERSION,message:err.message}); }
}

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

