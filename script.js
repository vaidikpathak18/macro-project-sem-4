// ─── DB SETUP ───────────────────────────────────────────────────────────────
let db = null;

async function initDB() {
    const SQL = await initSqlJs({
        locateFile: file => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.2/${file}`
    });

    // Try to load existing DB from localStorage
    const saved = localStorage.getItem("studentDB");
    if (saved) {
        const buf = Uint8Array.from(atob(saved), c => c.charCodeAt(0));
        db = new SQL.Database(buf);
    } else {
        db = new SQL.Database();
    }

    db.run(`CREATE TABLE IF NOT EXISTS performance (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        student   TEXT,
        year      INTEGER,
        semester  INTEGER,
        subject   TEXT,
        minor1    REAL,
        minor2    REAL,
        endsem    REAL,
        total     REAL,
        percentage REAL,
        status    TEXT,
        saved_on  TEXT
    )`);

    saveDB();
    loadHistory();
}

function saveDB() {
    const data = db.export();
    const b64 = btoa(String.fromCharCode(...data));
    localStorage.setItem("studentDB", b64);
}

// ─── CHARTS ─────────────────────────────────────────────────────────────────
let charts = [];

// ─── SUBJECT ROWS ────────────────────────────────────────────────────────────
function addSubject() {
    const div = document.createElement("div");
    div.className = "subject";
    div.innerHTML = `
        <input type="text" placeholder="Subject Name" class="subName">
        <input type="number" placeholder="Minor 1 (max 25)" class="m1" min="0" max="25">
        <input type="number" placeholder="Minor 2 (max 25)" class="m2" min="0" max="25">
        <input type="number" placeholder="End Sem (max 30)" class="end" min="0" max="30">
        <button class="remove-btn" onclick="removeSubject(this)" title="Remove">✕</button>
    `;
    document.getElementById("subjectsContainer").appendChild(div);
    attachValidation(div);
}

function removeSubject(btn) {
    const rows = document.querySelectorAll(".subject");
    if (rows.length > 1) btn.closest(".subject").remove();
    else showToast("At least one subject is required.", "warn");
}

// ─── VALIDATION HELPERS ──────────────────────────────────────────────────────
function attachValidation(container) {
    container.querySelectorAll("input[type=number]").forEach(inp => {
        inp.addEventListener("input", () => clampInput(inp));
        inp.addEventListener("blur",  () => clampInput(inp));
    });
}

function clampInput(inp) {
    const max = Number(inp.max);
    const min = Number(inp.min);
    let val = Number(inp.value);

    if (inp.value === "") return;

    if (val > max) {
        inp.value = max;
        inp.classList.add("error");
        setTimeout(() => inp.classList.remove("error"), 1200);
        showToast(`Max allowed is ${max} for this field.`, "warn");
    } else if (val < min) {
        inp.value = min;
    } else {
        inp.classList.remove("error");
    }
}

function validateRow(sub) {
    const m1  = Number(sub.querySelector(".m1").value);
    const m2  = Number(sub.querySelector(".m2").value);
    const end = Number(sub.querySelector(".end").value);

    if (m1 > 25 || m2 > 25) {
        showToast("Minor marks cannot exceed 25!", "warn"); return false;
    }
    if (end > 30) {
        showToast("End Sem marks cannot exceed 30!", "warn"); return false;
    }
    return true;
}

// ─── ANALYZE ─────────────────────────────────────────────────────────────────
function analyze() {
    const subjects = document.querySelectorAll(".subject");
    const chartsContainer = document.getElementById("chartsContainer");

    charts.forEach(c => c.destroy());
    charts = [];
    chartsContainer.innerHTML = "";

    let weakSubjects = [];
    let names = [], percentages = [];
    let totalM1 = 0, totalM2 = 0, totalEnd = 0, count = 0;
    let hasError = false;

    subjects.forEach(sub => {
        const name = sub.querySelector(".subName").value.trim();
        if (!name) return;
        if (!validateRow(sub)) { hasError = true; return; }

        const m1  = Number(sub.querySelector(".m1").value);
        const m2  = Number(sub.querySelector(".m2").value);
        const end = Number(sub.querySelector(".end").value);
        const percentage = ((m1 + m2 + end) / 80) * 100;

        names.push(name);
        percentages.push(percentage.toFixed(2));
        totalM1 += m1; totalM2 += m2; totalEnd += end;
        count++;

        if (percentage < 60) weakSubjects.push(name);
        createSubjectChart(name, m1, m2, end, chartsContainer);
    });

    if (hasError) return;
    if (count === 0) { showToast("Please enter at least one subject.", "warn"); return; }

    const suggEl = document.getElementById("suggestion");
    if (weakSubjects.length === 0) {
        suggEl.className = "suggestion";
        suggEl.innerHTML = "✅ Great job! Strong performance in all subjects.";
    } else {
        suggEl.className = "suggestion warn";
        suggEl.innerHTML = "⚠️ Focus more on: <strong>" + weakSubjects.join(", ") + "</strong>";
    }

    document.getElementById("overallSection").style.display = "block";
    createOverallChart(names, percentages);
    createExamChart(totalM1, totalM2, totalEnd, count);
    createPieChart(names.length - weakSubjects.length, weakSubjects.length);
}

// ─── SAVE TO DB ───────────────────────────────────────────────────────────────
function saveToDatabase() {
    if (!db) { showToast("Database not ready yet.", "warn"); return; }

    const student  = document.getElementById("studentName").value.trim() || "Unknown";
    const year     = document.getElementById("yearSelect").value;
    const semester = document.getElementById("semSelect").value;
    const subjects = document.querySelectorAll(".subject");
    const savedOn  = new Date().toLocaleDateString("en-IN");

    let saved = 0;

    subjects.forEach(sub => {
        const name = sub.querySelector(".subName").value.trim();
        if (!name) return;
        if (!validateRow(sub)) return;

        const m1  = Number(sub.querySelector(".m1").value);
        const m2  = Number(sub.querySelector(".m2").value);
        const end = Number(sub.querySelector(".end").value);
        const total = m1 + m2 + end;
        const pct = ((total / 80) * 100).toFixed(2);
        const status = pct >= 60 ? "Strong" : "Weak";

        db.run(
            `INSERT INTO performance (student, year, semester, subject, minor1, minor2, endsem, total, percentage, status, saved_on)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [student, year, semester, name, m1, m2, end, total, pct, status, savedOn]
        );
        saved++;
    });

    if (saved === 0) { showToast("Nothing to save. Check your inputs.", "warn"); return; }

    saveDB();
    loadHistory();
    showToast(`✅ Saved ${saved} subject(s) for ${student} — Sem ${semester}`);
}

