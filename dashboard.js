// ITU Coursebook • Student dashboard

import { auth, onAuthStateChanged } from "./firebase.js";
import { db } from "./firestore.js";
import { mountFiles } from "./submissions.js";

import {
    collection,
    doc,
    getDocFromServer,
    getDocsFromServer,
    query,
    where,
    setDoc,
    deleteDoc,
    updateDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

let courses = Object.create(null);
let tasks = [];
let news = [];
let session = null;
let workMessage = "";

const longDate = {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
};

const format = (date, options) =>
    date.toLocaleDateString("en-GB", options);

const timeOf = date => date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit"
});

function current(student) {
    return student &&
        session === student &&
        auth.currentUser?.uid === student.uid;
}

function errorText(error) {
    console.error(error);

    if (error.code === "permission-denied") {
        return "Access denied. Check your enrollment and published Firestore rules.";
    }

    if (error.code === "unavailable") {
        return "Check your connection and try again.";
    }

    return error.code || error.message || "Please try again.";
}

// Retrieve courses from Firestore

async function readCourses(codes) {
    if (!Array.isArray(codes)) {
        throw new Error("enrolledCourses must be an array.");
    }

    const reads = [...new Set(codes)].map(code => {
        if (
            typeof code !== "string" ||
            !code.trim() ||
            code.includes("/")
        ) {
            throw new Error("Invalid course ID in enrolledCourses.");
        }

        return getDocFromServer(doc(db, "courses", code));
    });

    const result = Object.create(null);
    const missing = [];

    for (const record of await Promise.all(reads)) {
        if (!record.exists()) {
            missing.push(record.id);
            continue;
        }

        const data = record.data();

        result[record.id] = {
            name: data.name || record.id,
            instructor: data.instructor || "Instructor to be confirmed",
            description: data.description || "No description available."
        };
    }

    return { result, missing };
}

// Retrieve assignments from Firestore

async function readAssignments(student, codes) {
    if (!codes.length) {
        return { rows: [], invalid: [] };
    }

    const requests = codes.map(code =>
        getDocsFromServer(
            query(
                collection(db, "assignments"),
                where("courseId", "==", code)
            )
        )
    );

    const [completed, ...groups] = await Promise.all([
        student.instructor
            ? { docs: [] }
            : getDocsFromServer(
                collection(db, "users", student.uid, "completed")
            ),
        ...requests
    ]);

    const done = new Set(
        completed.docs.map(record => record.id)
    );

    const rows = [];
    const invalid = [];

    for (const group of groups) {
        for (const record of group.docs) {
            const data = record.data();
            const due = data.due?.toDate?.();

            if (
                !due ||
                !Number.isFinite(due.getTime()) ||
                typeof data.title !== "string" ||
                !data.title.trim()
            ) {
                invalid.push(record.id);
                continue;
            }

            rows.push({
                id: record.id,
                course: data.courseId,
                title: data.title,
                text: data.description || "No instructions provided.",
                due,
                time: timeOf(due),
                done: done.has(record.id),
                saving: false
            });
        }
    }

    rows.sort((a, b) => a.due - b.due);

    return { rows, invalid };
}

// Announcements

const sampleNews = [
    {
        course: "CS150",
        title: "Lab 14 handout is available",
        when: "Sample",
        text: "Review the LMS requirements before starting. Keep your GitHub commit history and use sample accounts for testing."
    },
    {
        course: "CS110",
        title: "Bring your C++ files to the next lab",
        when: "Sample",
        text: "Bring your source code and a small test file so you can demonstrate reading and updating records."
    }
];

// Helper functions

function byId(id) {
    return document.getElementById(id);
}

function make(tag, className, value) {
    const item = document.createElement(tag);

    item.className = className;

    if (value !== undefined) {
        item.textContent = value;
    }

    return item;
}

