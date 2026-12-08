// Database configuration
const DB_NAME = "TimeTrackerDB";
const DB_VERSION = 2;

// Object store names
const STORE_CONFIG = "config";
const STORE_ENTRIES = "entries";
const STORE_CATEGORIES = "categories";
const backupStores = [STORE_ENTRIES, STORE_CONFIG, STORE_CATEGORIES];

// Default Kategories
const defaultCodes = ["A", "B", "C", "D", "E"];
const legacySpecialCategory = { code: "EA", name: "Spezialfunktionen" };
const transferTargetCodes = ["EA-PICTS", "EA-FBL", "EA-QTEAM"];
const fullTimeLessonOptions = [22, 23, 24, 26];
const resourceDefinitions = [
    { code: "EA-FBL", name: "Fachbereichsleitung", step: 0.01, max: 2 },
    { code: "EA-KLF", name: "Klassenlehrerfunktion", step: 1, lessonsPerUnit: 0.5, unit: "Klassen", singular: "Klasse" },
    { code: "EA-QTEAM", name: "Q-Team", step: 0.1, max: 1 },
    { code: "EA-PICTS", name: "PICTS", step: 1, max: 5 },
    { code: "EA-MODUL", name: "Modulverantwortung", step: 1, lessonsPerUnit: 0.1, unit: "Modulverantwortungen", singular: "Modulverantwortung" },
];
const resourceFields = new Map();
let bookingTransferPreview;
const formatQuantity = new Intl.NumberFormat("de-DE", {
    useGrouping: false,
    maximumFractionDigits: 2,
});

function isCustomCategory({ code }) {
    return typeof code === "string" && code.trim() !== "" &&
        !defaultCodes.includes(code) && code !== legacySpecialCategory.code &&
        !resourceDefinitions.some((resource) => resource.code === code);
}

function activeResources(config) {
    return resourceDefinitions.flatMap((resource) => {
        const setting = config?.resources?.[resource.code];
        if (!setting?.enabled || setting.value <= 0) return [];
        const lessons = setting.value * (resource.lessonsPerUnit ?? 1);
        return [{ ...resource, lessons }];
    });
}

function requestResult(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// IndexedDB instance
let db;
// Current selected date for day view
let currentDate = new Date();
function openDB() {
    return new Promise((res, rej) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            db = req.result;
            if (!db.objectStoreNames.contains(STORE_CONFIG))
                db.createObjectStore(STORE_CONFIG, {
                    keyPath: "id",
                });
            if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
                const es = db.createObjectStore(STORE_ENTRIES, {
                    keyPath: "id",
                    autoIncrement: true,
                });
                es.createIndex("by_date", "date", {
                    unique: false,
                });
            }
            if (!db.objectStoreNames.contains(STORE_CATEGORIES))
                db.createObjectStore(STORE_CATEGORIES, {
                    keyPath: "id",
                    autoIncrement: true,
                });
        };
        req.onsuccess = () => {
            db = req.result;
            res(db);
        };
        req.onerror = () => rej(req.error);
    });
}
function tx(storeName, mode = "readonly") {
    return db.transaction(storeName, mode).objectStore(storeName);
}
// default kategorien anlegen
async function seedCategories() {
    const all = await new Promise(
        (res) =>
            (tx(STORE_CATEGORIES).getAll().onsuccess = (e) =>
                res(e.target.result))
    );
    if (all.length === 0) {
        const defaults = [
            { code: "A", name: "Unterricht" },
            { code: "B", name: "Unterrichtsbezogene Aufgaben" },
            { code: "C", name: "Schulbezogene Aufgaben" },
            { code: "D", name: "Beratung" },
            { code: "E", name: "Personalentwicklung" },
        ];
        const store = tx(STORE_CATEGORIES, "readwrite");
        defaults.forEach((cat) => store.add(cat));
    }
}

// kategorien laden und anzeigen
async function loadCategories(transferMessage) {
    const catList = document.getElementById("cat-list");
    const modalCatSelect = document.getElementById("modal-category");
    const transaction = db.transaction([STORE_CATEGORIES, STORE_CONFIG, STORE_ENTRIES]);
    const [storedCategories, config, entries] = await Promise.all([
        requestResult(transaction.objectStore(STORE_CATEGORIES).getAll()),
        requestResult(transaction.objectStore(STORE_CONFIG).get(1)),
        requestResult(transaction.objectStore(STORE_ENTRIES).getAll()),
    ]);
    const categories = storedCategories.filter(({ code }) => code !== legacySpecialCategory.code);
    const customCategories = categories.filter(isCustomCategory);
    const selected = modalCatSelect.value;
    const temporaryOption = modalCatSelect.querySelector("[data-existing-entry]:checked");
    modalCatSelect.replaceChildren();
    catList.replaceChildren();

    for (const category of customCategories) {
        const li = document.createElement("li");
        li.classList.add("d-flex", "justify-content-between", "align-items-center");
        li.textContent = `${category.code} – ${category.name}`;

        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn btn-sm btn-outline-danger ms-2";
        del.textContent = "Löschen";
        del.setAttribute("aria-label", `Kategorie ${category.code} – ${category.name} löschen`);
        del.addEventListener("click", () => deleteCustomCategory(category));
        li.appendChild(del);
        catList.appendChild(li);
    }

    const active = activeResources(config);
    const allCategories = new Map(categories.map((category) => [category.code, category]));
    for (const resource of active) allCategories.set(resource.code, resource);
    for (const { code, name } of allCategories.values()) {
        modalCatSelect.add(new Option(`${code} ${name}`, code));
    }
    if (!allCategories.has(selected) && temporaryOption) modalCatSelect.add(temporaryOption);
    if (allCategories.has(selected) || temporaryOption) modalCatSelect.value = selected;

    document.getElementById("existing-categories").hidden = customCategories.length === 0;
    populateBookingTransfer(customCategories, entries, active, transferMessage);
}

