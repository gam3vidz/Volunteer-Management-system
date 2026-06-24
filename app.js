const userStorageKey = "delta-h-scheduler-users";
const sessionStorageKey = "delta-h-scheduler-session";
const configuredApiBase = "api/index.php";

let apiBase = configuredApiBase;
let apiEnabled = true;

const conventionDepartments = [
  "Artist Alley", "Manga Library", "Tech Maids", "Winged Monkeys", 
  "AMV Judges", "Guest Relations", "Load Out Crew", "Safety", 
  "Registration/InfoDesk", "E-Gaming", "Medical", "Photography", "Con Suite"
];

const ranks = ["Volunteer", "Department Head", "Volunteer Coordinator", "Admin"];

let shifts = [
  { id: "reg-fri-am", department: "Registration/InfoDesk", title: "Badge pickup desk", day: "Friday", time: "9:00 AM - 1:00 PM", hours: 4, capacity: 4, note: "Fast check-in line" },
  { id: "events-maid", department: "Tech Maids", title: "Maid cafe seating", day: "Saturday", time: "11:00 AM - 3:00 PM", hours: 4, capacity: 4, note: "Hospitality" },
  { id: "load-out", department: "Load Out Crew", title: "Vendor hall load-out", day: "Sunday", time: "3:00 PM - 7:00 PM", hours: 4, capacity: 8, note: "Closeout crew" }
];

let users = [];
let currentUser = null;
let selectedShiftIds = new Set();

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

function on(selector, eventName, handler) {
  const el = $(selector);
  if (el) el.addEventListener(eventName, handler);
}

function readValue(...selectors) {
  for (const selector of selectors) {
    const el = $(selector);
    if (el && typeof el.value === "string") return el.value.trim();
  }
  return "";
}

async function init() {
  populateDepartmentSelects();
  bindEvents();
  
  await detectStorageMode();
  
  if (apiEnabled) {
    await refreshFromApi();
  } else {
    users = loadLocalUsers();
    currentUser = loadLocalSessionUser();
    updateAuthView();
  }
}

async function detectStorageMode() {
  // If we aren't running on a web server, stay in Local Mode
  if (!location.protocol.startsWith("http")) {
    apiEnabled = false;
    apiBase = "";
    console.log("System: Running in Local Mode (File Protocol)");
    return;
  }

  // If no API URL is configured, stay in Local Mode
  if (!configuredApiBase) {
    apiEnabled = false;
    apiBase = "";
    console.log("System: Running in Local Mode (No API Configured)");
    return;
  }

  apiBase = configuredApiBase;
  apiEnabled = true;
  console.log("System: Using PHP/MySQL Backend");
}

async function refreshFromApi() {
  try {
    applyServerPayload(await apiRequest("session"));
  } catch (error) {
    if ($("#loginMessage")) $("#loginMessage").textContent = error.message;
    currentUser = null;
  }
  updateAuthView();
}

function applyServerPayload(payload) {
  currentUser = payload.user || null;
  users = Array.isArray(payload.volunteers) ? payload.volunteers : [];
  if (Array.isArray(payload.shifts) && payload.shifts.length) shifts = payload.shifts;
}

async function apiRequest(action, body = null) {
  const options = { method: body ? "POST" : "GET", headers: body ? { "Content-Type": "application/json" } : {} };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(`${apiBase}?action=${encodeURIComponent(action)}`, options);
  const raw = await response.text();
  let payload = {};
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    const cleanText = raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    throw new Error(cleanText || "Server returned an unreadable response. Check the PHP error log.");
  }

  if (!response.ok) throw new Error(payload.error || "Server request failed.");
  return payload;
}

function populateDepartmentSelects() {
  const applyDept = $("#applyDepartment");
  const newShiftDept = $("#newShiftDepartment");
  const options = conventionDepartments.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");

  if (applyDept) {
    const current = applyDept.value;
    applyDept.innerHTML = `<option value="" selected disabled>Select department</option>` + options;
    if (conventionDepartments.includes(current)) applyDept.value = current;
  }
  if (newShiftDept) {
    const current = newShiftDept.value;
    newShiftDept.innerHTML = options;
    if (conventionDepartments.includes(current)) newShiftDept.value = current;
  }
}

