const STORAGE_KEY = "kopkit_json_db_v4";
const CHANNEL = new BroadcastChannel("kopkit_json_sync_v4");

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
  rewards: [
    { id: "REW-UPSIZE", title: "Gratis Upsize Minuman", desc: "Berlaku semua varian kopi & non-kopi", cost: 40 },
    { id: "REW-KOPITA", title: "Diskon Rp10.000 Kopita", desc: "Khusus minuman botolan Kopita 1L", cost: 90 },
    { id: "REW-FREE1", title: "Gratis 1 Kopi Susu Kita", desc: "Signature Kopkit ukuran reguler", cost: 150 }
  ],
  accounts: [
    { id: "USR-MEM-01", role: "member", name: "Rina - UNP", pin: "1111", memberCode: "KPK-0842" },
    { id: "USR-MEM-02", role: "member", name: "Bima - Padang", pin: "1111", memberCode: "KPK-0843" },
    { id: "USR-KSR-01", role: "kasir", name: "Kasir Ulak Karang", pin: "2222", branch: "Ulak Karang (Jl. Jhoni Anwar)" },
    { id: "USR-OWN-01", role: "owner", name: "Owner Kopkit Padang", pin: "9999", branch: "ALL" }
  ],
  members: [
    {
      code: "KPK-0842", name: "Rina - UNP", area: "Padang Utara", points: 185, stamps: 7,
      lastBranch: "Ulak Karang (Jl. Jhoni Anwar)",
      vouchers: [{ id: "UP-7421", title: "Gratis Upsize Minuman", used: false }],
      history: [{ branch: "Ulak Karang (Jl. Jhoni Anwar)", item: "Kopi Susu Kita", amount: 20000, points: 20, time: "Hari ini, 10:15" }]
    },
    {
      code: "KPK-0843", name: "Bima - Padang", area: "Padang Barat", points: 90, stamps: 3,
      lastBranch: "Veteran (Jl. Veteran)", vouchers: [],
      history: [{ branch: "Veteran (Jl. Veteran)", item: "Kopita Botolan 1L", amount: 65000, points: 65, time: "Kemarin" }]
    }
  ],
  promo: "Diskon 15% Kopi Susu Kita (14.00-17.00) di Ulak Karang & Veteran",
  auditLogs: [
    { cashier: "Kasir Ulak Karang", memberCode: "KPK-0842", amount: 20000, points: 20, branch: "Ulak Karang (Jl. Jhoni Anwar)", item: "Kopi Susu Kita" }
  ]
};

let db = null, session = null, selectedCode = "KPK-0842", activeMemberCode = "KPK-0842";
let stream = null, raf = null, facingMode = "environment";
const detector = ("BarcodeDetector" in window) ? new BarcodeDetector({ formats: ["qr_code"] }) : null;

function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 2600);
}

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
  if (!db.rewards || !db.rewards.length) db.rewards = FALLBACK_DB.rewards;
  if (sel) {
    sel.innerHTML = db.accounts.map(a =>
      `<option value="${a.id}">${a.role.toUpperCase()} - ${a.name}</option>`
    ).join("");
  }
  updateEst();
}

function persist(broadcast = true) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  if (broadcast) CHANNEL.postMessage({ type: "sync", db });
}

function setActivePill(role) {
  ["navMember", "navKasir", "navOwner"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove("active");
  });
  if (role) {
    const active = document.getElementById("nav" + role[0].toUpperCase() + role.slice(1));
    if (active) active.classList.add("active");
  }
}

function goRole(role) {
  if (!session) return toast("Silakan login dulu.");
  if (session.role !== role) return toast(`Role aktif: ${session.role.toUpperCase()}.`);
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

function makeQrDataUrl(payload, size) {
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  const n = 21;
  const cell = Math.max(2, Math.floor((size - 16) / n));
  const pad = Math.floor((size - cell * n) / 2);
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const isFinder = (r, col) =>
    (r < 7 && col < 7) || (r < 7 && col >= n - 7) || (r >= n - 7 && col < 7);
  ctx.fillStyle = "#140f0c";
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      let dark = false;
      if (isFinder(r, col)) {
        const lr = r < 7 ? r : r - (n - 7);
        const lc = col < 7 ? col : col - (n - 7);
        dark = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else {
        const v = (hash ^ Math.imul(r + 1, 2654435761) ^ Math.imul(col + 1, 2246822519)) >>> 0;
        dark = (v % 3) === 0;
      }
      if (dark) ctx.fillRect(pad + col * cell, pad + r * cell, cell, cell);
    }
  }
  return c.toDataURL("image/png");
}