function populateBookingTransfer(customCategories, entries, active, message) {
    const target = document.getElementById("booking-transfer-target");
    const previousTarget = target.value;
    target.replaceChildren(new Option("Zielfunktion wählen", ""));
    for (const code of transferTargetCodes) {
        const resource = resourceDefinitions.find((definition) => definition.code === code);
        const option = new Option(resource.name, code);
        if (active.some((item) => item.code === code)) option.dataset.active = "";
        target.add(option);
    }
    target.value = previousTarget;
    target.disabled = false;

    const source = document.getElementById("booking-transfer-source");
    source.replaceChildren(new Option("Bisherige Kategorie wählen", ""));
    const transferSources = new Map(customCategories.map(({ code, name }) => [code, `${code} – ${name}`]));
    for (const { category: code } of entries) {
        if (isCustomCategory({ code }) && !transferSources.has(code)) {
            transferSources.set(code, `${code} (aus Buchungen)`);
        }
    }
    for (const [code, label] of transferSources) {
        source.add(new Option(label, code));
    }
    resetBookingTransferSource(message);
}

function resetBookingTransferSource(message) {
    const target = document.getElementById("booking-transfer-target");
    const selectedTarget = target.selectedOptions[0];
    const source = document.getElementById("booking-transfer-source");
    const hasSources = source.options.length > 1;
    const targetActive = selectedTarget.hasAttribute("data-active");
    source.value = "";
    source.disabled = !hasSources || !targetActive;
    document.querySelector("#booking-transfer-form button").disabled = true;
    const status = document.getElementById("booking-transfer-status");
    if (message) status.textContent = message;
    else if (!hasSources) status.textContent = "Für diese Adresse wurden in diesem Browser keine früheren eigenen Kategorien gefunden.";
    else if (!target.value) status.textContent = "Wähle zuerst die Zielfunktion.";
    else if (!targetActive) status.textContent = `Aktiviere «${selectedTarget.textContent}» mit einem Wert grösser als 0 und speichere die Konfiguration.`;
    else status.textContent = "";
    bookingTransferPreview = undefined;
}

function deleteCustomCategory(category) {
    if (!confirm(`Kategorie „${category.name}“ löschen?`)) return;
    const transaction = db.transaction([STORE_CATEGORIES, STORE_ENTRIES], "readwrite");
    const request = transaction.objectStore(STORE_ENTRIES).getAll();
    let hasEntries = false;
    request.onsuccess = () => {
        hasEntries = request.result.some((entry) => entry.category === category.code);
        if (!hasEntries) transaction.objectStore(STORE_CATEGORIES).delete(category.id);
    };
    transaction.oncomplete = () => {
        if (hasEntries) {
            alert("Die Kategorie enthält noch Buchungen. Leere Kategorien können gelöscht werden.");
        } else {
            loadCategories();
        }
    };
    transaction.onabort = () => alert("Die Kategorie konnte nicht gelöscht werden.");
}

function initBookingTransfer() {
    const form = document.getElementById("booking-transfer-form");
    const target = document.getElementById("booking-transfer-target");
    const source = document.getElementById("booking-transfer-source");
    const status = document.getElementById("booking-transfer-status");
    const submit = form.querySelector("button");

    target.addEventListener("change", () => resetBookingTransferSource());
    source.addEventListener("change", async () => {
        bookingTransferPreview = undefined;
        submit.disabled = true;
        const option = source.selectedOptions[0];
        const code = option.value;
        const targetOption = target.selectedOptions[0];
        status.textContent = "";
        if (!code || source.disabled) return;

        try {
            const entries = await requestResult(tx(STORE_ENTRIES).getAll());
            if (source.selectedOptions[0] !== option || target.selectedOptions[0] !== targetOption || source.disabled) return;
            const ids = new Set(entries.filter((entry) => entry.category === code).map(({ id }) => id));
            const count = ids.size;
            status.textContent = count === 0
                ? "Diese Kategorie ist leer."
                : `${count} ${count === 1 ? "Buchung wird" : "Buchungen werden"} in «${targetOption.textContent}» übernommen.`;
            if (count) {
                bookingTransferPreview = {
                    code,
                    name: option.textContent,
                    targetCode: targetOption.value,
                    ids,
                };
                submit.disabled = false;
            }
        } catch {
            status.textContent = "Die Buchungen konnten nicht geladen werden.";
        }
    });

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        const preview = bookingTransferPreview;
        if (!preview || preview.code !== source.value || preview.targetCode !== target.value || source.disabled) return;
        const count = preview.ids.size;
        const targetName = target.selectedOptions[0].textContent;
        if (!confirm(`${count} ${count === 1 ? "Buchung" : "Buchungen"} aus «${preview.name}» in «${targetName}» übernehmen?`)) return;
        target.disabled = true;
        source.disabled = true;
        submit.disabled = true;
        transferBookings(preview);
    });
}

function transferBookings({ code, targetCode, ids }) {
    const transaction = db.transaction([STORE_CONFIG, STORE_ENTRIES], "readwrite");
    const config = transaction.objectStore(STORE_CONFIG).get(1);
    const store = transaction.objectStore(STORE_ENTRIES);
    const entries = store.getAll();
    let message;
    entries.onsuccess = () => {
        const target = activeResources(config.result).find((resource) => resource.code === targetCode);
        const matches = entries.result.filter((entry) => entry.category === code);
        if (!target || !transferTargetCodes.includes(targetCode) || !isCustomCategory({ code }) ||
            matches.length !== ids.size || matches.some(({ id }) => !ids.has(id))) {
            message = "Die Auswahl oder die Buchungen haben sich geändert. Wähle die bisherige Kategorie erneut.";
            return;
        }

        for (const entry of matches) store.put({ ...entry, category: targetCode });
        const count = matches.length;
        message = `${count} ${count === 1 ? "Buchung wurde" : "Buchungen wurden"} in «${target.name}» übernommen.`;
    };
    transaction.oncomplete = () => loadCategories(message);
    transaction.onabort = () => loadCategories("Die Buchungen konnten nicht übernommen werden.");
}