function bindEvents() {
  on("#loginForm", "submit", loginUser);
  on("#createAccountForm", "submit", createVolunteerApplication);
  on("#logoutBtn", "click", logoutUser);

  $$(".tab").forEach((tab) => tab.addEventListener("click", () => switchView(tab.dataset.view)));

  on("#submitVolunteerBtn", "click", saveVolunteerSchedule);
  on("#resetDemoBtn", "click", resetDemo);
  on("#clockInBtn", "click", () => updateClockStatus($("#clockLookup")?.value, true, "#clockMessage", false));
  on("#clockOutBtn", "click", () => updateClockStatus($("#clockLookup")?.value, false, "#clockMessage", false));
  on("#adminClockInBtn", "click", () => updateClockStatus($("#adminClockLookup")?.value, true, "#adminClockMessage", true));
  on("#adminClockOutBtn", "click", () => updateClockStatus($("#adminClockLookup")?.value, false, "#adminClockMessage", true));
  on("#createShiftForm", "submit", createShiftFromAdmin);
  on("#onShiftList", "click", handleOnShiftListClick);
  on("#pendingApplicationsBody", "click", handleApplicationAction);
  on("#rosterManagementBody", "change", handleRosterChange);
  on("#rosterManagementBody", "click", handleRosterClick);
}

function loadLocalUsers() {
  return []; 
}

function saveLocalUsers() { 
  return; 
}

function loadLocalSessionUser() {
  if (!apiEnabled) return null;
  const userId = localStorage.getItem(sessionStorageKey);
  return users.find((user) => user.id === userId) || null;
}

async function loginUser(event) {
  event.preventDefault();
  const email = $("#loginEmail")?.value?.trim().toLowerCase() || "";
  const password = $("#loginPassword")?.value || "";

  try {
    if (apiEnabled) {
      applyServerPayload(await apiRequest("login", { email, password }));
    } else {
      const user = users.find((u) => u.email.toLowerCase() === email && u.password === password);
      if (!user) throw new Error("Email and password do not match.");
      if (user.status === "pending") throw new Error("Your application is still pending approval.");
      if (user.status === "denied" || user.blacklisted) throw new Error("Account access denied.");
      currentUser = user;
      localStorage.setItem(sessionStorageKey, user.id);
    }
    $("#loginForm")?.reset();
    if ($("#loginMessage")) $("#loginMessage").textContent = "";
    updateAuthView();
  } catch (error) {
    if ($("#loginMessage")) {
      $("#loginMessage").textContent = error.message;
      $("#loginForm")?.scrollIntoView({ block: "start" });
    }
  }
}

async function createVolunteerApplication(event) {
  event.preventDefault();
  const payload = {
    name: readValue("#applyName"),
    email: readValue("#applyEmail").toLowerCase(),
    password: readValue("#applyPassword"),
    discord: readValue("#applyDiscord"),
    appliedDepartment: readValue("#applyDepartment"),
    datesAvailable: readValue("#applyDates"),
    hotelNeeded: readValue("#applyHotel") || "No",
    wedLoadout: Boolean($("#applyWedLoadout")?.checked),
    sunLoadout: Boolean($("#applySunLoadout")?.checked)
  };

  if (!payload.name || !payload.email || !payload.password) {
    if ($("#createMessage")) { $("#createMessage").style.color = "var(--red)"; $("#createMessage").textContent = "Name, email, and password are required."; }
    return;
  }

  try {
    if (apiEnabled) {
      await apiRequest("apply", payload);
    } else {
      if (users.some((u) => u.email.toLowerCase() === payload.email)) throw new Error("Email already exists.");
      payload.id = crypto.randomUUID();
      payload.role = "volunteer";
      payload.status = "pending";
      payload.rank = "Volunteer";
      payload.department = "";
      payload.shiftIds = [];
      users.push(payload);
      saveLocalUsers();
    }
    $("#createAccountForm")?.reset();
    if ($("#createMessage")) {
      $("#createMessage").style.color = "var(--green)";
      $("#createMessage").textContent = "Application submitted! Wait for approval.";
    }
  } catch (error) {
    if ($("#createMessage")) {
        $("#createMessage").style.color = "var(--red)";
        $("#createMessage").textContent = error.message;
    }
  }
}

