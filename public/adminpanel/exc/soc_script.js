const API = "/social";
let filter = "all";
let token = localStorage.getItem("adminToken") || localStorage.getItem("token");

async function load() {
  if (!token) {
    alert("Please log in as admin");
    window.location.href = "/login.html";
    return;
  }

  document.getElementById("posts").innerHTML = `<div style="text-align:center;padding:160px;"><i class="fas fa-spinner fa-spin fa-6x" style="color:var(--primary);"></i></div>`;
  try {
    const res = await fetch(`${API}/admin/all`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const { data = [] } = res.ok ? await res.json() : {};

    const filtered = filter === "all" ? data : data.filter(p => p.status === filter);

    if (filtered.length === 0) {
      document.getElementById("posts").innerHTML = `<div class="empty"><i class="fa-solid fa-people-group"></i>No ${filter} social programs</div>`;
      return;
    }

    document.getElementById("posts").innerHTML = filtered.map(p => `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:start;">
          <div>
            <div class="activity">${escape(p.activityName)}</div>
            <div style="color:var(--muted); font-size:1.1rem;">
              <i class="fa-solid fa-location-dot"></i> ${escape(p.location)} • 
              <i class="fa-solid fa-calendar"></i> ${new Date(p.date).toLocaleDateString('en-AU', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </div>
          </div>
          <div class="status status-${p.status}">${p.status.toUpperCase()}</div>
        </div>

        <div class="meta-grid">
          <div class="meta-item"><i class="fa-solid fa-tag"></i><strong>Type:</strong> ${escape(p.type)}</div>
          <div class="meta-item"><i class="fa-solid fa-phone"></i>${escape(p.contactPhone)}</div>
          <div class="meta-item"><i class="fa-solid fa-envelope"></i>${escape(p.contactEmail)}</div>
        </div>

        ${p.photos?.length ? `<div class="gallery">${p.photos.map(u => `<img src="${u}" loading="lazy" />`).join("")}</div>` : ""}

        <div class="description">${escape(p.description).replace(/\n/g, "<br>")}</div>

        ${p.features ? `<div class="features"><i class="fa-solid fa-star"></i> Features: ${escape(p.features)}</div>` : ""}

        ${p.status === "rejected" && p.rejectionNote ? `<div class="note">Rejection Reason: ${escape(p.rejectionNote)}</div>` : ""}

        <div class="actions">
          ${p.status !== "approved" ? `<button class="btn btn-success" onclick="approve('${p._id}')">Approve</button>` : ""}
          ${p.status !== "rejected" ? `<button class="btn btn-danger" onclick="reject('${p._id}')">Reject</button>` : ""}
          <button class="btn btn-ghost" onclick="del('${p._id}')">Delete</button>
          ${p.status === "approved" ? `<a href="/social.html?id=${p._id}" target="_blank" class="btn btn-primary">View Live</a>` : ""}
        </div>
      </div>
    `).join("");

  } catch (e) {
    console.error(e);
    document.getElementById("posts").innerHTML = `<div class="card" style="background:#fee2e2;color:#dc2626;padding:60px;text-align:center;font-size:1.3rem;">Failed to load programs</div>`;
  }
}

function escape(s) { return String(s||"").replace(/[&<>"']/g, c => "&#"+c.charCodeAt(0)+";"); }

function approve(id) { if(confirm("Approve this social program?")) fetch(`${API}/${id}/approve`, {method:"PATCH"}).then(load); }
function reject(id) { const note = prompt("Reason for rejection (optional):"); if(note !== null) fetch(`${API}/${id}/reject`, {method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({note})}).then(load); }
function del(id) { if(confirm("Delete this program permanently?")) fetch(`${API}/${id}`, {method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({adminOverride:true})}).then(load); }

document.querySelectorAll(".filter-btn").forEach(b => b.onclick = () => {
  document.querySelectorAll(".filter-btn").forEach(x => x.classList.remove("active"));
  b.classList.add("active");
  filter = b.dataset.filter;
  load();
});

document.getElementById("refreshBtn").onclick = load;
document.getElementById("logoutBtn").onclick = () => {
  localStorage.clear();
  location.href = "/login.html";
};
setInterval(load, 50000);
load();