// konfiguration laden
function loadConfig() {
    tx(STORE_CONFIG).get(1).onsuccess = (e) => {
        const c = e.target.result;
        document.getElementById("config-form").reset();
        if (c) {
            document.getElementById("year-hours").value = c.yearHours;
            document.getElementById("employment-rate").value = c.employment;
            document.getElementById("age").value = c.age ?? "";
            document.getElementById("year-start").value = c.start;
            document.getElementById("year-end").value = c.end;
            document.getElementById("full-time-lessons").value = c.fullTimeLessons ?? "";
        }
        for (const [code, field] of resourceFields) {
            field.load(c?.resources?.[code]);
        }
        document.getElementById("resource-error").textContent = "";
        document.getElementById("full-time-lessons").removeAttribute("aria-invalid");
    };
}

// einträge des aktuellen Tages laden
function loadEntries(currentDate) {
    const dateInput = document.getElementById("current-date");
    const entriesList = document.getElementById("entries-list");

    const isoDate = formatDateISO(currentDate);
    const weekdays = ["SO", "MO", "DI", "MI", "DO", "FR", "SA"];
    dateInput.value = isoDate;
    document.getElementById("current-weekday").textContent = `${weekdays[currentDate.getDay()]},`;

    // Use date index to fetch only entries for currentDate, fallback to scan if index missing
    entriesList.innerHTML = "";
    let totalMinutes = 0;

    const store = db
        .transaction(STORE_ENTRIES, "readonly")
        .objectStore(STORE_ENTRIES);
    let fetchPromise;

    if (store.indexNames.contains("by_date")) {
        // Use index if available
        const idx = store.index("by_date");
        const range = IDBKeyRange.only(isoDate);
        fetchPromise = new Promise((res) => {
            idx.getAll(range).onsuccess = (e) => res(e.target.result || []);
        });
    } else {
        // Fallback: scan all entries and filter
        fetchPromise = new Promise((res) => {
            const results = [];
            store.openCursor().onsuccess = (e) => {
                const cursor = e.target.result;
                if (cursor) {
                    if (cursor.value.date === isoDate)
                        results.push(cursor.value);
                    cursor.continue();
                } else {
                    res(results);
                }
            };
        });
    }

    // einträge des aktuellen tages anzeigen
    fetchPromise.then((results) => {
        results.forEach((en) => {
            totalMinutes += en.minutes;
            // Create a table row for each entry
            const tr = document.createElement("tr");

            const tdTime = document.createElement("td");
            tdTime.textContent = `${(en.minutes / 60).toFixed(2)}h`;
            tdTime.classList.add("text-start");
            tr.appendChild(tdTime);

            const tdCat = document.createElement("td");
            tdCat.textContent = en.category;
            tdCat.classList.add("text-start");
            tr.appendChild(tdCat);

            const tdNote = document.createElement("td");
            tdNote.textContent = en.note;
            tdNote.classList.add("text-start");
            tr.appendChild(tdNote);

            const tdEdit = document.createElement("td");
            tdEdit.classList.add("text-end");
            // Edit icon
            const editBtn = document.createElement("i");
            editBtn.className = "bi bi-pencil-square text-primary me-3";
            editBtn.style.cursor = "pointer";
            editBtn.title = "Bearbeiten";
            editBtn.setAttribute("role", "button");
            editBtn.setAttribute("tabindex", "0");
            editBtn.setAttribute("aria-label", "Eintrag bearbeiten");

            const tdDelete = document.createElement("td");
            tdDelete.classList.add("text-end");
            // Delete icon
            const deleteBtn = document.createElement("i");
            deleteBtn.className = "bi bi-trash text-danger";
            deleteBtn.style.cursor = "pointer";
            deleteBtn.title = "Löschen";
            deleteBtn.setAttribute("role", "button");
            deleteBtn.setAttribute("tabindex", "0");
            deleteBtn.setAttribute("aria-label", "Eintrag löschen");

            // Attach handlers
            const openEdit = () => {
                // Populate modal for editing
                document.getElementById("entryModalLabel").textContent =
                    "Eintrag bearbeiten";
                document.getElementById("modal-entry-id").value = en.id;
                document.getElementById("modal-hours").value = Math.floor(
                    en.minutes / 60
                );
                document.getElementById("modal-minutes").value =
                    en.minutes % 60;
                const categorySelect = document.getElementById("modal-category");
                categorySelect.querySelector("[data-existing-entry]")?.remove();
                if (![...categorySelect.options].some((option) => option.value === en.category)) {
                    const category = en.category === legacySpecialCategory.code
                        ? legacySpecialCategory
                        : resourceDefinitions.find(({ code }) => code === en.category);
                    const option = new Option(category ? `${category.name} (inaktiv)` : en.category, en.category);
                    option.dataset.existingEntry = "";
                    categorySelect.add(option);
                }
                categorySelect.value = en.category;
                document.getElementById("modal-note").value = en.note;
                bootstrap.Modal.getOrCreateInstance(
                    document.getElementById("entryModal")
                ).show();
            };
            editBtn.addEventListener("click", openEdit);
            editBtn.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openEdit();
                }
            });

            const deleteEntry = () => {
                if (confirm("Eintrag löschen?")) {
                    tx(STORE_ENTRIES, "readwrite").delete(en.id);
                    loadEntries(currentDate);
                }
            };
            deleteBtn.addEventListener("click", deleteEntry);
            deleteBtn.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    deleteEntry();
                }
            });

            tdEdit.appendChild(editBtn);
            tdDelete.appendChild(deleteBtn);
            tr.appendChild(tdEdit);
            tr.appendChild(tdDelete);

            entriesList.appendChild(tr);
        });
        const total = (totalMinutes / 60).toFixed(2);
        document.querySelector(".total-day").textContent = `${total}h`;
        updatePeriodTotals(currentDate);
    });
}