async function logoutUser() {
  if (apiEnabled) await apiRequest("logout");
  localStorage.removeItem(sessionStorageKey);
  currentUser = null;
  selectedShiftIds = new Set();
  updateAuthView();
}

function updateAuthView() {
  const isSignedIn = Boolean(currentUser);
  if ($("#authView")) $("#authView").hidden = isSignedIn;
  if ($(".app-header")) $(".app-header").hidden = !isSignedIn;
  if ($("main")) $("main").hidden = !isSignedIn;

  if (!isSignedIn) {
    window.scrollTo({ top: 0, left: 0 });
    $("#loginEmail")?.focus();
    return;
  }

  const isManagement = ["admin", "coordinator"].includes(currentUser.role) || currentUser.rank === "Volunteer Coordinator" || currentUser.rank === "Admin";
  if ($("#tabManagement")) $("#tabManagement").hidden = !isManagement;
  if ($("#tabAdmin")) $("#tabAdmin").hidden = currentUser.role !== "admin";
  if ($("#accountLabel")) $("#accountLabel").textContent = `${currentUser.name} (${currentUser.rank})`;

  if (currentUser.shiftIds) selectedShiftIds = new Set(currentUser.shiftIds);
  if ($("#clockLookup") && currentUser.role === "volunteer") $("#clockLookup").value = currentUser.email;

  switchView(isManagement ? "managementView" : "volunteerView");
}

function switchView(viewId) {
  $$(".tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.view === viewId));
  $$(".view").forEach((view) => view.classList.toggle("active", view.id === viewId));
  renderAll();
}

function renderAll() {
  renderShiftList();
  renderMySchedule();
  renderManagementTables();
  if (currentUser?.role === "admin") {
    renderStats();
    renderClockedInList();
    renderOnShiftList();
  }
}

function renderShiftList() {
  if (!$("#shiftList")) return;
  const userDept = currentUser?.department;
  if ($("#volDepartmentHeader")) $("#volDepartmentHeader").textContent = userDept ? `Assigned to: ${userDept}` : "Shift pickup";

  let visibleShifts = shifts;
  if (currentUser?.role === "volunteer" && userDept && userDept !== "All") visibleShifts = shifts.filter((s) => s.department === userDept);

  $("#shiftList").innerHTML = visibleShifts.length ? visibleShifts.map((shift) => {
    const assigned = users.filter((u) => u.shiftIds?.includes(shift.id)).length;
    const remaining = Math.max(shift.capacity - assigned, 0);
    const isSelected = selectedShiftIds.has(shift.id);
    const isFull = remaining === 0 && !isSelected;
    const buttonText = isSelected ? "Selected" : isFull ? "Full" : "Pick up shift";
    return `
      <article class="shift-card ${isSelected ? "selected" : ""} ${isFull ? "full" : ""}">
        <div><p class="eyebrow">${escapeHtml(shift.department)}</p><h3>${escapeHtml(shift.title)}</h3></div>
        <div>
          <div class="shift-meta"><span>${escapeHtml(shift.day)}, ${escapeHtml(shift.time)}</span><span>${shift.hours} hours</span><span>${remaining} spots open</span></div>
        </div>
        <button type="button" data-shift-id="${escapeHtml(shift.id)}" ${isFull ? "disabled" : ""}>${buttonText}</button>
      </article>
    `;
  }).join("") : `<p class="summary">No shifts available.</p>`;

  $$("#shiftList button").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.shiftId;
      selectedShiftIds.has(id) ? selectedShiftIds.delete(id) : selectedShiftIds.add(id);
      renderShiftList();
      const hours = shifts.filter((s) => selectedShiftIds.has(s.id)).reduce((total, s) => total + Number(s.hours), 0);
      if ($("#selectionSummary")) $("#selectionSummary").textContent = selectedShiftIds.size ? `${selectedShiftIds.size} shifts selected (${hours} hours).` : "No shifts selected.";
    });
  });
}