function icon(name) {
    const ns = "http://www.w3.org/2000/svg";

    const svg = document.createElementNS(ns, "svg");
    const use = document.createElementNS(ns, "use");

    use.setAttribute("href", "#" + name);
    svg.setAttribute("aria-hidden", "true");

    svg.append(use);

    return svg;
}

const dialog = byId("detailsDialog");

let page = "overview";

const titles = {
    overview: "Dashboard",
    courses: "My courses",
    assignments: "Assignments",
    calendar: "Calendar",
    profile: "Profile"
};

// Details popup

function showDetails(code, title, description) {
    byId("detailCode").textContent = code;
    byId("detailTitle").textContent = title;
    byId("detailText").textContent = description;

    byId("detailActions").replaceChildren();

    if (!dialog.open) {
        dialog.showModal();
    }

    dialog.scrollTop = 0;

    byId("closeDialog").focus();
}

byId("closeDialog").onclick = () => dialog.close();

dialog.addEventListener("close", () => {
    if (!dialog.open) {
        byId("detailActions").replaceChildren();
    }
});

// Course details

function showCourse(code) {
    const course = courses[code];

    if (!course) return;

    const matching = tasks.filter(
        task => task.course === code
    );

    const done = matching.filter(
        task => task.done
    ).length;

    showDetails(
        code,
        course.name,
        "Instructor · " + course.instructor +
        "\n\n" + course.description
    );

    const actions = byId("detailActions");

    showTasks(
        actions,
        matching,
        workMessage || "No assignments yet."
    );

    const label = session?.instructor
        ? "Assignments · " + matching.length
        : matching.length
            ? "Assignments · " + done + " of " + matching.length
            : "Assignments";

    actions.prepend(make("h3", "", label));
}

// Assignment details and submission interface

function showTask(task) {
    const student = session;

    if (!current(student)) return;

    showDetails(
        task.course,
        task.title,
        task.text + "\n\nDue " +
        format(task.due, longDate) +
        " at " + task.time
    );

    const button = make(
        "button",
        "primary",
        task.done ? "Mark as pending" : "Mark complete"
    );

    const feedback = make("p", "");

    feedback.setAttribute("role", "status");

    const back = make(
        "button",
        "textBtn",
        "Return to " + task.course
    );

    back.onclick = () => showCourse(task.course);

    const actions = byId("detailActions");

    const personal = make("div", "sf-personal");

    if (!student.instructor) {
        personal.append(
            button,
            feedback,
            make(
                "small",
                "sf-hint",
                "This updates your progress only. Your submitted files stay saved."
            )
        );
    }

    back.classList.add("sf-back");

    const saved = () => {
        if (!current(student)) return;

        task.done = true;
        task.error = "";

        task.render?.();

        refresh();
    };

    // Connect assignment upload functionality

    const files = mountFiles(
        actions,
        task,
        student,
        () => current(student),
        saved
    );

    if (!student.instructor) {
        actions.append(personal);
    }

    actions.append(back);

    if (student.instructor) return files;

    const showState = () => {
        button.disabled = task.saving || !!task.uploading;

        button.textContent = task.saving
            ? "Saving…"
            : task.done
                ? "Mark as pending"
                : "Mark complete";

        feedback.textContent = task.error || "";
    };

    task.render = showState;

    showState();

    button.onclick = async () => {
        if (
            !current(student) ||
            task.saving ||
            task.uploading
        ) return;

        task.saving = true;
        task.error = "";

        showState();

        const ref = doc(
            db,
            "users",
            student.uid,
            "completed",
            task.id
        );

        try {
            if (task.done) {
                await deleteDoc(ref);
            } else {
                await setDoc(ref, {
                    completedAt: serverTimestamp()
                });
            }

            if (!current(student)) return;

            task.done = !task.done;

            if (button.isConnected && dialog.open) {
                dialog.close();
            }

            refresh();

            if (
                dialog.open &&
                byId("detailCode").textContent === task.course &&
                actions.querySelector("h3")
            ) {
                showCourse(task.course);
            }
        } catch (error) {
            if (!current(student)) return;

            task.error = "Could not save. " + errorText(error);

            if (!dialog.open || !button.isConnected) {
                showCourseStatus(task.error);
            }
        } finally {
            task.saving = false;

            if (current(student)) {
                task.render();
            }
        }
    };

    return files;
}