// Sum entries for week and month of the current date
function updatePeriodTotals(dateObj) {
    const week = getWeekRange(dateObj);
    const month = getMonthRange(dateObj);
    Promise.all([
        getEntriesByDateRange(week.start, week.end),
        getEntriesByDateRange(month.start, month.end),
    ]).then(([weekEntries, monthEntries]) => {
        const weekTotal = minutesToHours(sumMinutes(weekEntries));
        const monthTotal = minutesToHours(sumMinutes(monthEntries));
        document.querySelector(".total-week").textContent = `${weekTotal}h`;
        document.querySelector(".total-month").textContent = `${monthTotal}h`;
    });
}

// Helpers to compute date ranges
function getWeekRange(dateObj) {
    const d = new Date(dateObj);
    const day = d.getDay() || 7; // Monday=1 ... Sunday=7
    const start = new Date(d);
    start.setDate(d.getDate() - (day - 1));
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { start: formatDateISO(start), end: formatDateISO(end) };
}

function getMonthRange(dateObj) {
    const d = new Date(dateObj);
    const start = new Date(d.getFullYear(), d.getMonth(), 1);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return { start: formatDateISO(start), end: formatDateISO(end) };
}

// Fetch entries between two ISO dates inclusive
function getEntriesByDateRange(startISO, endISO) {
    return new Promise((res) => {
        const store = db
            .transaction(STORE_ENTRIES, "readonly")
            .objectStore(STORE_ENTRIES);
        if (store.indexNames.contains("by_date")) {
            const idx = store.index("by_date");
            const range = IDBKeyRange.bound(startISO, endISO);
            idx.getAll(range).onsuccess = (e) =>
                res(e.target.result || []);
        } else {
            const results = [];
            store.openCursor().onsuccess = (e) => {
                const cur = e.target.result;
                if (cur) {
                    if (cur.value.date >= startISO && cur.value.date <= endISO)
                        results.push(cur.value);
                    cur.continue();
                } else {
                    res(results);
                }
            };
        }
    });
}

function sumMinutes(entries) {
    return entries.reduce((sum, it) => sum + it.minutes, 0);
}

function minutesToHours(mins) {
    return (mins / 60).toFixed(2);
}

// statistik rechnen und anzeigen
async function renderOverview() {
    const overviewBody = document.getElementById("overview-body");
    const categoryBody = document.getElementById("cat-overview-body");
    const period = document.getElementById("overview-period");
    overviewBody.replaceChildren();
    categoryBody.replaceChildren();
    const transaction = db.transaction([STORE_CONFIG, STORE_ENTRIES, STORE_CATEGORIES]);
    const [config, allEntries, categories] = await Promise.all([
        requestResult(transaction.objectStore(STORE_CONFIG).get(1)),
        requestResult(transaction.objectStore(STORE_ENTRIES).getAll()),
        requestResult(transaction.objectStore(STORE_CATEGORIES).getAll()),
    ]);
    if (!config) {
        period.textContent = "";
        return;
    }

    const startLocal = new Date(config.start).toLocaleDateString("de-DE");
    const endLocal = new Date(config.end).toLocaleDateString("de-DE");
    const budget = calculateWorkBudget(config);
    period.textContent =
        `Zeitraum: ${startLocal} bis ${endLocal} · Ferientage: ${budget.vacationDays.toFixed(1)} Tage (${budget.vacationHours.toFixed(1)} h)`;

    const minutesByCategory = new Map();
    for (const entry of allEntries) {
        if (entry.date < config.start || entry.date > config.end) continue;
        minutesByCategory.set(entry.category, (minutesByCategory.get(entry.category) ?? 0) + entry.minutes);
    }
    const categoryMinutes = (code) => minutesByCategory.get(code) ?? 0;
    const rows = [
        { name: "A+B", ratio: 0.874, minutes: categoryMinutes("A") + categoryMinutes("B") },
        { name: "C+D+E", ratio: 0.126, minutes: categoryMinutes("C") + categoryMinutes("D") + categoryMinutes("E") },
    ].map((group) => ({ ...group, hours: budget.baseHours * group.ratio }));
    for (const resource of budget.resources) {
        rows.push({ ...resource, minutes: categoryMinutes(resource.code) });
    }

    const displayedMinutes = rows.reduce((sum, row) => sum + row.minutes, 0);
    overviewBody.replaceChildren();
    for (const row of rows) {
        const sollPercent = budget.totalHours ? row.hours / budget.totalHours * 100 : (row.ratio ?? 0) * 100;
        const istPercent = displayedMinutes ? row.minutes / displayedMinutes * 100 : 0;
        appendOverviewRow(overviewBody, [
            row.name, row.hours.toFixed(2), sollPercent.toFixed(1),
            minutesToHours(row.minutes), istPercent.toFixed(1),
        ]);
    }

    categoryBody.replaceChildren();
    const categoryList = new Map(categories.map((category) => [category.code, category]));
    const legacyCode = legacySpecialCategory.code;
    categoryList.delete(legacyCode);
    if (minutesByCategory.has(legacyCode)) categoryList.set(legacyCode, legacySpecialCategory);
    const activeCodes = new Set(budget.resources.map(({ code }) => code));
    for (const resource of resourceDefinitions) {
        if (activeCodes.has(resource.code) || minutesByCategory.has(resource.code)) {
            categoryList.set(resource.code, resource);
        }
    }
    const totalMinutes = [...minutesByCategory.values()].reduce((sum, minutes) => sum + minutes, 0);
    for (const { code, name } of categoryList.values()) {
        const minutes = categoryMinutes(code);
        const percent = totalMinutes ? minutes / totalMinutes * 100 : 0;
        appendOverviewRow(categoryBody, [`${code} - ${name}`, minutesToHours(minutes), percent.toFixed(1)]);
    }
}

function appendOverviewRow(body, values) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
}