// ─── LOAD HISTORY ─────────────────────────────────────────────────────────────
function loadHistory() {
    if (!db) return;

    const filterSem  = document.getElementById("filterSem").value;
    const filterYear = document.getElementById("filterYear").value;

    let query = "SELECT * FROM performance";
    let conditions = [];
    if (filterSem)  conditions.push(`semester = ${filterSem}`);
    if (filterYear) conditions.push(`year = ${filterYear}`);
    if (conditions.length) query += " WHERE " + conditions.join(" AND ");
    query += " ORDER BY id DESC";

    const results = db.exec(query);
    const container = document.getElementById("historyTable");

    if (!results.length || !results[0].values.length) {
        container.innerHTML = `<div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414A1 1 0 0120 9.414V19a2 2 0 01-2 2z"/>
            </svg>
            <p>No records found.</p>
        </div>`;
        return;
    }

    const rows = results[0].values;

    let html = `<div class="history-table-wrap"><table>
        <thead><tr>
            <th>#</th><th>Student</th><th>Year</th><th>Sem</th>
            <th>Subject</th><th>M1</th><th>M2</th><th>End</th>
            <th>Total</th><th>%</th><th>Status</th><th>Saved On</th>
        </tr></thead><tbody>`;

    rows.forEach((r, i) => {
        const [id, student, year, sem, subject, m1, m2, end, total, pct, status, savedOn] = r;
        const badge = status === "Strong"
            ? `<span class="badge badge-strong">✅ Strong</span>`
            : `<span class="badge badge-weak">⚠️ Weak</span>`;
        html += `<tr>
            <td>${i + 1}</td>
            <td>${student}</td><td>${year}</td><td>${sem}</td>
            <td><strong>${subject}</strong></td>
            <td>${m1}</td><td>${m2}</td><td>${end}</td>
            <td><strong>${total}</strong></td>
            <td>${pct}%</td>
            <td>${badge}</td>
            <td>${savedOn}</td>
        </tr>`;
    });

    html += `</tbody></table></div>`;
    container.innerHTML = html;
}