// Assignment rows

function entry(title, subtitle) {
    const button = make("button", "entry");
    const text = make("span", "entryText");

    text.append(
        make("strong", "", title),
        make("small", "", subtitle)
    );

    button.append(text);

    return button;
}

function taskRow(task, showStatus) {
    const overdue =
        task.due.getTime() < Date.now() && !task.done;

    const row = entry(
        task.title,
        task.course + " · " + task.time
    );

    const date = make(
        "span",
        task.course === "CS150"
            ? "dateBox"
            : "dateBox mint"
    );

    date.append(
        make("b", "", task.due.getDate()),
        make(
            "span",
            "",
            format(task.due, {
                month: "short"
            }).toUpperCase()
        )
    );

    row.prepend(date);

    if (session?.instructor) {
        row.append(make("span", "status", "Review"));
    } else if (showStatus) {
        let status = overdue ? "Overdue" : "Pending";

        if (task.done) status = "Completed";

        row.append(
            make(
                "span",
                task.done ? "status finished" : "status",
                status
            )
        );
    }

    row.append(icon("next"));

    row.onclick = () => showTask(task);

    return row;
}

function showTasks(container, records, emptyText) {
    container.replaceChildren();

    for (const task of records) {
        container.append(
            taskRow(task, container.id !== "deadlines")
        );
    }

    if (!records.length) {
        container.append(
            make("p", "empty", emptyText)
        );
    }
}

// Notifications

function markRead() {
    byId("bellButton").classList.remove("unread");
}

function showNews() {
    byId("news").replaceChildren();

    if (news.length === 0) {
        byId("news").append(
            make("p", "empty", "No announcements yet.")
        );
    }

    for (const item of news) {
        const row = entry(
            item.title,
            item.course + " · " +
            courses[item.course].instructor
        );

        const badge = make(
            "span",
            item.course === "CS150"
                ? "noticeBox"
                : "noticeBox mint"
        );

        badge.append(icon("announce"));

        row.prepend(badge);

        row.append(
            make("time", "", item.when),
            icon("next")
        );

        row.onclick = function () {
            markRead();

            showDetails(
                item.course + " · " + item.when,
                item.title,
                item.text
            );
        };

        byId("news").append(row);
    }
}

// Update dashboard statistics

function refresh() {
    updateProgress();

    const pending = tasks.filter(task => !task.done);

    byId("totalCourses").textContent =
        Object.keys(courses).length;

    byId("pending").textContent = pending.length;

    byId("completed").textContent =
        tasks.length - pending.length;

    byId("badge").textContent = pending.length;

    for (const code of Object.keys(courses)) {
        const all = tasks.filter(
            task => task.course === code
        );

        if (session?.instructor) {
            byId("bar-" + code).hidden = true;
            byId("count-" + code).textContent = all.length;

            continue;
        }

        const done = all.filter(
            task => task.done
        ).length;

        byId("count-" + code).textContent = all.length
            ? done + " of " + all.length + " · " +
              Math.round(100 * done / all.length) + "%"
            : workMessage
                ? "—"
                : "None yet";

        byId("bar-" + code).hidden = all.length === 0;
        byId("bar-" + code).max = all.length || 1;
        byId("bar-" + code).value = done;
    }

    const upcoming = pending.filter(
        task => task.due.getTime() >= Date.now()
    );

    showTasks(
        byId("deadlines"),
        upcoming.slice(0, 3),
        workMessage || "No upcoming deadlines."
    );

    let visible = tasks.slice();

    if (byId("filter").value === "done") {
        visible = tasks.filter(task => task.done);
    }

    if (byId("filter").value === "pending") {
        visible = pending;
    }

    const empty = tasks.length
        ? "No assignments match this filter."
        : "No assignments yet.";

    showTasks(
        byId("workList"),
        visible,
        workMessage || empty
    );
}