async function saveVolunteerSchedule() {
  if (!currentUser) return;
  currentUser.shiftIds = Array.from(selectedShiftIds);
  
  try {
      if (apiEnabled) {
          applyServerPayload(await apiRequest("update_shifts", { shiftIds: currentUser.shiftIds }));
      } else {
          saveLocalUsers();
      }
      renderMySchedule();
      renderShiftList();
      showDialog(["Your schedule has been successfully updated!"]);
  } catch(error) {
      showDialog([error.message]);
  }
}

function renderMySchedule() {
  if (!$("#myShiftList")) return;
  const assignedShifts = (currentUser?.shiftIds || []).map(id => shifts.find(s => s.id === id)).filter(Boolean);
  const hours = assignedShifts.reduce((total, s) => total + Number(s.hours), 0);

  if ($("#myClockStatus")) {
    $("#myClockStatus").textContent = currentUser?.clockedIn ? "Clocked in" : "Clocked out";
    $("#myClockStatus").style.background = currentUser?.clockedIn ? "#e8f7ee" : "#eef2f6";
    $("#myClockStatus").style.color = currentUser?.clockedIn ? "var(--green)" : "var(--muted)";
  }

  if ($("#myScheduleSummary")) {
    $("#myScheduleSummary").innerHTML = `
      <article class="mini-stat"><span>Shifts</span><strong>${assignedShifts.length}</strong></article>
      <article class="mini-stat"><span>Hours</span><strong>${hours}</strong></article>
    `;
  }

  $("#myShiftList").innerHTML = assignedShifts.length
    ? assignedShifts.map((shift) => `
        <article class="my-shift-card">
          <div><strong>${escapeHtml(shift.title)}</strong><span>${escapeHtml(shift.department)}</span></div>
          <span>${escapeHtml(shift.day)}, ${escapeHtml(shift.time)}</span><span class="badge">${shift.hours} hours</span>
        </article>
      `).join("")
    : `<p class="summary">No shifts saved yet.</p>`;
}

function renderManagementTables() {
  if (!$("#pendingApplicationsBody")) return;
  const pending = users.filter(u => u.status === "pending");
  $("#pendingApplicationsBody").innerHTML = pending.length ? pending.map(u => `
    <tr>
      <td><strong>${escapeHtml(u.name)}</strong><br><span style="font-size:0.8rem">${escapeHtml(u.email)}</span></td>
      <td>${escapeHtml(u.appliedDepartment)}</td><td>${escapeHtml(u.datesAvailable)}</td>
      <td style="font-size:0.8rem">Wed: ${u.wedLoadout ? 'Yes':'No'}<br>Sun: ${u.sunLoadout ? 'Yes':'No'}</td>
      <td>${escapeHtml(u.hotelNeeded || 'No')}</td>
      <td>
        <button class="primary-button" style="padding: 4px 8px; margin-right:4px;" data-action="approve" data-id="${u.id}">Approve</button>
        <button class="quiet-button" style="padding: 4px 8px;" data-action="deny" data-id="${u.id}">Deny</button>
      </td>
    </tr>
  `).join("") : `<tr><td colspan="6" class="summary" style="text-align:center;">No pending applications.</td></tr>`;

  const active = users.filter(u => u.status !== "pending");
  if ($("#rosterManagementBody")) {
    $("#rosterManagementBody").innerHTML = active.map(u => `
      <tr>
        <td><strong>${escapeHtml(u.name)}</strong><br><span style="font-size:0.8rem">${escapeHtml(u.email)}</span></td>
        <td><select data-roster-id="${u.id}" data-field="rank">${ranks.map(r => `<option value="${r}" ${u.rank === r ? 'selected':''}>${r}</option>`).join("")}</select></td>
        <td>
          <select data-roster-id="${u.id}" data-field="department">
            <option value="All" ${u.department === "All" ? 'selected':''}>All Departments</option>
            ${conventionDepartments.map(d => `<option value="${escapeHtml(d)}" ${u.department === d ? 'selected':''}>${escapeHtml(d)}</option>`).join("")}
          </select>
        </td>
        <td><span class="badge ${u.status}">${escapeHtml(u.status).toUpperCase()}</span></td>
        <td><button class="quiet-button" style="padding: 4px 8px;" data-roster-id="${u.id}" data-field="blacklist">${u.blacklisted ? "Un-Blacklist" : "Blacklist"}</button></td>
      </tr>
    `).join("");
  }
}