// ─── CLEAR HISTORY ────────────────────────────────────────────────────────────
function clearHistory() {
    if (!db) return;
    if (!confirm("Are you sure you want to delete ALL saved records?")) return;
    db.run("DELETE FROM performance");
    saveDB();
    loadHistory();
    showToast("All records cleared.");
}

// ─── CHART HELPERS ────────────────────────────────────────────────────────────
function createSubjectChart(name, m1, m2, end, container) {
    const box = document.createElement("div");
    box.className = "chart-box";
    const title = document.createElement("h4");
    title.innerText = name;
    const canvas = document.createElement("canvas");
    box.appendChild(title); box.appendChild(canvas);
    container.appendChild(box);

    const chart = new Chart(canvas, {
        type: "line",
        data: {
            labels: ["Minor 1 /25", "Minor 2 /25", "End Sem /30"],
            datasets: [{
                label: "Marks",
                data: [m1, m2, end],
                borderColor: "#2b6cb0",
                backgroundColor: "rgba(43,108,176,0.1)",
                fill: true, tension: 0.3, pointRadius: 5
            }]
        },
        options: {
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, max: 30 } }
        }
    });
    charts.push(chart);
}

function createOverallChart(labels, data) {
    const ctx = document.getElementById("overallChart");
    if (ctx._chartInstance) ctx._chartInstance.destroy();
    const c = new Chart(ctx, {
        type: "bar",
        data: {
            labels,
            datasets: [{ label: "Percentage (%)", data, backgroundColor: "#3182ce", borderRadius: 6 }]
        },
        options: {
            plugins: { title: { display: true, text: "Subject-wise Percentage" } },
            scales: { y: { beginAtZero: true, max: 100 } }
        }
    });
    ctx._chartInstance = c;
}

function createExamChart(m1, m2, end, count) {
    const ctx = document.getElementById("examChart");
    if (ctx._chartInstance) ctx._chartInstance.destroy();
    const c = new Chart(ctx, {
        type: "line",
        data: {
            labels: ["Minor 1 Avg", "Minor 2 Avg", "End Sem Avg"],
            datasets: [{
                label: "Average Marks",
                data: [m1/count, m2/count, end/count],
                borderColor: "#e53e3e",
                pointRadius: 6, tension: 0.3
            }]
        },
        options: {
            plugins: { title: { display: true, text: "Exam-wise Average" } },
            scales: { y: { beginAtZero: true } }
        }
    });
    ctx._chartInstance = c;
}

function createPieChart(strong, weak) {
    const ctx = document.getElementById("pieChart");
    if (ctx._chartInstance) ctx._chartInstance.destroy();
    if (strong === 0 && weak === 0) return;
    const c = new Chart(ctx, {
        type: "pie",
        data: {
            labels: ["Strong (≥60%)", "Needs Work (<60%)"],
            datasets: [{
                data: [strong, weak],
                backgroundColor: ["#38a169", "#e53e3e"]
            }]
        },
        options: { plugins: { title: { display: true, text: "Strong vs Weak Subjects" } } }
    });
    ctx._chartInstance = c;
}

// ─── TOAST ────────────────────────────────────────────────────────────────────
function showToast(msg, type = "ok") {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.style.background = type === "warn" ? "#c53030" : "#276749";
    t.classList.add("show");
    setTimeout(() => t.classList.remove("show"), 3000);
}

// ─── INIT ─────────────────────────────────────────────────────────────────────
document.querySelectorAll(".subject").forEach(attachValidation);
initDB();