byId("filter").onchange = refresh;

// Sidebar navigation

function closeMenu() {
    byId("sidebar").classList.remove("open");

    byId("shade").hidden = true;

    byId("openMenu").setAttribute(
        "aria-expanded",
        "false"
    );

    document.querySelector(".workspace").inert = false;
}

byId("openMenu").onclick = function () {
    byId("sidebar").classList.add("open");

    byId("shade").hidden = false;

    this.setAttribute("aria-expanded", "true");

    document.querySelector(".workspace").inert = true;

    byId("closeMenu").focus();
};

byId("closeMenu").onclick =
    byId("shade").onclick = closeMenu;

document.addEventListener("keydown", event => {
    if (
        event.key === "Escape" &&
        !byId("shade").hidden
    ) {
        closeMenu();

        byId("openMenu").focus();
    }
});

window.matchMedia("(max-width: 1030px)")
    .addEventListener("change", closeMenu);

// Switch dashboard pages

function openPage(name) {
    closeMenu();

    page = name;

    const home = name === "overview";

    byId("pageTitle").textContent = titles[name];

    for (
        const button of
        document.querySelectorAll(".menu button")
    ) {
        if (button.dataset.page === name) {
            button.setAttribute("aria-current", "page");
        } else {
            button.removeAttribute("aria-current");
        }
    }

    byId("welcome").hidden = !home;

    byId("overviewGrid").hidden =
        !home && name !== "courses";

    byId("overviewGrid").classList.toggle("full", !home);

    byId("coursePanel")
        .querySelector(".sectionHeading").hidden = !home;

    byId("deadlinePanel").hidden = !home;

    byId("newsPanel").hidden =
        !home || !!session?.instructor;

    byId("workPanel").hidden =
        name !== "assignments" && name !== "calendar";

    byId("workPanel").querySelector("h2").textContent =
        name === "calendar"
            ? "Deadline agenda"
            : session?.instructor
                ? "Review submissions"
                : "Coursework";

    byId("profilePanel").hidden = name !== "profile";

    byId("filter").value = "all";

    refresh();

    window.scrollTo(0, 0);
}

for (
    const link of
    document.querySelectorAll("#dashboard [data-page]")
) {
    link.onclick = () => openPage(link.dataset.page);
}

byId("bellButton").onclick = function () {
    openPage("overview");

    markRead();

    byId("newsPanel").scrollIntoView({
        block: "center"
    });

    byId("news")
        .querySelector("button")
        ?.focus({ preventScroll: true });
};

// Generate course cards

function renderCourses() {
    const grid = byId("courseGrid");
    const shortcuts = byId("shortcutList");

    grid.replaceChildren();
    shortcuts.replaceChildren();

    for (const code of Object.keys(courses)) {
        const course = courses[code];

        const template = byId("courseTemplate");

        const card =
            template.content.firstElementChild.cloneNode(true);

        card.dataset.course = code;

        card.querySelector(".courseCode").textContent = code;

        card.querySelector(".courseName").textContent =
            course.name;

        card.querySelector(".instructor").textContent =
            course.instructor;

        const green = code === "CS110";

        card.querySelector(".cover")
            .classList.add(green ? "cpp" : "ai");

        card.querySelector("b").id = "count-" + code;

        const bar = card.querySelector("progress");

        bar.id = "bar-" + code;

        bar.setAttribute(
            "aria-label",
            code + " assignments completed"
        );

        card.onclick = () => showCourse(code);

        grid.append(card);

        const shortcut = make("button", "", code);

        shortcut.type = "button";
        shortcut.title = course.name;

        shortcut.prepend(
            make("i", green ? "dot mint" : "dot")
        );

        shortcut.onclick = function () {
            closeMenu();
            showCourse(code);
        };

        shortcuts.append(shortcut);
    }

    byId("courseShortcuts").hidden =
        Object.keys(courses).length === 0;
}