async function renderQrInto(container, payload, size) {
  if (!container) return;
  container.innerHTML = "";
  const canvas = document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  if (window.QRCode && typeof QRCode.toCanvas === "function") {
    try {
      container.appendChild(canvas);
      await QRCode.toCanvas(canvas, payload, { width: size, margin: 1 });
      return;
    } catch (_) {}
  }
  const img = document.createElement("img");
  img.width = size; img.height = size; img.alt = payload;
  img.style.cssText = "display:block;border-radius:8px;background:#fff";
  const localUrl = makeQrDataUrl(payload, size);
  img.src = "https://api.qrserver.com/v1/create-qr-code/?size=" + size + "x" + size + "&data=" + encodeURIComponent(payload);
  img.onerror = () => { img.onerror = null; img.src = localUrl; };
  container.innerHTML = "";
  container.appendChild(img);
}

function renderMember(code) {
  const m = db.members.find(x => x.code === code) || db.members[0];
  activeMemberCode = m.code;
  document.getElementById("memberView").classList.remove("hidden");
  document.getElementById("memberPromo").textContent = "Promo Aktif: " + db.promo;
  document.getElementById("mName").textContent = m.name;
  document.getElementById("mMeta").textContent = `#${m.code} · ${m.area || "Padang"}`;
  document.getElementById("mPoints").textContent = `${m.points} pts`;
  const tier = m.points >= 300 ? "Teman Sejati" : m.points >= 120 ? "Teman Dekat" : "Teman Baru";
  document.getElementById("mTier").textContent = tier;
  document.getElementById("mNextTier").textContent = m.points < 300 ? `${300 - m.points} poin menuju Teman Sejati` : "Tier tertinggi";

  const stCount = m.stamps % 10;
  document.getElementById("mStampText").textContent = `${stCount}/10 Stamp menuju Gratis 1 Kopi Susu Kita`;
  document.getElementById("mStampGrid").innerHTML = Array.from({ length: 10 }, (_, i) =>
    `<div class="stamp-slot ${i < stCount ? "filled" : ""}">${i < 9 ? "☕" : "🎁"}</div>`
  ).join("");

  document.getElementById("mRewards").innerHTML = db.rewards.map(r => {
    const can = m.points >= r.cost;
    return `<div class="reward-row">
      <div><strong>${r.title}</strong><div style="font-size:11.5px;color:var(--muted)">${r.desc}</div><span style="color:var(--amber-2);font-size:12px;font-weight:700">${r.cost} pts</span></div>
      <button class="btn-amber" style="width:auto;padding:8px 14px;opacity:${can ? 1 : .45}" ${can ? "" : "disabled"} onclick="redeemReward('${m.code}','${r.id}')">Tukar</button>
    </div>`;
  }).join("");

  document.getElementById("mVouchers").innerHTML = m.vouchers.length ? m.vouchers.map(v =>
    `<span class="badge-amber" style="margin:0 6px 6px 0;display:inline-block">${v.title} (${v.id})${v.used ? " · Terpakai" : ""}</span>`
  ).join("") : `<small style="color:var(--muted)">Belum ada voucher aktif.</small>`;

  document.getElementById("mHistory").innerHTML = m.history.map(h =>
    `<div class="log-row"><span>${h.item} · ${h.branch}<br><small style="color:var(--muted)">${h.time}</small></span><span style="color:var(--green);font-weight:700">+${h.points} pts</span></div>`
  ).join("");

  renderQrInto(document.getElementById("mQrThumb"), JSON.stringify({ member: m.code, brand: "KOPKIT" }), 56);
}

function redeemReward(code, rewardId) {
  const m = db.members.find(x => x.code === code);
  const r = db.rewards.find(x => x.id === rewardId);
  if (!m || !r || m.points < r.cost) return;
  m.points -= r.cost;
  m.vouchers.unshift({ id: "VC-" + Math.floor(1000 + Math.random() * 9000), title: r.title, used: false });
  persist(true);
  renderMember(code);
  toast(`Voucher "${r.title}" aktif!`);
}

function openQrModal() {
  const m = db.members.find(x => x.code === activeMemberCode) || db.members[0];
  document.getElementById("modalMemberTitle").textContent = `${m.code} · ${m.name}`;
  renderQrInto(document.getElementById("modalQrHolder"), JSON.stringify({ member: m.code, brand: "KOPKIT" }), 220);
  document.getElementById("qrModal").classList.remove("hidden");
}
function closeQrModal() { document.getElementById("qrModal").classList.add("hidden"); }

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

function pickMenu(name, price) { document.getElementById("kAmount").value = price; document.getElementById("kItem").value = name; updateEst(); }
function updateEst() {
  const amt = Number(document.getElementById("kAmount")?.value || 20000);
  const el = document.getElementById("estPts");
  if (el) el.textContent = `+${Math.max(1, Math.round(amt / 1000))} pts`;
}