// einträge ohne konfiguration löschen
function clearDB() {
    if (
        confirm(
            "Möchtest du wirklich alle Einträge löschen? Deine Einstellungen bleiben erhalten."
        )
    ) {
        const store = tx(STORE_ENTRIES, "readwrite");
        store.clear();
        // Refresh views
        loadCategories();
        renderOverview();
        // If currently in day view, reload entries for the shown date
        const active = document.querySelector("section.active");
        if (active && active.id === "day") {
            // Always reload using currentDate to avoid parsing issues
            loadEntries(currentDate);
        }
    }
}

// datenbank löschen
function resetDB() {
    if (
        confirm(
            "Möchtest du wirklich die gesamte Datenbank löschen? Damit werden alle Einträge und die Einstellungen gelöscht."
        )
    ) {
        // Close any open connections before deletion
        if (db) db.close();
        const deleteRequest = indexedDB.deleteDatabase(DB_NAME);
        deleteRequest.onsuccess = () => {
            // Reload the page to reinitialize
            location.reload();
        };
        deleteRequest.onerror = () => {
            alert("Fehler beim Löschen der Datenbank.");
        };
    }
}

function downloadData(content, type, filename, extension) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    const now = new Date();
    const date = formatDateISO(now).replaceAll("-", "");
    const time = now.toTimeString().slice(0, 8).replaceAll(":", "");
    link.href = url;
    link.download = `${filename}_${date}_${time}.${extension}`;
    link.click();
    URL.revokeObjectURL(url);
}

function isBackupDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value);
    return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function isBackupConfig(config) {
    if (!config || config.id !== 1 ||
        !Number.isFinite(config.yearHours) || config.yearHours < 0 ||
        !Number.isFinite(config.employment) || config.employment < 0 || config.employment > 100 ||
        !Number.isFinite(config.age) || config.age < 0 || config.age > 70 ||
        !isBackupDate(config.start) || !isBackupDate(config.end) || config.start >= config.end) return false;

    if (config.fullTimeLessons != null && !fullTimeLessonOptions.includes(config.fullTimeLessons)) return false;
    if (config.resources !== undefined) {
        if (!config.resources || typeof config.resources !== "object" || Array.isArray(config.resources)) return false;
        for (const [code, setting] of Object.entries(config.resources)) {
            const definition = resourceDefinitions.find((resource) => resource.code === code);
            if (!definition || typeof setting?.enabled !== "boolean" || !Number.isFinite(setting.value) ||
                readResourceValue(String(setting.value), definition) === null) return false;
        }
    }
    if (activeResources(config).length === 0) return true;
    if (!fullTimeLessonOptions.includes(config.fullTimeLessons)) return false;
    const budget = calculateWorkBudget(config);
    return budget.resourceHours - budget.totalHours <= 1e-9;
}

function isBackupData(store, rows) {
    if (!Array.isArray(rows)) return false;
    if (store === STORE_CONFIG) return rows.length === 0 || (rows.length === 1 && isBackupConfig(rows[0]));
    const ids = new Set();
    const codes = new Set();
    for (const row of rows) {
        if (!Number.isSafeInteger(row?.id) || row.id <= 0 || ids.has(row.id)) return false;
        ids.add(row.id);
        if (store === STORE_ENTRIES) {
            if (!isBackupDate(row.date) || !Number.isFinite(row.minutes) ||
                typeof row.category !== "string" || typeof row.note !== "string") return false;
        } else {
            if (typeof row.code !== "string" || !row.code || codes.has(row.code) ||
                typeof row.name !== "string" || !row.name) return false;
            codes.add(row.code);
        }
    }
    return true;
}

function readBackup(content) {
    const backup = JSON.parse(content);
    if (backup?.app !== "EduTimer" || backup.version !== 1 || !backup.data ||
        typeof backup.data !== "object" || Array.isArray(backup.data)) return null;
    const sections = Object.entries(backup.data);
    if (sections.length === 0 || !sections.every(([name, rows]) =>
        backupStores.includes(name) && isBackupData(name, rows)
    )) return null;
    return backup.data;
}

function restoreBackup(data) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(Object.keys(data), "readwrite");
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        for (const [name, rows] of Object.entries(data)) {
            const store = transaction.objectStore(name);
            if (name === STORE_CATEGORIES) {
                const request = store.getAll();
                request.onsuccess = () => {
                    const existingIds = new Map(request.result.map(({ code, id }) => [code, id]));
                    for (const { code, name: label } of rows) {
                        const id = existingIds.get(code);
                        if (id === undefined) store.add({ code, name: label });
                        else store.put({ id, code, name: label });
                    }
                };
            } else {
                store.clear();
                for (const row of rows) store.put(row);
            }
        }
    });
}