async function handleApplicationAction(e) {
  const btn = e.target.closest("button");
  if (!btn) return;
  const uid = btn.dataset.id;
  const user = users.find(u => u.id === uid);
  if (!user) return;

  const newStatus = btn.dataset.action === "approve" ? "approved" : "denied";
  const newDept = btn.dataset.action === "approve" ? (user.appliedDepartment || "All") : user.department;

  try {
      if (apiEnabled) {
          applyServerPayload(await apiRequest("update_user", { id: uid, status: newStatus, department: newDept }));
      } else {
          user.status = newStatus;
          user.department = newDept;
          saveLocalUsers();
      }
      renderAll();
  } catch(err) { alert(err.message); }
}

async function handleRosterChange(e) {
  if (e.target.tagName !== "SELECT") return;
  const uid = e.target.dataset.rosterId;
  const field = e.target.dataset.field;
  const val = e.target.value;
  
  try {
      if (apiEnabled) {
          applyServerPayload(await apiRequest("update_user", { id: uid, [field]: val }));
      } else {
          const user = users.find(u => u.id === uid);
          if (user) { user[field] = val; saveLocalUsers(); }
      }
      renderAll();
  } catch(err) { alert(err.message); }
}

async function handleRosterClick(e) {
  const btn = e.target.closest("button");
  if (!btn || btn.dataset.field !== "blacklist") return;
  const uid = btn.dataset.rosterId;
  const user = users.find(u => u.id === uid);
  if (!user) return;

  const newBlacklistStatus = !user.blacklisted;
  
  try {
      if (apiEnabled) {
          applyServerPayload(await apiRequest("update_user", { id: uid, blacklisted: newBlacklistStatus ? 1 : 0 }));
      } else {
          user.blacklisted = newBlacklistStatus;
          if (user.blacklisted) { user.clockedIn = false; user.shiftIds = []; user.status = "denied"; } 
          else { user.status = "approved"; }
          saveLocalUsers();
      }
      renderAll();
  } catch(err) { alert(err.message); }
}

async function updateClockStatus(lookup, clockedIn, messageSelector, adminMode) {
  if (adminMode && currentUser?.role !== "admin") return;
  const term = String(lookup || "").trim().toLowerCase();
  const message = $(messageSelector);
  
  if (!term) { if (message) message.textContent = "Please enter a name or email."; return; }

  try {
    if (apiEnabled) {
      applyServerPayload(await apiRequest("clock", { lookup: term, clockedIn, adminMode }));
    } else {
      const user = users.find(u => u.name.toLowerCase() === term || u.email.toLowerCase() === term);
      if (!user) throw new Error("User not found.");
      if (user.blacklisted || user.status !== "approved") throw new Error("User not approved for clock-in.");
      user.clockedIn = clockedIn;
      saveLocalUsers();
    }
    if (message) message.textContent = `Status updated successfully.`;
    renderAll();
  } catch (err) {
    if (message) message.textContent = err.message;
  }
}

function renderStats() {
  if (!$("#totalVolunteers")) return;
  $("#totalVolunteers").textContent = users.filter(u => u.status === "approved" && u.role === "volunteer").length;
  $("#hotelRequests").textContent = users.filter(u => u.hotelNeeded === "Yes").length;
  $("#clockedInCount").textContent = users.filter(u => u.clockedIn).length;
}

function renderClockedInList() {
  if (!$("#clockedInList")) return;
  const clockedIn = users.filter(u => u.clockedIn);
  $("#clockedInList").innerHTML = clockedIn.length ? clockedIn.map(u => `
    <article class="checked-in-card"><div><strong>${escapeHtml(u.name)}</strong><span>${escapeHtml(u.department || 'No Dept')}</span></div><span class="status-pill">Clocked in</span></article>
  `).join("") : `<p class="summary">No one clocked in.</p>`;
}