function showCourseStatus(text) {
    byId("courseStatus").textContent = text;
    byId("courseStatus").hidden = !text;
}

// Profile management

const profilePanel = byId("profilePanel");
const profileForm = make("form", "");

const nameLabel = make("label", "", "Display name");
const nameInput = make("input", "");

nameInput.id = "studentName";
nameInput.autocomplete = "name";
nameInput.maxLength = 60;
nameInput.required = true;

nameLabel.htmlFor = nameInput.id;

const saveName = make("button", "primary", "Save name");

saveName.type = "submit";

const saveStatus = make("p", "");

saveStatus.setAttribute("role", "status");

const joined = make("p", "");
const enrollment = make("p", "");
const summary = make("p", "");
const overall = make("progress", "");

overall.setAttribute(
    "aria-label",
    "Overall assignment progress"
);

profileForm.append(
    nameLabel,
    nameInput,
    saveStatus,
    saveName
);

profilePanel.append(
    joined,
    enrollment,
    summary,
    overall,
    profileForm
);

function showName(name) {
    const first = name.trim().split(/\s+/)[0];

    const initial = first.charAt(0).toUpperCase();

    byId("firstName").textContent = first
        ? ", " + initial + first.slice(1)
        : "";

    byId("avatar").textContent = initial || "S";
}

profileForm.onsubmit = async event => {
    event.preventDefault();

    const student = session;

    if (
        !current(student) ||
        student.instructor ||
        saveName.disabled
    ) return;

    const displayName = nameInput.value.trim();

    if (!displayName || displayName.length > 60) {
        saveStatus.textContent =
            "Enter a name with 1 to 60 characters.";

        return;
    }

    nameInput.disabled = saveName.disabled = true;

    saveStatus.textContent = "Saving…";

    try {
        await updateDoc(
            doc(db, "users", student.uid),
            { displayName }
        );

        if (!current(student)) return;

        nameInput.value = displayName;

        showName(displayName);

        saveStatus.textContent = "Name saved.";
    } catch (error) {
        if (current(student)) {
            saveStatus.textContent =
                "Could not save. " + errorText(error);
        }
    } finally {
        if (current(student)) {
            nameInput.disabled = saveName.disabled = false;
        }
    }
};

// Assignment progress

function updateProgress() {
    const count = tasks.filter(
        task => task.done
    ).length;

    const total = tasks.length;

    const percent = total
        ? Math.round(100 * count / total)
        : 0;

    overall.hidden = !!session?.instructor || !total;

    overall.max = total || 1;
    overall.value = count;

    summary.textContent = total
        ? "Assignment progress · " + count +
          " of " + total +
          " completed (" + percent + "%)"
        : workMessage || "No assignments yet.";
}

function updateCourseViews() {
    news = session?.instructor
        ? []
        : sampleNews.filter(item => courses[item.course]);

    renderCourses();
    showNews();

    byId("bellButton").classList.toggle(
        "unread",
        news.length > 0
    );

    refresh();
}

// Configure student or instructor dashboard

function setPortal(teacher) {
    const role = teacher ? "Instructor" : "Student";

    const settings = [
        [".school span", role + " portal"],
        ["#profilePanel h2", role + " profile"],
        [
            "#coursePanel h2",
            teacher ? "Courses I teach" : "My courses"
        ]
    ];

    for (const [selector, title] of settings) {
        const target = document.querySelector(selector);

        if (target) {
            target.textContent = title;
        }
    }

    const nav = document.querySelector(".menu");

    if (nav) {
        nav.setAttribute("aria-label", role + " navigation");
    }

    const stats = document.querySelector("#welcome .stats");

    if (stats) stats.hidden = teacher;

    for (const control of [
        profileForm,
        summary,
        byId("badge"),
        byId("filter"),
        byId("bellButton"),
        byId("newsPanel")
    ]) {
        control.hidden = teacher;
    }

    if (teacher) overall.hidden = true;

    document.querySelector(
        "#dashboard .disclaimer"
    ).textContent = teacher
        ? "Instructor portal · Select an assignment to review student files"
        : "Student project for ITU · Sample notices · Unofficial";

    titles.overview = teacher
        ? "Instructor dashboard"
        : "Dashboard";

    titles.courses = teacher
        ? "Courses I teach"
        : "My courses";
}