function initBackup() {
    const exportForm = document.getElementById("backup-export-form");
    const exportStatus = document.getElementById("backup-export-status");
    exportForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const selected = new FormData(exportForm).getAll("store");
        if (selected.length === 0) {
            exportStatus.textContent = "Wähle mindestens einen Bereich.";
            return;
        }
        try {
            const transaction = db.transaction(selected);
            const sections = await Promise.all(selected.map(async (name) => [
                name, await requestResult(transaction.objectStore(name).getAll()),
            ]));
            if (!sections.every(([name, rows]) => isBackupData(name, rows))) {
                exportStatus.textContent = "Ein ausgewählter Bereich enthält ungültige Daten.";
                return;
            }
            const backup = { app: "EduTimer", version: 1, data: Object.fromEntries(sections) };
            downloadData(JSON.stringify(backup, null, 2), "application/json", "EduTimer_Sicherung", "json");
            exportStatus.textContent = "Die Sicherung wurde erstellt.";
        } catch {
            exportStatus.textContent = "Die Sicherung konnte nicht erstellt werden.";
        }
    });

    const importForm = document.getElementById("backup-import-form");
    const fileInput = document.getElementById("backup-import-input");
    const importStatus = document.getElementById("backup-import-status");
    const restore = importForm.querySelector("button");
    let pending;
    let preview;

    fileInput.addEventListener("change", async () => {
        pending = undefined;
        restore.disabled = true;
        importStatus.textContent = "";
        const [file] = fileInput.files;
        if (!file) return;
        try {
            const data = readBackup(await file.text());
            if (fileInput.files[0] !== file) return;
            if (!data) throw new Error("Invalid backup");
            const parts = [];
            if (data.entries) parts.push(`Buchungen ersetzen (${data.entries.length})`);
            if (data.config) parts.push(data.config.length ? "Konfiguration ersetzen" : "Auf leere Konfiguration zurücksetzen");
            if (data.categories) parts.push(`Kategorien ergänzen oder aktualisieren (${data.categories.length})`);
            preview = parts.join(" · ");
            importStatus.textContent = preview;
            pending = data;
            restore.disabled = false;
        } catch {
            if (fileInput.files[0] === file) importStatus.textContent = "Diese Datei ist keine gültige EduTimer-Sicherung.";
        }
    });

    importForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!pending || restore.disabled || !confirm(`Sicherung wiederherstellen?\n\n${preview}`)) return;
        const data = pending;
        restore.disabled = true;
        fileInput.disabled = true;
        try {
            await restoreBackup(data);
        } catch {
            importStatus.textContent = "Die Wiederherstellung ist fehlgeschlagen. Du kannst es erneut versuchen.";
            restore.disabled = false;
            fileInput.disabled = false;
            return;
        }
        pending = undefined;
        fileInput.value = "";
        fileInput.disabled = false;
        importStatus.textContent = "Die Sicherung wurde wiederhergestellt.";
        if (data.config) loadConfig();
        await loadCategories();
        const view = document.querySelector("section.active")?.id;
        if (view === "day") loadEntries(currentDate);
        if (view === "overview") renderOverview();
    });
}

// csv exportieren
function exportCSV() {
    tx(STORE_ENTRIES).getAll().onsuccess = (e) => {
        const all = e.target.result;
        if (!all.length) return alert("Keine Einträge.");
        const hdr = ["id", "date", "minutes", "category", "note"];
        const rows = all.map((o) =>
            hdr
                .map((h) => `"${(o[h] || "").toString().replace(/"/g, '""')}"`)
                .join(";")
        );
        const csv = [hdr.join(";"), ...rows].join("\r\n");
        downloadData(csv, "text/csv", "EduTimer_Export", "csv");
    };
}

// csv importieren
function importCSV() {
    const file = document.getElementById("import-input").files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        const text = e.target.result;
        const lines = text.split(/\r?\n/);
        const header = lines.shift(); // remove header
        lines.forEach((line) => {
            if (!line.trim()) return;
            const [id, date, minutes, category, note] = line
                .split(";")
                .map((s) => s.replace(/^"|"$/g, "").replace(/""/g, '"'));
            const entry = {
                date,
                minutes: Number(minutes),
                category,
                note,
            };
            tx(STORE_ENTRIES, "readwrite").add(entry);
        });
        // Refresh views
        loadCategories();
        renderOverview();
        const active = document.querySelector("section.active");
        if (active && active.id === "day") {
            loadEntries(currentDate);
        }
        document.getElementById("import-input").value = ""; // reset input
    };
    reader.readAsText(file);
}

function readResourceValue(input, { step, max }) {
    const value = input.trim().replace(",", ".");
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null;
    const [whole, fraction = ""] = value.split(".");
    if (fraction.replace(/0+$/, "").length > 2) return null;
    const hundredths = Number(whole) * 100 + Number(fraction.slice(0, 2).padEnd(2, "0"));
    if (!Number.isSafeInteger(hundredths) || hundredths % Math.round(step * 100) !== 0) return null;
    const amount = hundredths / 100;
    return max === undefined || amount <= max ? amount : null;
}

function initResourceFields() {
    const template = document.getElementById("resource-field-template");
    const container = document.getElementById("resource-fields");
    for (const resource of resourceDefinitions) {
        const { code, name, step, max, lessonsPerUnit, unit, singular } = resource;
        const fragment = template.content.cloneNode(true);
        const [checkbox, slider, number] = fragment.querySelectorAll("input");
        const label = fragment.querySelector("label");
        const help = fragment.querySelector(".form-text");
        checkbox.id = `resource-${code}`;
        label.htmlFor = checkbox.id;
        label.textContent = name;
        slider.id = `${checkbox.id}-slider`;
        slider.step = step;
        number.id = `${checkbox.id}-value`;
        number.inputMode = step === 1 ? "numeric" : "decimal";
        help.id = `${checkbox.id}-help`;
        for (const control of [slider, number]) {
            control.setAttribute("aria-label", `${name} (${unit ?? "Jahreslektionen"}, ${control === slider ? "Schieberegler" : "Zahleneingabe"})`);
            control.setAttribute("aria-describedby", help.id);
        }

        const updateHelp = (value) => {
            const lessons = value * lessonsPerUnit;
            help.textContent = lessonsPerUnit
                ? `${formatQuantity.format(value)} ${value === 1 ? singular : unit} = ${formatQuantity.format(lessons)} ${lessons === 1 ? "Jahreslektion" : "Jahreslektionen"}`
                : `0 bis ${formatQuantity.format(max)} ${max === 1 ? "Jahreslektion" : "Jahreslektionen"}`;
        };
        const updateSlider = (value) => {
            slider.max = max ?? Math.max(10, value);
            slider.value = value;
            updateHelp(value);
        };
        const updateEnabled = () => {
            slider.disabled = number.disabled = !checkbox.checked;
            number.setCustomValidity("");
        };
        const load = (setting) => {
            const value = setting?.value ?? 0;
            checkbox.checked = setting?.enabled ?? false;
            number.value = formatQuantity.format(value);
            updateSlider(value);
            updateEnabled();
        };
        checkbox.addEventListener("change", updateEnabled);
        slider.addEventListener("input", () => {
            const value = slider.valueAsNumber;
            number.value = formatQuantity.format(value);
            number.setCustomValidity("");
            updateHelp(value);
        });
        number.addEventListener("input", () => {
            number.setCustomValidity("");
            const value = readResourceValue(number.value, resource);
            if (value !== null) updateSlider(value);
        });
        load();
        resourceFields.set(code, {
            load,
            read() {
                const value = readResourceValue(number.value, resource);
                if (checkbox.checked && value === null) {
                    const rule = unit
                        ? "Gib eine ganze Anzahl ab 0 ein."
                        : `Gib 0 bis ${formatQuantity.format(max)} in Schritten von ${formatQuantity.format(step)} ein.`;
                    number.setCustomValidity(rule);
                    number.reportValidity();
                    return null;
                }
                return { enabled: checkbox.checked, value: value ?? slider.valueAsNumber };
            },
        });
        container.append(fragment);
    }
}

