import React, { useState, useEffect, useRef } from "react";
import { initializeApp } from "firebase/app";
import { getFirestore, doc, setDoc, onSnapshot, collection, deleteDoc } from "firebase/firestore";

// --- Your Private Database Keys ---
const firebaseConfig = {
  apiKey: "AIzaSyDpSnmMayz2B01ChzaqX1kCi7R4OtVZxE4",
  authDomain: "bajrang-timber-suppliers.firebaseapp.com",
  projectId: "bajrang-timber-suppliers",
  storageBucket: "bajrang-timber-suppliers.firebasestorage.app",
  messagingSenderId: "783584294850",
  appId: "1:783584294850:web:9b8e65e85dc47eab98885b"
};
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// --- Math & Core Logic ---
function fi2ft(v) {
  const s = String(v || "").trim();
  if (!s) return 0;
  const d = s.indexOf(".");
  if (d < 0) return parseInt(s) || 0;
  return (parseInt(s.slice(0, d)) || 0) + (parseInt(s.slice(d + 1)) || 0) / 12;
}

function fi2in(v) {
  const s = String(v || "").trim();
  if (!s) return 0;
  const d = s.indexOf(".");
  if (d < 0) return (parseInt(s) || 0) * 12;
  return (parseInt(s.slice(0, d)) || 0) * 12 + (parseInt(s.slice(d + 1)) || 0);
}

function fmtRft(ti) {
  const ft = Math.floor(ti / 12);
  const ins = ti % 12;
  return `${ft}.${ins}`;
}

function calcCFT(w, t, fi, p) {
  if (!w || !t || !fi || !p) return 0;
  return (parseFloat(w) * parseFloat(t) * fi2ft(fi) * parseInt(p)) / 144;
}

const f3 = (n) => (+n || 0).toFixed(3);
const fINR = (n) => "₹" + Math.round(+n || 0).toLocaleString("en-IN");
const fDate = (d) => {
  if (!d) return "";
  const [y, m, dd] = d.split("-");
  return `${dd}/${m}/${y}`;
};
const todayStr = () => new Date().toISOString().split("T")[0];
const uid = () => "_" + Math.random().toString(36).slice(2, 8);

const CO = "Bajrang Timber Suppliers";

// --- Helpers ---
const mkCol = (w = "", t = "", p = 1) => ({ id: uid(), w, t, p, ls: [""] });
const colCft = (c) => c.ls.reduce((s, l) => s + (l && l.trim() ? calcCFT(c.w, c.t, l, c.p) : 0), 0);
const colPcs = (c) => c.ls.filter((l) => l && l.trim()).length;
const colRftIn = (c) => c.ls.reduce((s, l) => s + (l && l.trim() ? fi2in(l) : 0), 0);
const teTot = (te) => te.cols.reduce((a, c) => ({ pcs: a.pcs + colPcs(c), cft: a.cft + colCft(c) }), { pcs: 0, cft: 0 });
const invTot = (inv) => (inv?.tes || []).reduce((a, te) => {
  const t = teTot(te);
  return { pcs: a.pcs + t.pcs, cft: a.cft + t.cft };
}, { pcs: 0, cft: 0 });

function findRate(rates, tid, w, t, fi) {
  const ft = fi2ft(fi);
  return rates.find((r) => r.tid === tid && +r.w === +w && +r.t === +t && fi2ft(r.fr) <= ft && fi2ft(r.to) >= ft);
}

