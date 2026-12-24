const STORAGE_KEY = "kopkit_json_db_v2";
const CHANNEL = new BroadcastChannel("kopkit_json_sync_v2");

const FALLBACK_DB = {
  brand: "KOPKIT",
  subtitle: "Toko Kopi Kita - 5 Cabang Padang",
  branches: [
    "Ulak Karang (Jl. Jhoni Anwar)",
    "Veteran (Jl. Veteran)",
    "Jati Baru (Jl. Abdul Muis)",
    "Fabriek (Jl. Parupuk Tabing)",
    "Sutomo (Jl. Dr. Sutomo)"
  ],
  quickMenus: [
    { name: "Kopi Susu Kita", price: 20000 },
    { name: "Kopita Botolan 1L", price: 65000 },
    { name: "Paket Nasi Kopkit", price: 28000 }
  ],
  accounts: [
    { id: "USR-MEM-01", role: "member", name: "Rina - UNP", pin: "1111", memberCode: "KPK-0842" },
    { id: "USR-MEM-02", role: "member", name: "Bima - Padang", pin: "1111", memberCode: "KPK-0843" },
    { id: "USR-KSR-01", role: "kasir", name: "Kasir Ulak Karang", pin: "2222", branch: "Ulak Karang (Jl. Jhoni Anwar)" },
    { id: "USR-OWN-01", role: "owner", name: "Owner Kopkit Padang", pin: "9999", branch: "ALL" }
  ],
  members: [
    {
      code: "KPK-0842",
      name: "Rina - UNP",
      points: 185,
      stamps: 7,
      lastBranch: "Ulak Karang (Jl. Jhoni Anwar)",
      vouchers: [{ id: "UP-7421", title: "Gratis Upsize Minuman", used: false }],
      history: [{ branch: "Ulak Karang (Jl. Jhoni Anwar)", item: "Kopi Susu Kita", amount: 20000, points: 20, time: "Hari ini" }]
    },
    {
      code: "KPK-0843",
      name: "Bima - Padang",
      points: 90,
      stamps: 3,
      lastBranch: "Veteran (Jl. Veteran)",
      vouchers: [],
      history: [{ branch: "Veteran (Jl. Veteran)", item: "Kopita Botolan 1L", amount: 65000, points: 65, time: "Kemarin" }]
    }
  ],
  promo: "Diskon 15% Kopi Susu Kita (14.00-17.00) di Ulak Karang & Veteran",
  auditLogs: [
    { cashier: "Kasir Ulak Karang", memberCode: "KPK-0842", amount: 20000, points: 20, branch: "Ulak Karang (Jl. Jhoni Anwar)", item: "Kopi Susu Kita" }
  ]
};

let db = null, session = null, selectedCode = "KPK-0842";
let stream = null, raf = null, facingMode = "environment";
const detector = ("BarcodeDetector" in window) ? new BarcodeDetector({ formats: ["qr_code"] }) : null;

async function init() {
  const sel = document.getElementById("accountSelect");
  const errEl = document.getElementById("loginErr");
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) db = JSON.parse(saved);
    else {
      const res = await fetch("./data/db.json", { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      db = await res.json();
      persist(false);
    }
  } catch (e) {
    db = JSON.parse(JSON.stringify(FALLBACK_DB));
    if (errEl) errEl.textContent = "Fallback aktif (" + e.message + ")";
  }
  sel.innerHTML = db.accounts.map(a =>
    `<option value="${a.id}">${a.role.toUpperCase()} - ${a.name}</option>`
  ).join("");
  updateEst();
}

function persist(broadcast = true) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  if (broadcast) CHANNEL.postMessage({ type: "sync", db });
}

function setActivePill(role) {
  ["navMember", "navKasir", "navOwner"].forEach(id => document.getElementById(id).classList.remove("active"));
  if (role === "member") document.getElementById("navMember").classList.add("active");
  if (role === "kasir") document.getElementById("navKasir").classList.add("active");
  if (role === "owner") document.getElementById("navOwner").classList.add("active");
}

function goRole(role) {
  if (!session) return;
  if (session.role !== role) {
    alert(`Kamu sedang login sebagai ${session.role.toUpperCase()}. Klik Keluar untuk ganti akun.`);
    return;
  }
  renderActiveRole();
}