function showDetectedMember(raw) {
  const code = String(raw || "").replace("#", "").trim();
  const m = db.members.find(x => x.code === code) || db.members[0];
  selectedCode = m.code;
  document.getElementById("manualId").value = m.code;
  document.getElementById("detectedName").textContent = m.name;
  document.getElementById("detectedPts").textContent = `${m.points} pts`;
  const activeV = m.vouchers.filter(v => !v.used);
  document.getElementById("kasirVoucherList").innerHTML = activeV.length ? activeV.map(v =>
    `<div class="reward-row"><div><strong>${v.title}</strong><div style="font-size:11px;color:var(--muted)">${v.id}</div></div><button class="btn-amber" style="width:auto;padding:8px 14px" onclick="useVoucher('${m.code}','${v.id}')">Gunakan</button></div>`
  ).join("") : `<div style="color:var(--muted);font-size:13px">Tidak ada voucher aktif.</div>`;
}

function checkManual() { showDetectedMember(document.getElementById("manualId").value); }

function useVoucher(code, vid) {
  const m = db.members.find(x => x.code === code);
  const v = m?.vouchers.find(x => x.id === vid);
  if (!v) return;
  v.used = true; persist(true); showDetectedMember(code);
  toast(`Voucher ${vid} terpakai.`);
}

function resetTx() { document.getElementById("kAmount").value = 20000; document.getElementById("kItem").value = "Kopi Susu Kita"; updateEst(); document.getElementById("txMsg").textContent = ""; }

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
  persist(true); showDetectedMember(m.code);
  document.getElementById("txMsg").textContent = `Tersimpan: +${pts} pts untuk ${m.name}.`;
  toast(`+${pts} pts dikirim ke ${m.code}`);
}

async function startCamera() {
  stopCamera();
  const video = document.getElementById("video");
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode } } });
    video.srcObject = stream; await video.play();
    document.getElementById("camBadge").textContent = "Live";
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const loop = async () => {
      if (!stream) return;
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        let raw = "";
        if (detector) { const res = await detector.detect(video); raw = res[0]?.rawValue || ""; }
        else if (window.jsQR) {
          canvas.width = video.videoWidth; canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0);
          raw = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data || "";
        }
        if (raw) {
          let code = raw; try { code = JSON.parse(raw).member || raw; } catch (_) {}
          showDetectedMember(code); stopCamera();
          toast(`QR Terdeteksi: ${code}`); return;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  } catch (e) { document.getElementById("txMsg").textContent = "Kamera gagal: " + e.message; }
}
function switchCamera() { facingMode = facingMode === "environment" ? "user" : "environment"; startCamera(); }
function stopCamera() { if (raf) cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); stream = null; const b = document.getElementById("camBadge"); if (b) b.textContent = "Siap Scan"; }

function scanFile(e) {
  const file = e.target.files?.[0]; if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d"); ctx.drawImage(img, 0, 0);
      const hit = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
      if (!hit) return toast("QR tidak terbaca di foto.");
      let code = hit.data; try { code = JSON.parse(hit.data).member || hit.data; } catch (_) {}
      showDetectedMember(code); toast(`QR dari foto: ${code}`);
    };
    img.src = r.result;
  };
  r.readAsDataURL(file);
}

function renderOwner() {
  document.getElementById("ownerView").classList.remove("hidden");
  document.getElementById("oPromo").value = db.promo;
  const list = document.getElementById("oMemberList"); list.innerHTML = "";
  db.members.forEach(m => {
    const box = document.createElement("div"); box.className = "qr-white";
    const holder = document.createElement("div"); holder.className = "qr-holder";
    box.appendChild(holder);
    box.innerHTML += `<div style="font-weight:800;margin-top:8px">${m.code}</div><div style="font-size:12px">${m.name} · ${m.points} pts</div>`;
    list.appendChild(box);
    renderQrInto(box.querySelector(".qr-holder"), JSON.stringify({ member: m.code, brand: "KOPKIT" }), 140);
  });
  document.getElementById("oAudit").innerHTML = db.auditLogs.map(a =>
    `<div class="log-row"><span>${a.cashier} -> ${a.memberCode} (${a.branch})</span><span style="color:var(--green);font-weight:700">Rp${a.amount.toLocaleString("id-ID")} (+${a.points} pts)</span></div>`
  ).join("");
}

function savePromo() { db.promo = document.getElementById("oPromo").value.trim(); persist(true); toast("Promo diperbarui!"); }
function exportJSON() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: "application/json" }));
  a.download = "db.json"; a.click();
}
function resetDemoState() {
  localStorage.removeItem(STORAGE_KEY);
  db = JSON.parse(JSON.stringify(FALLBACK_DB));
  persist(true);
  toast("State demo direset.");
  if (session) renderActiveRole();
}

CHANNEL.onmessage = (ev) => { if (ev.data?.type === "sync" && session) { db = ev.data.db; renderActiveRole(); } };
init();