function renderOnShiftList() {
  if (!$("#onShiftList")) return;
  $("#onShiftList").innerHTML = shifts.map(shift => {
    const assigned = users.filter(u => u.shiftIds?.includes(shift.id));
    const eligible = users.filter(u => u.status === "approved" && !u.blacklisted && !u.shiftIds?.includes(shift.id) && (u.department === shift.department || u.department === "All"));
    return `
      <article class="admin-list-card">
        <div><strong>${escapeHtml(shift.title)}</strong><span>${escapeHtml(shift.department)}</span></div>
        <div>${assigned.length ? assigned.map(u => `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">${escapeHtml(u.name)}<button type="button" class="quiet-button" style="padding:2px 6px;" data-unassign="${shift.id}" data-uid="${u.id}">Remove</button></div>`).join("") : `<span class="summary">No one assigned</span>`}</div>
        <div style="display:flex; gap:8px; margin-top:8px;">
          <select data-assign-select="${shift.id}" style="flex:1;"><option value="">Assign...</option>${eligible.map(u => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.name)}</option>`).join("")}</select>
          <button type="button" class="primary-button" data-assign="${shift.id}">Assign</button>
        </div>
      </article>
    `;
  }).join("");
}

async function handleOnShiftListClick(e) {
  const assignBtn = e.target.closest("[data-assign]");
  if (assignBtn) {
    const shiftId = assignBtn.dataset.assign;
    const uid = $(`[data-assign-select="${CSS.escape(shiftId)}"]`)?.value;
    if (!uid) return showDialog(["Select a volunteer first."]);
    
    if (apiEnabled) {
        applyServerPayload(await apiRequest("admin_assign_shift", { userId: uid, shiftId: shiftId, assignAction: "assign" }));
    } else {
        const user = users.find(u => u.id === uid);
        if (user) { user.shiftIds.push(shiftId); saveLocalUsers(); }
    }
    renderAll();
  }
  const removeBtn = e.target.closest("[data-unassign]");
  if (removeBtn) {
    const uid = removeBtn.dataset.uid;
    const shiftId = removeBtn.dataset.unassign;
    
    if (apiEnabled) {
        applyServerPayload(await apiRequest("admin_assign_shift", { userId: uid, shiftId: shiftId, assignAction: "remove" }));
    } else {
        const user = users.find(u => u.id === uid);
        if (user) { user.shiftIds = user.shiftIds.filter(id => id !== shiftId); saveLocalUsers(); }
    }
    renderAll();
  }
}

async function createShiftFromAdmin(event) {
  event.preventDefault();
  const payload = {
    department: $("#newShiftDepartment")?.value || "Unassigned",
    title: $("#newShiftTitle")?.value?.trim() || "New Shift",
    day: $("#newShiftDay")?.value || "Thursday",
    time: $("#newShiftTime")?.value?.trim() || "TBD",
    hours: Number($("#newShiftHours")?.value || 4),
    capacity: Number($("#newShiftCapacity")?.value || 2),
    note: $("#newShiftNote")?.value?.trim() || ""
  };

  try {
    if (apiEnabled) {
      applyServerPayload(await apiRequest("create_shift", payload));
    } else {
      shifts.push({ id: `shift-${crypto.randomUUID().slice(0, 8)}`, ...payload });
    }
    event.target.reset();
    populateDepartmentSelects();
    renderAll();
    if ($("#createShiftMessage")) $("#createShiftMessage").textContent = "Shift created.";
  } catch (error) {
    if ($("#createShiftMessage")) $("#createShiftMessage").textContent = error.message;
  }
}

function resetDemo() {
  localStorage.removeItem(userStorageKey);
  localStorage.removeItem(sessionStorageKey);
  location.reload();
}

function showDialog(messages) {
  if (!$("#dialogContent")) return alert(messages.join("\n"));
  $("#dialogContent").innerHTML = `<ul>${messages.map(m => `<li>${escapeHtml(m)}</li>`).join("")}</ul>`;
  $("#alertDialog").showModal ? $("#alertDialog").showModal() : alert(messages.join("\n"));
}

function escapeHtml(value) { return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;"); }
function exportCsv() { }

init();