function login() {
  const id = document.getElementById("accountSelect").value;
  const pin = document.getElementById("pinInput").value.trim();
  const acc = db.accounts.find(a => a.id === id && a.pin === pin);
  if (!acc) { document.getElementById("loginErr").textContent = "PIN salah."; return; }
  document.getElementById("loginErr").textContent = "";
  session = acc;
  document.getElementById("loginView").classList.add("hidden");
  document.getElementById("logoutBtn").classList.remove("hidden");
  document.getElementById("subInfo").textContent = `${acc.role.toUpperCase()} - ${acc.name}`;
  renderActiveRole();
}

function renderActiveRole() {
  stopCamera();
  ["memberView", "kasirView", "ownerView"].forEach(v => document.getElementById(v).classList.add("hidden"));
  setActivePill(session.role);
  if (session.role === "member") renderMember(session.memberCode);
  if (session.role === "kasir") renderKasir(session.branch);
  if (session.role === "owner") renderOwner();
}

function logout() {
  session = null; stopCamera();
  ["memberView", "kasirView", "ownerView", "logoutBtn"].forEach(v => document.getElementById(v).classList.add("hidden"));
  document.getElementById("loginView").classList.remove("hidden");
  document.getElementById("subInfo").textContent = "Toko Kopi Kita - 5 Cabang Padang";
  setActivePill("");
}

function renderMember(code) {
  const m = db.members.find(x => x.code === code) || db.members[0];
  document.getElementById("memberView").classList.remove("hidden");
  document.getElementById("memberPromo").textContent = "Promo Aktif: " + db.promo;
  document.getElementById("mName").textContent = m.name;
  document.getElementById("mCode").textContent = m.code;
  document.getElementById("mPoints").textContent = `${m.points} pts`;
  document.getElementById("mStamps").textContent = `${m.stamps % 10}/10 stamp - Cabang terakhir: ${m.lastBranch}`;
  document.getElementById("mVouchers").innerHTML = m.vouchers.map(v =>
    `<span class="badge-amber" style="margin-right:6px">${v.title} (${v.id})${v.used ? " - Terpakai" : ""}</span>`
  ).join("");
  document.getElementById("mHistory").innerHTML = m.history.map(h =>
    `<div class="log-row"><span>${h.item} - ${h.branch}</span><span style="color:var(--green)">+${h.points} pts</span></div>`
  ).join("");
  if (window.QRCode) {
    QRCode.toCanvas(document.getElementById("mQrCanvas"), JSON.stringify({ member: m.code, brand: "KOPKIT" }), { width: 206 });
  }
}

function renderKasir(defaultBranch) {
  document.getElementById("kasirView").classList.remove("hidden");
  document.getElementById("kBranch").innerHTML = db.branches.map(b =>
    `<option ${b === defaultBranch ? "selected" : ""}>${b}</option>`
  ).join("");
  document.getElementById("quickMenuGrid").innerHTML = db.quickMenus.map(q =>
    `<button class="menu-btn" onclick="pickMenu('${q.name}', ${q.price})"><strong>${q.name}</strong><span>+ Rp${q.price.toLocaleString("id-ID")}</span></button>`
  ).join("");
  showDetectedMember(selectedCode);
}

function pickMenu(name, price) {
  document.getElementById("kAmount").value = price;
  document.getElementById("kItem").value = name;
  updateEst();
}

function updateEst() {
  const amt = Number(document.getElementById("kAmount").value || 0);
  document.getElementById("estPts").textContent = `+${Math.max(1, Math.round(amt / 1000))} pts`;
}

function showDetectedMember(raw) {
  const code = raw.replace("#", "").trim();
  const m = db.members.find(x => x.code === code) || db.members[0];
  selectedCode = m.code;
  document.getElementById("manualId").value = m.code;
  document.getElementById("detectedName").textContent = m.name;
  document.getElementById("detectedPts").textContent = `${m.points} pts`;
  const vBox = document.getElementById("kasirVoucherList");
  const activeV = m.vouchers.filter(v => !v.used);
  vBox.innerHTML = activeV.length ? activeV.map(v =>
    `<div class="voucher-item"><div><strong>${v.title}</strong><div style="font-size:11px;color:var(--muted)">${v.id}</div></div><button class="btn-amber" style="width:auto;margin:0;padding:8px 14px" onclick="useVoucher('${m.code}','${v.id}')">Gunakan</button></div>`
  ).join("") : `<div style="color:var(--muted);font-size:13px">Tidak ada voucher aktif.</div>`;
}