function initConfig() {
    initResourceFields();
    const fullTimeLessons = document.getElementById("full-time-lessons");
    const resourceError = document.getElementById("resource-error");
    document.getElementById("config-form").addEventListener("input", () => {
        resourceError.textContent = "";
        fullTimeLessons.removeAttribute("aria-invalid");
    });
    document.getElementById("config-form").addEventListener("submit", (e) => {
        e.preventDefault();
        // startdatum kleiner enddatum
        const startValue = document.getElementById("year-start").value;
        const endValue = document.getElementById("year-end").value;
        if (startValue >= endValue) {
            alert("Das Startdatum muss vor dem Enddatum liegen.");
            return;
        }
        const resources = {};
        for (const [code, field] of resourceFields) {
            const setting = field.read();
            if (setting === null) return;
            resources[code] = setting;
        }
        const cfg = {
            id: 1,
            yearHours: +document.getElementById("year-hours").value,
            employment: +document.getElementById("employment-rate").value,
            age: +document.getElementById("age").value,
            start: startValue,
            end: endValue,
            fullTimeLessons: Number(fullTimeLessons.value) || null,
            resources,
        };
        const active = activeResources(cfg);
        if (active.length && !fullTimeLessonOptions.includes(cfg.fullTimeLessons)) {
            resourceError.textContent = "Wähle die Anzahl Pflichtlektionen bei 100 %.";
            fullTimeLessons.setAttribute("aria-invalid", "true");
            fullTimeLessons.focus();
            return;
        }
        const budget = calculateWorkBudget(cfg);
        if (active.length && budget.resourceHours - budget.totalHours > 1e-9) {
            resourceError.textContent = "Die Zusatzressourcen übersteigen dein Arbeitssoll im gewählten Zeitraum.";
            return;
        }
        const transaction = db.transaction(STORE_CONFIG, "readwrite");
        transaction.objectStore(STORE_CONFIG).put(cfg);
        transaction.oncomplete = async () => {
            loadConfig();
            await loadCategories();
            alert("Konfiguration gespeichert");
        };
        transaction.onabort = () => {
            resourceError.textContent = "Die Konfiguration konnte nicht gespeichert werden.";
        };
    });
    loadConfig();
}

function* recurrenceDates(start, end, frequency) {
    const date = new Date(`${start}T00:00:00Z`);
    const lastDate = new Date(`${end}T00:00:00Z`);
    const originalDay = date.getUTCDate();
    const stepDays = { daily: 1, weekly: 7, fortnightly: 14 }[frequency];

    while (date <= lastDate) {
        yield date.toISOString().slice(0, 10);
        if (frequency === "monthly") {
            // Find the last day of the next month, then use the original day if it exists.
            date.setUTCMonth(date.getUTCMonth() + 2, 0);
            date.setUTCDate(Math.min(originalDay, date.getUTCDate()));
        } else {
            date.setUTCDate(date.getUTCDate() + stepDays);
        }
    }
}

function initModal() {
    const modal = document.getElementById("entryModal");
    const form = document.getElementById("modal-entry-form");
    const entryId = document.getElementById("modal-entry-id");
    const repeat = document.getElementById("modal-repeat");
    const repeatSettings = document.getElementById("modal-repeat-settings");
    const repeatFields = document.getElementById("modal-repeat-fields");
    const repeatEnd = document.getElementById("modal-repeat-end");
    const frequency = document.getElementById("modal-repeat-frequency");
    const saveButton = document.getElementById("save-entry-btn");
    const timeError = document.getElementById("modal-time-error");
    const saveError = document.getElementById("modal-save-error");

    const updateRepeatFields = () => {
        repeatFields.hidden = repeatFields.disabled = !repeat.checked;
    };
    repeat.addEventListener("change", updateRepeatFields);
    modal.addEventListener("show.bs.modal", (event) => {
        if (event.relatedTarget?.id === "new-entry-btn") {
            document.getElementById("entryModalLabel").textContent = "Neuer Eintrag";
            document.getElementById("modal-category").querySelector("[data-existing-entry]")?.remove();
            form.reset();
            entryId.value = "";
        }
        repeatSettings.classList.toggle("d-none", entryId.value !== "");
        repeat.checked = false;
        repeatEnd.min = formatDateISO(currentDate);
        updateRepeatFields();
        timeError.textContent = "";
        saveError.textContent = "";
    });
    modal.addEventListener("hide.bs.modal", (event) => {
        if (saveButton.disabled) event.preventDefault();
    });

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (saveButton.disabled) return;
        timeError.textContent = "";
        saveError.textContent = "";
        const id = entryId.value;
        const mins =
            Number(document.getElementById("modal-hours").value) * 60 +
            Number(document.getElementById("modal-minutes").value);
        if (mins <= 0) {
            timeError.textContent = "Bitte Stunden oder Minuten angeben.";
            return;
        }
        const entry = {
            date: formatDateISO(currentDate),
            minutes: mins,
            category: document.getElementById("modal-category").value,
            note: document.getElementById("modal-note").value.trim(),
        };
        saveButton.disabled = true;
        saveButton.textContent = "Speichert …";
        const finishSaving = () => {
            saveButton.disabled = false;
            saveButton.textContent = "Speichern";
        };

        const transaction = db.transaction(STORE_ENTRIES, "readwrite");
        const store = transaction.objectStore(STORE_ENTRIES);
        transaction.oncomplete = () => {
            finishSaving();
            bootstrap.Modal.getInstance(modal).hide();
            loadEntries(currentDate);
        };
        transaction.onabort = () => {
            finishSaving();
            saveError.textContent = "Die Buchungen konnten nicht gespeichert werden.";
        };

        if (id) {
            store.put({ ...entry, id: Number(id) });
        } else if (repeat.checked) {
            const dates = recurrenceDates(entry.date, repeatEnd.value, frequency.value);
            const addNext = () => {
                const next = dates.next();
                if (!next.done) store.add({ ...entry, date: next.value }).onsuccess = addNext;
            };
            addNext();
        } else {
            store.add(entry);
        }
    });
}