function uniqSizes(te) {
  const seen = new Set(), out = [];
  te.cols.forEach((c) => {
    if (c.w && c.t) {
      const k = `${c.w}×${c.t}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ w: c.w, t: c.t });
      }
    }
  });
  return out;
}

function buildGroups(inv) {
  return (inv?.tes || []).map((te) => {
    const kMap = new Map();
    te.cols.forEach((col) => {
      col.ls.forEach((fi) => {
        if (!fi || !fi.trim()) return;
        const r = findRate(inv.rates, te.tid, col.w, col.t, fi);
        const kk = r ? `${r.fr}–${r.to}` : "(no range)";
        const sgK = `${col.w}||${col.t}||${col.p}`;
        if (!kMap.has(kk)) kMap.set(kk, { fr: r?.fr, to: r?.to, kk, sgMap: new Map(), pcs: 0, cf: 0 });
        const kg = kMap.get(kk);
        if (!kg.sgMap.has(sgK)) kg.sgMap.set(sgK, { w: col.w, t: col.t, p: col.p, rate: r?.rate || null, items: [], pcs: 0, rftIn: 0, cf: 0 });
        const sg = kg.sgMap.get(sgK);
        const c = calcCFT(col.w, col.t, fi, col.p);
        sg.items.push({ fi, c });
        sg.pcs++;
        sg.rftIn += fi2in(fi);
        sg.cf += c;
        kg.pcs++;
        kg.cf += c;
      });
    });
    const kandaGroups = [...kMap.values()]
      .sort((a, b) => fi2ft(a.fr || "0") - fi2ft(b.fr || "0"))
      .map((k) => ({ fr: k.fr, to: k.to, kk: k.kk, pcs: k.pcs, cf: k.cf, sizeGroups: [...k.sgMap.values()] }));
    return { tid: te.tid, kandaGroups };
  });
}

function calcInvAmount(inv) {
  let amount = 0;
  const groups = buildGroups(inv);
  groups.forEach((g) => {
    g.kandaGroups.forEach((kg) => {
      kg.sizeGroups.forEach((sg) => {
        if (sg.rate) amount += sg.cf * sg.rate;
      });
    });
  });
  return amount;
}

// --- Icons ---
const IconBox = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>;
const IconUsers = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>;
const IconPlus = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>;

export default function App() {
  const [sc, setSc] = useState("dashboard"); // 'dashboard', 'parties', 'entry', 'rate', 'report'
  const [rTab, setRTab] = useState("ripla");

  // Global State
  const [parties, setParties] = useState([]);
  const [types, setTypes] = useState([]); 
  const [invoices, setInvoices] = useState([]);
  const [nextNo, setNextNo] = useState(1);
  const [logo, setLogo] = useState(null);
  const [isSyncing, setIsSyncing] = useState(true);
  
  // Current Editor State
  const [inv, setInv] = useState(null);
  const [aTid, setATid] = useState(null);
  const [rTid, setRTid] = useState(null);
  const [rSz, setRSz] = useState(null);

  // --- FIREBASE SYNC LOGIC ---
  useEffect(() => {
    const unsubMeta = onSnapshot(doc(db, "settings", "meta"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.logo) setLogo(data.logo);
        if (data.types) setTypes(data.types);
        if (data.nextNo) setNextNo(data.nextNo);
      }
    });

    const unsubParties = onSnapshot(doc(db, "settings", "parties"), (docSnap) => {
      if (docSnap.exists()) setParties(docSnap.data().list || []);
    });

    const unsubInvoices = onSnapshot(collection(db, "invoices"), (snap) => {
      const invList = snap.docs.map(d => d.data());
      setInvoices(invList.sort((a,b) => a.id - b.id));
      setIsSyncing(false);
    });

    return () => { unsubMeta(); unsubParties(); unsubInvoices(); };
  }, []);

  const saveMeta = (updates) => setDoc(doc(db, "settings", "meta"), updates, { merge: true });
  const saveParties = (list) => setDoc(doc(db, "settings", "parties"), { list });
  const saveInv = (i) => setDoc(doc(db, "invoices", i.id.toString()), i);
  const deleteInv = (id) => deleteDoc(doc(db, "invoices", id.toString()));

  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => saveMeta({ logo: reader.result });
      reader.readAsDataURL(file);
    }
  };

  const removeLogo = () => saveMeta({ logo: null });

  const updateInv = (updater) => {
    setInv((prev) => {
      const nextInv = typeof updater === "function" ? updater(prev) : updater;
      saveInv(nextInv); 
      return nextInv;
    });
  };

  const pName = (id) => parties.find((p) => p.id === id)?.name || "—";
  const tName = (id) => types.find((t) => t.id === id)?.name || String(id);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
        if (!['F2', 'F4', 'F5', 'F6', 'Escape'].includes(e.key)) return;
      }
      
      if (sc === "entry") {
        if (e.key === "F2") { e.preventDefault(); setRTab("ripla"); setSc("report"); }
        if (e.key === "F4") { e.preventDefault(); openRate(); }
        if (e.key === "F5") { e.preventDefault(); setRTab("summary"); setSc("report"); }
        if (e.key === "F6") { e.preventDefault(); setRTab("bill"); setSc("report"); }
        if (e.key === "Escape") { e.preventDefault(); setSc("dashboard"); }
      }
      if ((sc === "rate" || sc === "report") && e.key === "Escape") {
        e.preventDefault();
        setSc("entry");
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [sc, inv, aTid]);

  function doNew() {
    const n = {
      id: Date.now(),
      no: nextNo,
      date: todayStr(),
      pid: parties[0]?.id || null,
      truck: "",
      cst: "",
      tes: [], 
      rates: [],
    };
    saveMeta({ nextNo: nextNo + 1 });
    saveInv(n);
    setInv(n);
    setATid(null);
    setSc("entry");
  }

  function doOpen(invoice) {
    setInv(JSON.parse(JSON.stringify(invoice)));
    setATid(invoice.tes[0]?.tid || null);
    setSc("entry");
  }

  function openRate() {
    if (!inv?.tes?.length) return;
    const te = inv.tes.find((t) => t.tid === aTid) || inv.tes[0];
    setRTid(te.tid);
    const sz = uniqSizes(te)[0];
    setRSz(sz ? `${sz.w}×${sz.t}` : null);
    setSc("rate");
  }

  const setF = (f, v) => updateInv((p) => ({ ...p, [f]: v }));
  
  const handleSelectType = (tid) => {
    updateInv((prev) => {
      let newTes = [...prev.tes];
      if (!newTes.find((t) => t.tid === tid)) {
        newTes.push({ tid, cols: [mkCol()] });
      }
      return { ...prev, tes: newTes };
    });
    setATid(tid);
  };

  const updTE = (tid, fn) => updateInv((p) => ({ ...p, tes: p.tes.map((te) => (te.tid === tid ? fn(te) : te)) }));
  const setCol = (tid, cid, f, v) => updTE(tid, (te) => ({ ...te, cols: te.cols.map((c) => (c.id === cid ? { ...c, [f]: v } : c)) }));
  const setLen = (tid, cid, ri, val) =>
    updTE(tid, (te) => ({
      ...te,
      cols: te.cols.map((c) => {
        if (c.id !== cid) return c;
        const ls = [...c.ls];
        ls[ri] = val;
        if (val && ri === ls.length - 1) ls.push("");
        return { ...c, ls };
      }),
    }));
  const addCol = (tid) => updTE(tid, (te) => ({ ...te, cols: [...te.cols, mkCol()] }));
  const rmCol = (tid, cid) => updTE(tid, (te) => ({ ...te, cols: te.cols.filter((c) => c.id !== cid) }));
  
  const setRate = (i, f, v) => updateInv((p) => ({ ...p, rates: p.rates.map((r, ri) => (ri === i ? { ...r, [f]: v } : r)) }));
  const addRate = (tid, w, t) => updateInv((p) => ({ ...p, rates: [...p.rates, { tid, w, t, fr: "", to: "", rate: "" }] }));
  const rmRate = (i) => updateInv((p) => ({ ...p, rates: p.rates.filter((_, ri) => ri !== i) }));

  const totals = inv ? invTot(inv) : { pcs: 0, cft: 0 };
  const aTe = inv?.tes?.find((te) => te.tid === aTid);

  if (isSyncing) return <div className="h-screen flex items-center justify-center bg-slate-900 text-white font-mono">Syncing Cloud Data...</div>;

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-800 font-sans overflow-hidden">
      <div className="bg-slate-900 text-white px-5 h-16 flex items-center shrink-0 shadow-sm border-b border-slate-800">
        
        <div className="relative group mr-4 flex items-center">
           {logo ? (
             <img src={logo} alt="Logo" className="h-10 w-auto rounded object-contain bg-white p-1" onDoubleClick={removeLogo} title="Double-click to remove" />
           ) : (
             <label className="cursor-pointer bg-white/10 hover:bg-white/20 border border-white/20 border-dashed rounded px-3 py-1.5 flex items-center gap-2 transition-colors">
               <span className="text-xl leading-none">+</span>
               <span className="text-xs font-bold uppercase tracking-wider">Add Logo</span>
               <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
             </label>
           )}
        </div>

        <span className="font-bold text-lg tracking-tight hidden sm:block">{CO}</span>
        
        {sc === 'dashboard' || sc === 'parties' ? (
          <div className="ml-8 flex gap-2">
            <button onClick={() => setSc("dashboard")} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${sc === 'dashboard' ? 'bg-amber-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}>Dashboard</button>
            <button onClick={() => setSc("parties")} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${sc === 'parties' ? 'bg-amber-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}>Parties</button>
          </div>
        ) : (
          <>
            <span className="text-slate-600 mx-2">›</span>
            <span className="text-slate-300 text-sm font-medium">Invoice #{inv?.no}</span>
            <div className="ml-auto flex items-center gap-4">
              <span className="text-xs font-semibold text-emerald-400 bg-emerald-400/10 px-2 py-1 rounded-md flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span> Cloud Synced</span>
              <button
                onClick={() => (sc === "rate" || sc === "report" ? setSc("entry") : setSc("dashboard"))}
                className="bg-white/10 hover:bg-white/20 border border-white/10 text-white rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              >
                ← {sc === "rate" || sc === "report" ? "Back to entry" : "Back to Dashboard"}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="flex-1 flex flex-col overflow-hidden">
        {sc === "dashboard" && <DashboardScreen invoices={invoices} pName={pName} onNew={doNew} onOpen={doOpen} onDel={deleteInv} setSc={setSc} />}
        {sc === "parties" && <PartiesScreen parties={parties} saveParties={saveParties} />}
        {sc === "entry" && inv && (
          <EntryScreen
            inv={inv} aTid={aTid} setATid={handleSelectType} aTe={aTe} totals={totals} setF={setF} setCol={setCol} setLen={setLen} addCol={addCol} rmCol={rmCol}
            onRate={openRate} pName={pName} tName={tName} setRTab={setRTab} setSc={setSc}
            types={types} saveMeta={saveMeta}
            parties={parties} logo={logo}
          />
        )}
        {sc === "rate" && inv && (
          <RateScreen inv={inv} rTid={rTid} setRTid={setRTid} rSz={rSz} setRSz={setRSz} setRate={setRate} addRate={addRate} rmRate={rmRate} tName={tName} />
        )}
        {sc === "report" && inv && (
          <ReportScreen inv={inv} rTab={rTab} setRTab={setRTab} pName={pName} tName={tName} logo={logo} />
        )}
      </div>
    </div>
  );
}

// --- Screens ---

function DashboardScreen({ invoices, pName, onNew, onOpen, onDel }) {
  const stats = invoices.reduce(
    (acc, inv) => {
      const tot = invTot(inv);
      const amt = calcInvAmount(inv);
      return { pcs: acc.pcs + tot.pcs, cft: acc.cft + tot.cft, amt: acc.amt + amt };
    },
    { pcs: 0, cft: 0, amt: 0 }
  );

  return (
    <div className="p-6 md:p-10 max-w-6xl mx-auto w-full overflow-y-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight mb-1">Overview</h1>
          <p className="text-sm text-slate-500">Your sales performance and recent invoices.</p>
        </div>
        <button onClick={onNew} className="bg-amber-600 hover:bg-amber-700 text-white border-none rounded-lg px-5 py-2.5 text-sm font-bold shadow-lg shadow-amber-600/30 transition-transform active:scale-95 flex items-center gap-2">
          <IconPlus /> New Invoice
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-center">
          <div className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-1">Total CFT Sold</div>
          <div className="text-4xl font-black text-slate-800 font-mono">{f3(stats.cft)}</div>
          <div className="text-sm text-slate-400 mt-2">{stats.pcs} bundles processed</div>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-center">
          <div className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-1">Total Sale Amount</div>
          <div className="text-4xl font-black text-emerald-600 font-mono">{fINR(stats.amt)}</div>
          <div className="text-sm text-emerald-600/70 mt-2 font-medium">Estimated across all invoices</div>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-center">
          <div className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-1">Invoices</div>
          <div className="text-4xl font-black text-blue-600 font-mono">{invoices.length}</div>
          <div className="text-sm text-blue-600/70 mt-2 font-medium">Generated to date</div>
        </div>
      </div>

      <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2"><IconBox /> Recent Invoices</h2>
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              {["Invoice #", "Date", "Party", "Pcs", "CFT", "Amount", ""].map((h) => (
                <th key={h} className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invoices.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center text-slate-400 italic">No invoices yet. Click 'New Invoice' to get started.</td>
              </tr>
            ) : null}
            {[...invoices].reverse().map((i) => {
              const tot = invTot(i);
              const amt = calcInvAmount(i);
              return (
                <tr key={i.id} onClick={() => onOpen(i)} className="hover:bg-slate-50 cursor-pointer group transition-colors">
                  <td className="px-4 py-3 font-bold text-blue-600 font-mono text-sm">#{i.no}</td>
                  <td className="px-4 py-3 text-sm text-slate-500">{fDate(i.date)}</td>
                  <td className="px-4 py-3 text-sm font-medium text-slate-800 max-w-[200px] truncate">{pName(i.pid)}</td>
                  <td className="px-4 py-3 text-sm font-mono text-slate-600 font-medium">{tot.pcs}</td>
                  <td className="px-4 py-3 text-sm font-mono text-amber-600 font-bold">{f3(tot.cft)}</td>
                  <td className="px-4 py-3 text-sm font-mono text-emerald-600 font-bold">{amt ? fINR(amt) : "—"}</td>
                  <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => { if(window.confirm('Delete invoice?')) onDel(i.id); }} className="text-red-500 text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity hover:underline">Delete</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PartiesScreen({ parties, saveParties }) {
  const [isAdding, setIsAdding] = useState(false);
  const [form, setForm] = useState({ name: "", gst: "", phone: "" });

  const handleSave = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    saveParties([...parties, { id: Date.now(), ...form }]);
    setForm({ name: "", gst: "", phone: "" });
    setIsAdding(false);
  };

  return (
    <div className="p-6 md:p-10 max-w-4xl mx-auto w-full overflow-y-auto">
      <div className="flex justify-between items-end mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight mb-1">Parties & Ledgers</h1>
          <p className="text-sm text-slate-500">Manage your customers and ledger accounts.</p>
        </div>
        {!isAdding && (
          <button onClick={() => setIsAdding(true)} className="bg-slate-900 hover:bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-bold flex items-center gap-2">
            <IconUsers /> Add Party
          </button>
        )}
      </div>

      {isAdding && (
        <form onSubmit={handleSave} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm mb-6 flex flex-col md:flex-row gap-4 items-start md:items-end">
          <div className="flex-1 w-full">
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Party Name</label>
            <input autoFocus value={form.name} onChange={e => setForm({...form, name: e.target.value})} className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500" placeholder="e.g. SHREE TIMBER" />
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">GST No.</label>
            <input value={form.gst} onChange={e => setForm({...form, gst: e.target.value})} className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500" placeholder="Optional" />
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Phone</label>
            <input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500" placeholder="Optional" />
          </div>
          <div className="flex gap-2 w-full md:w-auto">
             <button type="submit" className="flex-1 bg-amber-600 text-white px-4 py-2 rounded-md text-sm font-bold hover:bg-amber-700">Save</button>
             <button type="button" onClick={() => setIsAdding(false)} className="flex-1 bg-slate-100 text-slate-600 px-4 py-2 rounded-md text-sm font-bold hover:bg-slate-200">Cancel</button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Party Name</th>
              <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">GST Number</th>
              <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Contact</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {parties.map(p => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 text-sm font-bold text-slate-800">{p.name}</td>
                <td className="px-4 py-3 text-sm font-mono text-slate-500">{p.gst || "—"}</td>
                <td className="px-4 py-3 text-sm font-mono text-slate-500">{p.phone || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EntryScreen({ inv, aTid, setATid, aTe, totals, setF, setCol, setLen, addCol, rmCol, onRate, pName, tName, setRTab, setSc, types, saveMeta, parties, logo }) {
  const [newTypeName, setNewTypeName] = useState("");

  const handleAddType = (e) => {
    e.preventDefault();
    if (!newTypeName.trim()) return;
    const newId = Date.now();
    const newTypes = [...types, { id: newId, name: newTypeName }];
    saveMeta({ types: newTypes }); 
    setNewTypeName("");
    
    setATid(newId);
    setF("tes", [...(inv.tes || []), { tid: newId, cols: [mkCol()] }]);
  };

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap gap-4 items-center shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Inv #</span>
          <span className="font-mono font-black text-lg text-slate-900">{inv.no}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Date</span>
          <input type="date" value={inv.date} onChange={(e) => setF("date", e.target.value)} className="border border-slate-200 rounded p-1 text-sm outline-none focus:border-amber-500 text-slate-700" />
        </div>
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Party</span>
          <select value={inv.pid || ""} onChange={(e) => setF("pid", +e.target.value)} className="flex-1 border border-slate-200 rounded p-1.5 text-sm outline-none focus:border-amber-500 text-slate-700 font-medium bg-white">
            <option value="">— select party —</option>
            {parties?.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Truck</span>
          <input value={inv.truck || ""} onChange={(e) => setF("truck", e.target.value)} placeholder="—" className="border border-slate-200 rounded p-1 text-sm outline-none w-20 text-slate-700" />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">CST</span>
          <input value={inv.cst || ""} onChange={(e) => setF("cst", e.target.value)} placeholder="—" className="border border-slate-200 rounded p-1 text-sm outline-none w-20 text-slate-700" />
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className="w-48 shrink-0 border-r border-slate-200 bg-slate-50 flex flex-col">
          <div className="px-3 py-3 text-xs font-black text-slate-400 uppercase tracking-wider border-b border-slate-200 flex justify-between items-center">
            Types
          </div>
          <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
            {types.length === 0 && (
               <div className="text-xs text-slate-400 p-2 italic text-center">No types added. Add one below to start.</div>
            )}
            {types.map((type) => {
              const active = type.id === aTid;
              const te = (inv.tes || []).find(t => t.tid === type.id);
              const tot = te ? teTot(te) : { pcs: 0, cft: 0 };
              
              return (
                <button
                  key={type.id}
                  onClick={() => setATid(type.id)}
                  className={`w-full text-left p-2.5 rounded-lg border-l-4 transition-colors ${
                    active ? "bg-amber-100 border-amber-500" : "bg-transparent border-transparent hover:bg-slate-200"
                  }`}
                >
                  <div className={`font-bold text-sm ${active ? "text-amber-700" : "text-slate-700"}`}>{type.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                    {tot.pcs} bndl · {f3(tot.cft)} cft
                  </div>
                </button>
              );
            })}
          </div>
          <form onSubmit={handleAddType} className="p-3 bg-slate-100 border-t border-slate-200 shrink-0">
             <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Add Custom Type</div>
             <input value={newTypeName} onChange={e => setNewTypeName(e.target.value)} placeholder="Type name & press Enter" className="w-full text-xs font-medium border border-slate-300 rounded px-2 py-1.5 outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 mb-2" />
             <button type="submit" className="w-full bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded py-1.5 transition-colors">+ Add Type</button>
          </form>
        </div>

        <div className="flex-1 overflow-x-auto overflow-y-auto p-4 bg-slate-100">
          {aTe ? (
            <div className="flex gap-3 items-start">
              {aTe.cols.map((col, ci) => (
                <ColCard key={col.id} col={col} ci={ci}
                  onW={(v) => setCol(aTe.tid, col.id, "w", v)}
                  onT={(v) => setCol(aTe.tid, col.id, "t", v)}
                  onP={(v) => setCol(aTe.tid, col.id, "p", v)}
                  onLen={(ri, v) => setLen(aTe.tid, col.id, ri, v)}
                  onDel={() => rmCol(aTe.tid, col.id)}
                />
              ))}
              <button
                onClick={() => addCol(aTe.tid)}
                className="shrink-0 w-20 self-stretch min-h-[150px] border-2 border-dashed border-slate-300 rounded-xl text-slate-500 font-bold text-xs hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50 transition-all flex items-center justify-center"
              >
                + COL
              </button>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 opacity-60">
              {logo ? <img src={logo} className="w-32 opacity-20 mb-4 grayscale" alt=""/> : <span className="text-4xl mb-3">🪵</span>}
              <p className="font-medium text-slate-500">Select a timber type from the left panel to start logging measurements.</p>
              <p className="text-sm mt-1 text-slate-400">Use the input box at the bottom left to create a new type.</p>
            </div>
          )}
        </div>
      </div>

      <div className="bg-slate-900 px-5 py-2.5 flex items-center shrink-0">
        <div className="flex gap-6">
          <div className="flex items-baseline gap-1.5"><span className="text-xs text-slate-400 font-bold uppercase tracking-wider">Pcs</span><span className="text-lg font-black text-amber-400 font-mono">{totals.pcs}</span></div>
          <div className="flex items-baseline gap-1.5"><span className="text-xs text-slate-400 font-bold uppercase tracking-wider">CFT</span><span className="text-lg font-black text-emerald-400 font-mono">{f3(totals.cft)}</span></div>
        </div>
        
        <div className="ml-auto flex gap-2">
           <button onClick={() => { setRTab('ripla'); setSc('report'); }} className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded border border-slate-700 transition-colors">
              <kbd className="bg-slate-900 border border-slate-700 rounded px-1.5 text-[10px] font-mono">F2</kbd> <span className="text-xs font-bold">Ripla</span>
           </button>
           <button onClick={onRate} className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded border border-slate-700 transition-colors">
              <kbd className="bg-slate-900 border border-slate-700 rounded px-1.5 text-[10px] font-mono">F4</kbd> <span className="text-xs font-bold">Rate</span>
           </button>
           <button onClick={() => { setRTab('summary'); setSc('report'); }} className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded border border-slate-700 transition-colors">
              <kbd className="bg-slate-900 border border-slate-700 rounded px-1.5 text-[10px] font-mono">F5</kbd> <span className="text-xs font-bold">Summary</span>
           </button>
           <button onClick={() => { setRTab('bill'); setSc('report'); }} className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded border border-slate-700 transition-colors">
              <kbd className="bg-slate-900 border border-slate-700 rounded px-1.5 text-[10px] font-mono">F6</kbd> <span className="text-xs font-bold">Bill</span>
           </button>
           <button onClick={() => setSc('dashboard')} className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded border border-slate-700 transition-colors">
              <kbd className="bg-slate-900 border border-slate-700 rounded px-1.5 text-[10px] font-mono">Esc</kbd> <span className="text-xs font-bold">Dash</span>
           </button>
        </div>
      </div>
    </div>
  );
}

function ColCard({ col, ci, onW, onT, onP, onLen, onDel }) {
  const [hover, setHover] = useState(false);
  const inputsRef = useRef([]);

  const handleKeyDown = (e, index) => {
    if (e.key === "Enter" && index < col.ls.length - 1) {
      e.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  };

  return (
    <div
      className="shrink-0 w-28 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm flex flex-col"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div className="bg-slate-50 p-2 border-b border-slate-200">
        <div className="flex justify-between items-center mb-1.5 h-4">
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Col {ci + 1}</span>
          {hover && (
            <button onClick={onDel} className="text-red-500 hover:bg-red-50 rounded px-1 text-xs font-bold leading-none">
              ×
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Object.entries({ W: col.w, T: col.t, P: col.p }).map(([lbl, val], idx) => (
            <div key={lbl}>
              <div className="text-[9px] text-slate-400 font-bold text-center mb-0.5">{lbl}</div>
              <input
                value={val}
                onChange={(e) => {
                  if (lbl === "W") onW(e.target.value);
                  if (lbl === "T") onT(e.target.value);
                  if (lbl === "P") onP(e.target.value);
                }}
                className="w-full border border-slate-300 rounded px-0.5 py-0.5 text-[11px] text-center font-mono outline-none focus:border-amber-500 focus:bg-amber-50"
              />
            </div>
          ))}
        </div>
      </div>
      <div className="p-1.5 flex-1 overflow-y-auto max-h-[40vh] min-h-[100px]">
        {col.ls.map((l, ri) => (
          <div key={ri} className="flex items-center gap-1 mb-0.5">
            <span className="text-[9px] text-slate-300 w-3 text-right shrink-0 font-mono">{ri + 1}</span>
            <input
              ref={el => inputsRef.current[ri] = el}
              value={l}
              onChange={(e) => onLen(ri, e.target.value)}
              onKeyDown={(e) => handleKeyDown(e, ri)}
              placeholder="0.0"
              className={`flex-1 border rounded px-1 py-0.5 text-xs text-center font-mono outline-none focus:border-amber-500 ${
                l && l.trim() ? "border-blue-200 bg-blue-50 text-blue-900" : "border-slate-100 text-slate-700"
              }`}
            />
          </div>
        ))}
      </div>
      <div className="bg-slate-50 border-t border-slate-200 px-2 py-1.5 text-center flex flex-col gap-0.5">
        <div className="flex justify-between items-center">
          <span className="text-[9px] text-slate-500 font-medium">{colPcs(col)} bndl</span>
          <span className="text-[10px] text-blue-600 font-bold font-mono" title="Total Running Feet">{fmtRft(colRftIn(col))} rft</span>
        </div>
        <div className="text-xs text-amber-600 font-black font-mono leading-tight bg-amber-100/50 rounded py-0.5 mt-0.5">
          {f3(colCft(col))} <span className="text-[8px] font-sans font-bold text-amber-600/70 uppercase">CFT</span>
        </div>
      </div>
    </div>
  );
}

function RateScreen({ inv, rTid, setRTid, rSz, setRSz, setRate, addRate, rmRate, tName }) {
  const rTe = (inv?.tes || []).find((te) => te.tid === rTid);
  const sizes = rTe ? uniqSizes(rTe) : [];
  const szW = rSz ? +rSz.split("×")[0] : null;
  const szT = rSz ? +rSz.split("×")[1] : null;
  const rateRows = (inv?.rates || []).map((r, i) => ({ r, i })).filter(({ r }) => r.tid === rTid && szW !== null && +r.w === szW && +r.t === szT);

  return (
    <div className="flex flex-1 overflow-hidden bg-white">
      <div className="w-48 shrink-0 border-r border-slate-200 bg-slate-50 overflow-y-auto">
        <div className="px-3 py-3 text-[10px] font-black text-slate-400 uppercase tracking-wider">Type</div>
        {(inv?.tes || []).map((te) => (
          <button
            key={te.tid}
            onClick={() => {
              setRTid(te.tid);
              const s = uniqSizes(te)[0];
              setRSz(s ? `${s.w}×${s.t}` : null);
            }}
            className={`w-full text-left px-4 py-2.5 text-sm transition-colors border-l-4 ${
              te.tid === rTid ? "bg-amber-100 border-amber-500 text-amber-700 font-bold" : "bg-transparent border-transparent text-slate-600 hover:bg-slate-200"
            }`}
          >
            {tName(te.tid)}
          </button>
        ))}
        {sizes.length > 0 && (
          <>
            <div className="px-3 py-3 mt-4 text-[10px] font-black text-slate-400 uppercase tracking-wider border-t border-slate-200">Size</div>
            {sizes.map((sz) => {
              const k = `${sz.w}×${sz.t}`;
              return (
                <button
                  key={k}
                  onClick={() => setRSz(k)}
                  className={`w-full text-left px-4 py-2 font-mono text-sm transition-colors border-l-4 ${
                    k === rSz ? "bg-blue-100 border-blue-500 text-blue-700 font-bold" : "bg-transparent border-transparent text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {k}
                </button>
              );
            })}
          </>
        )}
      </div>
      <div className="flex-1 p-6 md:p-10 overflow-y-auto">
        <div className="max-w-2xl">
          <div className="text-2xl font-bold text-slate-900 mb-1 flex items-center gap-2">
            {tName(rTid)} <span className="text-slate-300">/</span> <span className="font-mono text-blue-600">{rSz || "No Size Selected"}</span>
          </div>
          <div className="text-sm text-slate-500 mb-6 flex items-center gap-2">
            Set Kanda ranges & rate per CFT. 
            <code className="bg-slate-100 px-2 py-0.5 rounded text-xs font-mono text-slate-600">CFT = (W × T × ft × P) ÷ 144</code>
          </div>

          {sizes.length === 0 ? (
             <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center shadow-sm mb-6">
                <span className="text-4xl mb-3 block">📏</span>
                <h3 className="font-bold text-amber-900 text-xl mb-1">Define Sizes First</h3>
                <p className="text-amber-800/80 text-sm max-w-md mx-auto">Please go back to the <strong>Entry screen</strong> and specify at least one Width (W) and Thickness (T) for this timber type. Rates are grouped by size.</p>
             </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mb-6">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Kanda From</th>
                    <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Kanda To</th>
                    <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Rate per CFT (₹)</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rateRows.length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400 italic">No rate ranges added for this size.</td></tr>
                  ) : null}
                  {rateRows.map(({ r, i }) => (
                    <tr key={i}>
                      <td className="px-4 py-2"><input value={r.fr} onChange={(e) => setRate(i, "fr", e.target.value)} className="w-20 border border-slate-300 rounded px-2 py-1 font-mono text-sm outline-none focus:border-amber-500" placeholder="2.0" /></td>
                      <td className="px-4 py-2"><input value={r.to} onChange={(e) => setRate(i, "to", e.target.value)} className="w-20 border border-slate-300 rounded px-2 py-1 font-mono text-sm outline-none focus:border-amber-500" placeholder="2.3" /></td>
                      <td className="px-4 py-2"><input value={r.rate} onChange={(e) => setRate(i, "rate", e.target.value)} className="w-24 border border-slate-300 rounded px-2 py-1 font-mono text-sm font-bold text-emerald-600 outline-none focus:border-amber-500" placeholder="0" /></td>
                      <td className="px-4 py-2 text-right"><button onClick={() => rmRate(i)} className="text-red-500 text-xs font-bold hover:underline">Remove</button></td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50">
                    <td colSpan={4} className="px-4 py-3">
                      <button onClick={() => szW && addRate(rTid, szW, szT)} className="text-blue-600 text-sm font-bold flex items-center gap-1 hover:underline">
                        <IconPlus /> Add Range
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex gap-3">
             <div className="text-emerald-500 mt-0.5"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg></div>
             <div>
                <div className="font-bold text-emerald-800 text-sm mb-1">Rates auto-save on change</div>
                <div className="text-emerald-700/80 text-xs leading-relaxed">You don't need to press a save button. Any changes to rates instantly reflect in the report and bill screens.</div>
             </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ReportScreen({ inv, rTab, setRTab, pName, tName, logo }) {
  const groups = buildGroups(inv);
  const tot = invTot(inv);

  return (
    <div className="flex flex-col flex-1 overflow-hidden bg-slate-50">
      <div className="bg-white border-b border-slate-200 px-4 py-2 flex gap-2 items-center shrink-0">
        {[
          ["ripla", "📋 Cut List (Ripla)"],
          ["summary", "📊 Summary"],
          ["bill", "🧾 Bill"],
        ].map(([k, l]) => (
          <button
            key={k}
            onClick={() => setRTab(k)}
            className={`px-4 py-2 rounded-lg text-sm font-bold transition-colors ${
              rTab === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {l}
          </button>
        ))}
        <button onClick={() => window.print()} className="ml-auto bg-blue-50 text-blue-600 border border-blue-100 hover:bg-blue-100 px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg> Print / PDF
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-8 flex justify-center print:p-0 print:bg-white print:block">
        <div className="bg-white p-10 rounded-xl shadow-sm border border-slate-200 w-full max-w-4xl self-start print:shadow-none print:border-none print:p-4">
          <div className="text-center mb-8 border-b-2 border-slate-900 pb-6">
            {logo && <img src={logo} alt="Logo" className="h-16 mx-auto mb-3 object-contain print:h-20" />}
            <div className="text-3xl font-black text-slate-900 tracking-tight uppercase">{CO}</div>
            <div className="text-sm text-slate-500 mt-2 flex justify-center gap-4">
              <span>Invoice: <strong className="text-slate-800">#{inv.no}</strong></span>
              <span>Date: <strong className="text-slate-800">{fDate(inv.date)}</strong></span>
              <span>Party: <strong className="text-slate-800">{pName(inv.pid)}</strong></span>
            </div>
          </div>
          {rTab === "ripla" && <RiplaRpt groups={groups} tName={tName} tot={tot} />}
          {rTab === "summary" && <SummaryRpt groups={groups} tName={tName} tot={tot} />}
          {rTab === "bill" && <BillRpt groups={groups} tName={tName} tot={tot} />}
        </div>
      </div>
    </div>
  );
}

function RiplaRpt({ groups, tName, tot }) {
  return (
    <div>
      {groups.map(({ tid, kandaGroups }) => (
        <div key={tid} className="mb-8">
          <div className="text-lg font-black text-slate-900 border-b-2 border-slate-200 pb-1 mb-4">{tName(tid)}</div>
          {kandaGroups.map((kg) => (
            <div key={kg.kk} className="mb-6">
              <div className="text-sm text-slate-500 font-bold mb-3 uppercase tracking-wider">Kanda {kg.kk}</div>
              <div className="flex gap-8 flex-wrap">
                {kg.sizeGroups.map((sg, si) => (
                  <div key={si} className="min-w-[70px] text-center flex flex-col">
                    <div className="text-sm font-bold text-slate-800 mb-1 tracking-tight">({sg.p}) {sg.w}×{sg.t}</div>
                    <div className="border-t-2 border-slate-400 mb-2"></div>
                    <div className="flex-1">
                      {sg.items.map((item, ii) => (
                        <div key={ii} className="text-sm font-mono text-slate-700 leading-relaxed">{item.fi}</div>
                      ))}
                    </div>
                    <div className="border-t border-slate-300 mt-2 pt-1">
                      <div className="text-sm font-black font-mono">{fmtRft(sg.rftIn)}</div>
                      <div className="text-[11px] text-slate-500 font-bold">({sg.pcs})</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
      <div className="border-t-2 border-slate-900 pt-3 text-base font-black font-mono text-slate-900 flex justify-between bg-slate-50 p-3 rounded-lg print:bg-transparent">
        <span>Total Pcs: {tot.pcs}</span>
        <span>Total CuFeet: <span className="text-amber-600">{f3(tot.cft)}</span></span>
      </div>
    </div>
  );
}

function SummaryRpt({ groups, tName, tot }) {
  const rows = [];
  groups.forEach(({ tid, kandaGroups }) => {
    kandaGroups.forEach((kg) => {
      rows.push(
        <tr key={`${tid}-${kg.kk}-h`} className="bg-slate-100 print:bg-gray-100">
          <td colSpan={4} className="px-4 py-2 font-bold text-slate-700">{tName(tid)} · {kg.fr} to {kg.to}</td>
        </tr>
      );
      kg.sizeGroups.forEach((sg, si) =>
        rows.push(
          <tr key={`${tid}-${kg.kk}-${si}`} className="border-b border-slate-100">
            <td className="px-4 py-2 text-sm text-slate-700">{sg.pcs}</td>
            <td className="px-4 py-2 text-sm font-mono text-slate-600">{fmtRft(sg.rftIn)}</td>
            <td className="px-4 py-2 text-sm font-medium text-slate-800">{sg.w} × {sg.t} <span className="text-slate-400">(P:{sg.p})</span></td>
            <td className="px-4 py-2 text-sm font-mono text-amber-600 font-bold">{f3(sg.cf)}</td>
          </tr>
        )
      );
      rows.push(
        <tr key={`${tid}-${kg.kk}-t`} className="bg-slate-50 print:bg-gray-50">
          <td className="px-4 py-2 font-bold text-slate-800 text-sm">{kg.pcs}</td>
          <td colSpan={2} className="px-4 py-2 text-right text-xs font-bold text-slate-400 uppercase tracking-widest">Subtotal</td>
          <td className="px-4 py-2 font-mono font-bold text-slate-800 text-sm">{f3(kg.cf)}</td>
        </tr>
      );
    });
  });

  return (
    <table className="w-full border-collapse border border-slate-200 rounded-lg overflow-hidden">
      <thead>
        <tr className="bg-slate-50 border-b border-slate-200 print:bg-gray-100">
          {["Bndl/Pcs", "Rft", "Size (P)", "Cufeet"].map((h) => (
            <th key={h} className="px-4 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows}
        <tr className="bg-slate-900 text-white print:bg-gray-800 print:text-black">
          <td colSpan={3} className="px-4 py-3 font-black text-base uppercase tracking-wider print:text-black">Grand Total</td>
          <td className="px-4 py-3 font-mono font-black text-emerald-400 text-lg print:text-black">{f3(tot.cft)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function BillRpt({ groups, tName, tot }) {
  let grand = 0;
  const rows = [];
  groups.forEach(({ tid, kandaGroups }) => {
    rows.push(
      <tr key={`${tid}-h`} className="bg-slate-100 print:bg-gray-100">
        <td colSpan={7} className="px-4 py-2 font-black text-slate-800">{tName(tid)}</td>
      </tr>
    );
    let tPcs = 0, tCf = 0, tAmt = 0;
    kandaGroups.forEach((kg) => {
      const srMap = new Map();
      kg.sizeGroups.forEach((sg) => {
        const k = sg.rate || "none";
        if (!srMap.has(k)) srMap.set(k, { rate: sg.rate, pcs: 0, cf: 0, sizes: [] });
        const g = srMap.get(k);
        g.pcs += sg.pcs;
        g.cf += sg.cf;
        g.sizes.push(`${sg.w}×${sg.t}`);
      });
      srMap.forEach((g, rk) => {
        const amt = g.rate ? g.cf * g.rate : null;
        if (amt) { grand += amt; tAmt += amt; }
        tPcs += g.pcs;
        tCf += g.cf;
        rows.push(
          <tr key={`${tid}-${kg.kk}-${rk}`} className="border-b border-slate-100">
            <td className="px-4 py-2"></td>
            <td className="px-4 py-2 text-sm text-slate-600">{kg.fr}–{kg.to}</td>
            <td className="px-4 py-2 text-xs font-mono text-slate-500">{[...new Set(g.sizes)].join(", ")}</td>
            <td className="px-4 py-2 text-sm text-right font-medium">{g.pcs}</td>
            <td className="px-4 py-2 text-sm text-right font-mono text-amber-600 font-bold">{f3(g.cf)}</td>
            <td className="px-4 py-2 text-sm text-right text-slate-400 font-mono">{g.rate ? `@ ₹${Number(g.rate).toLocaleString("en-IN")}` : "—"}</td>
            <td className="px-4 py-2 text-sm text-right font-mono font-bold text-slate-800">{amt ? fINR(amt) : "—"}</td>
          </tr>
        );
      });
    });
    rows.push(
      <tr key={`${tid}-t`} className="bg-slate-50 border-t border-slate-200 print:bg-gray-50">
        <td colSpan={3}></td>
        <td className="px-4 py-2 text-right font-bold text-slate-800 text-sm">{tPcs}</td>
        <td className="px-4 py-2 text-right font-mono font-bold text-amber-600 text-sm">{f3(tCf)}</td>
        <td></td>
        <td className="px-4 py-2 text-right font-mono font-black text-emerald-600 text-sm">{tAmt ? fINR(tAmt) : "—"}</td>
      </tr>
    );
  });

  rows.push(
    <tr key="grand" className="bg-slate-900 text-white print:bg-gray-800">
      <td colSpan={3} className="px-4 py-4 font-black uppercase tracking-wider text-base print:text-black">Total</td>
      <td className="px-4 py-4 text-right font-bold print:text-black">{tot.pcs}</td>
      <td className="px-4 py-4 text-right font-mono font-black text-amber-400 text-lg print:text-black">{f3(tot.cft)}</td>
      <td></td>
      <td className="px-4 py-4 text-right font-mono font-black text-emerald-400 text-xl print:text-black">{grand ? fINR(grand) : "—"}</td>
    </tr>
  );

  return (
    <table className="w-full border-collapse border border-slate-200 rounded-lg overflow-hidden">
      <thead>
        <tr className="bg-slate-50 border-b border-slate-200 print:bg-gray-100">
          {["Type", "Kanda", "Size", "Pcs", "CFT", "Rate", "Amount"].map((h, i) => (
            <th key={h} className={`px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider ${i >= 3 ? "text-right" : "text-left"}`}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>{rows}</tbody>
    </table>
  );
}