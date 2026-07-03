const GOAL = 18000;

// ── Utilities ──
const $ = (id) => document.getElementById(id);
const fmt = (n) => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const initials = (name) => name.trim().split(/\s+/).map(w => w[0]?.toUpperCase() || "").join("").slice(0, 2) || "?";

// ── Goal tracker ──
function updateGoal(totalRaised, donorCount) {
  const raised = Math.min(totalRaised, GOAL);
  const pct = Math.min((raised / GOAL) * 100, 100);

  $("totalRaised").textContent = fmt(raised);
  $("goalRaised").textContent = fmt(raised);
  $("donorCount").textContent = donorCount;
  $("progressPct").textContent = pct.toFixed(1) + "% funded";
  $("progressFill").style.width = pct + "%";

  const starPct = Math.max(Math.min(pct, 98), 0);
  $("progressStar").style.left = starPct + "%";
}

// ── Donor wall ──
function renderDonors(donors) {
  const wall = $("donorWall");
  if (!donors || donors.length === 0) {
    wall.innerHTML = '<div class="no-donors">Be the first to donate! 🌟</div>';
    return;
  }

  wall.innerHTML = donors.map(d => {
    const date = new Date(d.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const ded = d.dedication ? `<div class="donor-dedication">✨ ${escHtml(d.dedication)}</div>` : "";
    const badge = d.is_monthly ? `<span class="monthly-badge">Monthly</span>` : "";
    return `
      <div class="donor-card">
        <div class="donor-avatar">${escHtml(initials(d.name))}</div>
        <div class="donor-info">
          <div class="donor-name">${escHtml(d.name)} ${badge}</div>
          ${ded}
          <div class="donor-date">${date}</div>
        </div>
        <div class="donor-amount">${fmt(d.amount)}</div>
      </div>`;
  }).join("");
}

function escHtml(str) {
  return String(str).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

// ── Fetch donors ──
async function loadDonors() {
  try {
    const res = await fetch("/api/donors");
    const data = await res.json();
    updateGoal(data.totalRaised || 0, (data.donors || []).length);
    renderDonors(data.donors || []);
  } catch {
    $("donorWall").innerHTML = '<div class="no-donors">Could not load donors.</div>';
  }
}

// ── Quick-amount buttons ──
document.querySelectorAll(".quick-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".quick-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    $("amount").value = btn.dataset.amount;
  });
});

$("amount").addEventListener("input", () => {
  document.querySelectorAll(".quick-btn").forEach(b => b.classList.remove("active"));
});

// ── Frequency toggle ──
document.querySelectorAll(".freq-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".freq-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    $("frequency").value = btn.dataset.freq;
    $("submitText").textContent = btn.dataset.freq === "monthly" ? "Donate Monthly" : "Donate Now";
  });
});

// ── Card number formatting ──
$("cardNumber").addEventListener("input", (e) => {
  let v = e.target.value.replace(/\D/g, "").slice(0, 16);
  e.target.value = v.replace(/(.{4})/g, "$1 ").trim();
});

$("cardExpiry").addEventListener("input", (e) => {
  let v = e.target.value.replace(/\D/g, "").slice(0, 4);
  if (v.length >= 3) v = v.slice(0, 2) + " / " + v.slice(2);
  e.target.value = v;
});

$("cardCVV").addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4);
});

// ── Form submit ──
$("donationForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const errEl = $("formError");
  const sucEl = $("formSuccess");
  errEl.hidden = true;
  sucEl.hidden = true;

  const btn = $("submitBtn");
  const text = $("submitText");
  const spinner = $("submitSpinner");

  const isMonthly = $("frequency").value === "monthly";

  const payload = {
    name:        $("name").value.trim(),
    email:       $("email").value.trim(),
    phone:       $("phone").value.trim(),
    dedication:  $("dedication").value.trim(),
    amount:      $("amount").value.trim(),
    isMonthly,
    cardNumber:  $("cardNumber").value.replace(/\s/g, ""),
    cardExpiry:  $("cardExpiry").value.replace(/\s/g, ""),
    cardCVV:     $("cardCVV").value.trim(),
  };

  if (!payload.name || !payload.email || !payload.phone ||
      !payload.amount || !payload.cardNumber || !payload.cardExpiry || !payload.cardCVV) {
    errEl.textContent = "Please fill in all required fields.";
    errEl.hidden = false;
    return;
  }

  if (parseFloat(payload.amount) < 1) {
    errEl.textContent = "Donation amount must be at least $1.";
    errEl.hidden = false;
    return;
  }

  btn.disabled = true;
  text.textContent = "Processing…";
  spinner.hidden = false;

  try {
    const res = await fetch("/api/donate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json();

    if (!res.ok) {
      errEl.textContent = data.error || "Something went wrong. Please try again.";
      errEl.hidden = false;
    } else {
      const freq = isMonthly ? "monthly" : "one-time";
      sucEl.textContent = `🎉 Thank you, ${payload.name}! Your ${freq} donation of ${fmt(payload.amount)} has been received. Transaction ID: ${data.transactionId}`;
      sucEl.hidden = false;
      $("donationForm").reset();
      document.querySelectorAll(".quick-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".freq-btn").forEach(b => b.classList.remove("active"));
      $("freqOnce").classList.add("active");
      $("frequency").value = "once";
      text.textContent = "Donate Now";
      await loadDonors();
    }
  } catch {
    errEl.textContent = "Network error. Please check your connection and try again.";
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
    if (text.textContent === "Processing…") text.textContent = "Donate Now";
    spinner.hidden = true;
  }
});

// ── Init ──
$("year").textContent = new Date().getFullYear();
loadDonors();
setInterval(loadDonors, 60000);