function checkManual() { showDetectedMember(document.getElementById("manualId").value); }

function useVoucher(code, vid) {
  const m = db.members.find(x => x.code === code);
  const v = m?.vouchers.find(x => x.id === vid);
  if (!v) return;
  v.used = true;
  persist(true);
  showDetectedMember(code);
  document.getElementById("txMsg").textContent = `Voucher ${vid} berhasil dipakai.`;
}

function resetTx() {
  document.getElementById("kAmount").value = 20000;
  document.getElementById("kItem").value = "Kopi Susu Kita";
  updateEst();
  document.getElementById("txMsg").textContent = "";
}

function saveTx() {
  const m = db.members.find(x => x.code === selectedCode);
  if (!m) return;
  const branch = document.getElementById("kBranch").value;
  const amount = Number(document.getElementById("kAmount").value || 0);
  const item = document.getElementById("kItem").value || "Transaksi Kopkit";
  const pts = Math.max(1, Math.round(amount / 1000));
  m.points += pts; m.stamps += 1; m.lastBranch = branch;
  m.history.unshift({ branch, item, amount, points: pts, time: "Baru saja" });
  db.auditLogs.unshift({ cashier: session.name, memberCode: m.code, amount, points: pts, branch, item });
  persist(true);
  showDetectedMember(m.code);
  document.getElementById("txMsg").textContent = `Berhasil: +${pts} pts masuk ke ${m.name}.`;
}

async function startCamera() {
  stopCamera();
  const video = document.getElementById("video");
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode } } });
    video.srcObject = stream;
    await video.play();
    document.getElementById("camBadge").textContent = "Live";
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const loop = async () => {
      if (!stream) return;
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        let raw = "";
        if (detector) {
          const res = await detector.detect(video);
          raw = res[0]?.rawValue || "";
        } else if (window.jsQR) {
          canvas.width = video.videoWidth; canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0);
          raw = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data || "";
        }
        if (raw) {
          let code = raw;
          try { code = JSON.parse(raw).member || raw; } catch (_) {}
          showDetectedMember(code);
          document.getElementById("txMsg").textContent = `QR Terdeteksi: ${code}`;
          stopCamera();
          return;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  } catch (e) {
    document.getElementById("txMsg").textContent = "Kamera gagal: " + e.message;
  }
}

function switchCamera() { facingMode = facingMode === "environment" ? "user" : "environment"; startCamera(); }
function stopCamera() {
  if (raf) cancelAnimationFrame(raf);
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  const b = document.getElementById("camBadge");
  if (b) b.textContent = "Siap Scan";
}

function scanFile(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const hit = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
      if (!hit) return;
      let code = hit.data;
      try { code = JSON.parse(hit.data).member || hit.data; } catch (_) {}
      showDetectedMember(code);
      document.getElementById("txMsg").textContent = `QR dari foto: ${code}`;
    };
    img.src = r.result;
  };
  r.readAsDataURL(file);
}

function renderOwner() {
  document.getElementById("ownerView").classList.remove("hidden");
  document.getElementById("oPromo").value = db.promo;
  const list = document.getElementById("oMemberList");
  list.innerHTML = "";
  db.members.forEach(m => {
    const box = document.createElement("div");
    box.className = "qr-white";
    const canvas = document.createElement("canvas");
    box.appendChild(canvas);
    box.innerHTML += `<div style="font-weight:800;margin-top:8px">${m.code}</div><div style="font-size:12px">${m.name} - ${m.points} pts</div>`;
    if (window.QRCode) {
      QRCode.toCanvas(box.querySelector("canvas"), JSON.stringify({ member: m.code, brand: "KOPKIT" }), { width: 140 });
    }
    list.appendChild(box);
  });
  document.getElementById("oAudit").innerHTML = db.auditLogs.map(a =>
    `<div class="log-row"><span>${a.cashier} -> ${a.memberCode} (${a.branch})</span><span style="color:var(--green)">Rp${a.amount.toLocaleString("id-ID")} (+${a.points} pts)</span></div>`
  ).join("");
}

function savePromo() { db.promo = document.getElementById("oPromo").value.trim(); persist(true); alert("Promo diperbarui."); }

function exportJSON() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: "application/json" }));
  a.download = "db.json";
  a.click();
}

CHANNEL.onmessage = (ev) => {
  if (ev.data?.type === "sync" && session) {
    db = ev.data.db;
    renderActiveRole();
  }
};

init();