function initNavigation() {
    document.querySelectorAll("nav button").forEach((b) => {
        b.onclick = () => {
            document
                .querySelectorAll("section")
                .forEach((s) => s.classList.remove("active"));
            document.getElementById(b.dataset.target).classList.add("active");
            if (b.dataset.target === "day") loadEntries(currentDate);
            if (b.dataset.target === "overview") renderOverview();
            if (b.dataset.target === "config") loadCategories();
        };
    });
    document.querySelector('nav button[data-target="day"]').click();
}

// Helper: format Date object to 'YYYY-MM-DD'
function formatDateISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function calculateWorkBudget(config) {
    const start = new Date(config.start);
    const end = new Date(config.end);
    const days = Math.floor((end - start) / (1000 * 60 * 60 * 24)) + 1;
    const yearFraction = days / 365;
    const employment = config.employment / 100;
    const annualVacationDays = config.age < 50 ? 25 : config.age < 60 ? 27 : 30;
    const vacationDays = annualVacationDays * yearFraction;
    const vacationHours = vacationDays * 8.4 * employment;
    const fullTimeHours = (config.yearHours - annualVacationDays * 8.4) * yearFraction;
    const totalHours = fullTimeHours * employment;
    const resources = activeResources(config).map((resource) => ({
        ...resource,
        hours: fullTimeHours / config.fullTimeLessons * resource.lessons,
    }));
    const resourceHours = resources.reduce((sum, resource) => sum + resource.hours, 0);
    const remaining = totalHours - resourceHours;
    return {
        vacationDays, vacationHours, totalHours, resources, resourceHours,
        baseHours: Math.abs(remaining) < 1e-9 ? 0 : remaining,
    };
}

function initAppOpenTracking() {
    const displayMode =
        window.matchMedia("(display-mode: standalone)").matches ||
        navigator.standalone === true
            ? "standalone"
            : "browser";
    let wasBackgrounded = document.visibilityState === "hidden";

    const trackAppOpen = (openReason) => {
        if (typeof window.gtag !== "function") return;
        window.gtag("event", "app_open", {
            display_mode: displayMode,
            open_reason: openReason,
        });
    };

    const trackForegroundReturn = () => {
        if (!wasBackgrounded) return;
        wasBackgrounded = false;
        trackAppOpen("foreground");
    };

    trackAppOpen("initial_load");

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
            wasBackgrounded = true;
            return;
        }
        trackForegroundReturn();
    });
    window.addEventListener("pagehide", () => {
        wasBackgrounded = true;
    });
    window.addEventListener("pageshow", trackForegroundReturn);
}

function showReleaseNotes() {
    if (typeof bootstrap === "undefined") return;
    const storageKey = "edutimer.releaseNotes";
    const release = "2026-12-zusatzressourcen";
    try {
        if (localStorage.getItem(storageKey) === release) return;
    } catch {
        // Show the notes even when the browser blocks local storage.
    }

    const dialog = document.getElementById("release-notes-modal");
    dialog.addEventListener("hidden.bs.modal", () => {
        try {
            localStorage.setItem(storageKey, release);
        } catch {
            // A browser with blocked local storage cannot remember dismissal.
        }
    }, { once: true });
    bootstrap.Modal.getOrCreateInstance(dialog).show();
}

// --- DOMContentLoaded ---
document.addEventListener("DOMContentLoaded", () => {
    initAppOpenTracking();

    (async () => {
        await openDB();
        await seedCategories();
        initBookingTransfer();
        await loadCategories();
        initConfig();
        initModal();
        initNavigation();
        initBackup();

        // Export CSV
        document
            .getElementById("export-btn")
            .addEventListener("click", exportCSV);

        // Import CSV
        document
            .getElementById("import-input")
            .addEventListener("change", () => {
                importCSV();
                alert("CSV wurde erfogreich importiert.");
            });
        
        // Clear DB
        document
            .getElementById("clear-entries-btn")
            .addEventListener("click", clearDB);
        
        // Reset DB
        document
            .getElementById("reset-db-btn")
            .addEventListener("click", resetDB);
        
        // Datepicker 
        document
            .getElementById("current-date")
            .addEventListener("change", (event) => {
                if (event.target.value) {
                    currentDate = new Date(`${event.target.value}T00:00:00`);
                    loadEntries(currentDate);
                }
            });

        // Next Day
        document.getElementById("prev-day").onclick = () => {
            currentDate.setDate(currentDate.getDate() - 1);
            loadEntries(currentDate);
        };

        // Previous Day
        document.getElementById("next-day").onclick = () => {
            currentDate.setDate(currentDate.getDate() + 1);
            loadEntries(currentDate);
        };

        showReleaseNotes();
    })();

    // Register Service Worker for offline caching
    if ("serviceWorker" in navigator) {
        navigator.serviceWorker
            .register("sw.js")
            .catch((err) => console.error("SW registration failed", err));
    }

    var tooltipTriggerList = [].slice.call(
        document.querySelectorAll('[data-bs-toggle="tooltip"]')
    );
    tooltipTriggerList.forEach(function (el) {
        new bootstrap.Tooltip(el, { html: true });
    });
});