// Load authenticated user

async function loadStudent(user) {
    const student = user
        ? {
            uid: user.uid,
            instructor: false
        }
        : null;

    session = student;

    setPortal(false);

    if (dialog.open) dialog.close();

    for (const id of [
        "detailTitle",
        "detailCode",
        "detailText",
        "detailActions"
    ]) {
        byId(id).replaceChildren();
    }

    nameInput.value =
        saveStatus.textContent =
        joined.textContent =
        enrollment.textContent = "";

    nameInput.disabled = saveName.disabled = true;

    showName("");

    courses = Object.create(null);
    tasks = [];

    workMessage = user ? "Loading assignments…" : "";

    updateCourseViews();

    openPage("overview");

    showCourseStatus(
        user ? "Loading your courses…" : ""
    );

    if (!user) return;

    byId("today").textContent =
        format(new Date(), longDate);

    const fallback = user.displayName ||
        (user.email || "")
            .split("@")[0]
            .replace(/[._0-9-]+/g, " ")
            .trim();

    showName(fallback);

    let stage = "profile";

    try {
        const snapshot = await getDocFromServer(
            doc(db, "users", student.uid)
        );

        if (!current(student)) return;

        const profile = snapshot.data() || {};

        student.instructor = profile.role === "instructor";

        if (student.instructor) {
            setPortal(true);
            openPage(page);
        }

        nameInput.value =
            profile.displayName || user.displayName || "";

        showName(nameInput.value || fallback);

        nameInput.disabled = saveName.disabled = false;

        const created = profile.createdAt?.toDate?.() ||
            (
                user.metadata?.creationTime
                    ? new Date(user.metadata.creationTime)
                    : null
            );

        joined.textContent = created
            ? "Joined · " + format(created, longDate)
            : "";

        stage = "courses";

        const assigned = student.instructor
            ? profile.teachingCourses
            : profile.enrolledCourses;

        if (assigned != null && !Array.isArray(assigned)) {
            throw new Error(
                "The course list must be an array of course codes."
            );
        }

        const { result, missing } =
            await readCourses(assigned ?? []);

        if (!current(student)) return;

        courses = result;

        const codes = Object.keys(courses);

        enrollment.textContent =
            (student.instructor
                ? "Teaching · "
                : "Enrolled courses · ") +
            (codes.join(", ") || "None");

        const warning = missing.length
            ? "Course document missing · " + missing.join(", ")
            : codes.length
                ? ""
                : student.instructor
                    ? "No courses assigned. Ask the project owner to set teachingCourses."
                    : "You are not enrolled in any courses yet.";

        showCourseStatus(warning);

        updateCourseViews();

        stage = "assignments";

        const { rows, invalid } =
            await readAssignments(student, codes);

        if (!current(student)) return;

        tasks = rows;
        workMessage = "";

        if (invalid.length) {
            workMessage =
                "Check the title and due timestamp for " +
                invalid.join(", ") + ".";

            showCourseStatus(
                [warning, workMessage]
                    .filter(Boolean)
                    .join(" ")
            );
        }
    } catch (error) {
        if (!current(student)) return;

        workMessage =
            "Could not load " + stage + ". " +
            errorText(error);

        showCourseStatus(workMessage);
    }

    refresh();

    if (
        dialog.open &&
        byId("detailActions").querySelector("h3")
    ) {
        showCourse(byId("detailCode").textContent);
    }
}

onAuthStateChanged(auth, loadStudent);