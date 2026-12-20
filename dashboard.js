// ITU Coursebook — student dashboard. Your existing app.js handles sign-in and logout.
import { auth, onAuthStateChanged } from "./firebase.js";

// 1. Example records. The dates are relative to the day you open the demo.
// Changes to completion status last only until logout or refresh.
const courses = {
    CS150: { name: "ICT & Artificial Intelligence", instructor: "Sarfraz Raza",
        about: "Explore how web applications and AI tools support everyday tasks." },
    CS110: { name: "Programming Fundamentals", instructor: "Asim Ali",
        about: "Learn programming fundamentals using C++." }
};

const today = new Date();
function day(offset) {
    return new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
}
function format(date, options) {
    return date.toLocaleDateString("en-GB", options);
}
const longDate = { weekday: "long", day: "numeric", month: "long", year: "numeric" };
const shortDate = { day: "numeric", month: "short" };

const tasks = [
    { course: "CS150", title: "Lab 14 · ITU LMS", due: day(2), time: "11:59 PM",
      text: "Build a student learning management system for ITU. Include login, courses and assignment tracking." },
    { course: "CS110", title: "File handling in C++", due: day(4), time: "5:00 PM",
      text: "Implement a student management system using file handling. Test it with sample records." },
    { course: "CS150", title: "AI ethics reflection", due: day(6), time: "11:59 PM",
      text: "Describe a classroom use of AI and explain how you would protect student privacy." },
    { course: "CS110", title: "Pointers and arrays", due: day(-2), time: "5:00 PM",
      text: "Write a function that finds the maximum value in a dynamically allocated array." },
    { course: "CS150", title: "Web design basics", due: day(-4), time: "11:59 PM",
      text: "Create a responsive page using HTML and CSS. Test it on two screen sizes." }
];

const news = [
    { course: "CS150", title: "Lab 14 handout is available", when: "Today",
      text: "Review the LMS requirements before starting. Keep your GitHub commit history and use sample accounts for testing." },
    { course: "CS110", title: "Bring your C++ files to the next lab", when: "Yesterday",
      text: "Bring your source code and a small test file so you can demonstrate reading and updating records." }
];

// 2. These helpers fill text into HTML without treating data as markup.
function byId(id) {
    return document.getElementById(id);
}
function make(tag, className, value) {
    const item = document.createElement(tag);
    item.className = className;
    if (value !== undefined) item.textContent = value;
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
const titles = { overview: "Dashboard", courses: "My courses",
    assignments: "Assignments", calendar: "Calendar", profile: "Profile" };

// 3. Use a single dialog for courses, assignments and announcements.
function showDetails(code, title, description) {
    byId("detailCode").textContent = code;
    byId("detailTitle").textContent = title;
    byId("detailText").textContent = description;
    byId("detailActions").replaceChildren();
    if (!dialog.open) dialog.showModal();
    byId("closeDialog").focus();
}
byId("closeDialog").onclick = () => dialog.close();
function showCourse(code) {
    const course = courses[code];
    showDetails(code, course.name, "Instructor · " + course.instructor + "\n\n" + course.about);
    byId("detailActions").append(make("h3", "", "Assignments"));
    for (const task of tasks) {
        if (task.course === code) byId("detailActions").append(taskRow(task, true));
    }
}
function showTask(task) {
    showDetails(task.course, task.title, task.text + "\n\nDue " +
        format(task.due, longDate) + " at " + task.time + "\nSample coursework · Resets on refresh");
    const button = make("button", "primary", task.done ? "Mark as pending" : "Mark complete");
    button.onclick = function () {
        task.done = !task.done;
        dialog.close();
        refresh();
    };
    byId("detailActions").append(button);
}

// 4. Each assignment gets a date, title, course code and time.
function entry(title, subtitle) {
    const button = make("button", "entry");
    const text = make("span", "entryText");
    text.append(make("strong", "", title), make("small", "", subtitle));
    button.append(text);
    return button;
}
function taskRow(task, showStatus) {
    const overdue = task.due < day(0) && !task.done;
    const row = entry(task.title, task.course + " · " + task.time);
    const date = make("span", task.course === "CS150" ? "dateBox" : "dateBox mint");
    date.append(make("b", "", task.due.getDate()),
        make("span", "", format(task.due, { month: "short" }).toUpperCase()));
    row.prepend(date);
    if (showStatus) {
        let status = overdue ? "Overdue" : "Pending";
        if (task.done) status = "Completed";
        row.append(make("span", task.done ? "status finished" : "status", status));
    }
    row.append(icon("next"));
    row.onclick = () => showTask(task);
    return row;
}
function showTasks(container, records, emptyText) {
    container.replaceChildren();
    for (const task of records) container.append(taskRow(task, container.id !== "deadlines"));
    if (!records.length) container.append(make("p", "empty", emptyText));
}
function markRead() {
    byId("bellButton").classList.remove("unread");
}
function showNews() {
    byId("news").replaceChildren();
    for (const item of news) {
        const row = entry(item.title, item.course + " · " + courses[item.course].instructor);
        const badge = make("span", item.course === "CS150" ? "noticeBox" : "noticeBox mint");
        badge.append(icon("announce"));
        row.prepend(badge);
        row.append(make("time", "", item.when), icon("next"));
        row.onclick = function () {
            markRead();
            showDetails(item.course + " · " + item.when, item.title, item.text);
        };
        byId("news").append(row);
    }
}

// 5. Derive every counter and progress bar from the same assignment records.
function refresh() {
    const pending = tasks.filter(task => !task.done);
    byId("totalCourses").textContent = Object.keys(courses).length;
    byId("pending").textContent = pending.length;
    byId("completed").textContent = tasks.length - pending.length;
    byId("badge").textContent = pending.length;

    for (const code of Object.keys(courses)) {
        const all = tasks.filter(task => task.course === code);
        const done = all.filter(task => task.done).length;
        byId("count-" + code).textContent = done + " of " + all.length;
        byId("bar-" + code).max = all.length || 1;
        byId("bar-" + code).value = done;
    }
    const upcoming = pending.filter(task => task.due >= day(0)).sort((a,b) => a.due - b.due);
    showTasks(byId("deadlines"), upcoming.slice(0, 3), "You're up to date. No upcoming deadlines.");

    let visible = tasks.slice();
    if (byId("filter").value === "done") visible = tasks.filter(task => task.done);
    if (byId("filter").value === "pending") visible = pending;
    if (page === "calendar") visible.sort((a,b) => a.due - b.due);
    showTasks(byId("workList"), visible, "No assignments match this filter.");
}
byId("filter").onchange = refresh;

// 6. Show one part of the dashboard at a time.
function closeMenu() {
    byId("sidebar").classList.remove("open");
    byId("shade").hidden = true;
    byId("openMenu").setAttribute("aria-expanded", "false");
    document.querySelector(".workspace").inert = false;
}
byId("openMenu").onclick = function () {
    byId("sidebar").classList.add("open");
    byId("shade").hidden = false;
    this.setAttribute("aria-expanded", "true");
    document.querySelector(".workspace").inert = true;
    byId("closeMenu").focus();
};
byId("closeMenu").onclick = byId("shade").onclick = closeMenu;
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !byId("shade").hidden) {
        closeMenu();
        byId("openMenu").focus();
    }
});
window.matchMedia("(max-width: 1030px)").addEventListener("change", closeMenu);

function openPage(name) {
    closeMenu();
    page = name;
    const home = name === "overview";
    byId("pageTitle").textContent = titles[name];
    for (const button of document.querySelectorAll(".menu button")) {
        if (button.dataset.page === name) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
    }
    byId("welcome").hidden = !home;
    byId("overviewGrid").hidden = !home && name !== "courses";
    byId("overviewGrid").classList.toggle("full", !home);
    byId("coursePanel").querySelector(".sectionHeading").hidden = !home;
    byId("deadlinePanel").hidden = !home;
    byId("newsPanel").hidden = !home;
    byId("workPanel").hidden = name !== "assignments" && name !== "calendar";
    byId("workPanel").querySelector("h2").textContent =
        name === "calendar" ? "Deadline agenda" : "Coursework";
    byId("profilePanel").hidden = name !== "profile";
    byId("filter").value = "all";
    refresh();
    window.scrollTo(0, 0);
}
for (const link of document.querySelectorAll("#dashboard [data-page]")) {
    link.onclick = () => openPage(link.dataset.page);
}
for (const link of document.querySelectorAll("#dashboard [data-course]")) {
    link.onclick = function () {
        closeMenu();
        showCourse(link.dataset.course);
    };
}
byId("bellButton").onclick = function () {
    openPage("overview");
    markRead();
    byId("newsPanel").scrollIntoView({block: "center"});
    byId("news").querySelector("button").focus({preventScroll: true});
};

// 7. Show the current account's name. Never request or store its password here.
function loadStudent(user) {
    closeMenu();
    if (dialog.open) dialog.close();
    for (const task of tasks) task.done = task.due < day(0);
    byId("firstName").textContent = "";
    byId("avatar").textContent = "S";
    if (!user) return;
    const name = user.displayName || (user.email || "").split("@")[0].replace(/[._0-9-]+/g, " ").trim();
    const first = name.trim().split(" ")[0];
    if (first && first.length <= 20) {
        byId("firstName").textContent = ", " + first[0].toUpperCase() + first.slice(1);
        byId("avatar").textContent = first[0].toUpperCase();
    }
    byId("today").textContent = format(today, longDate);
    byId("bellButton").classList.add("unread");
    showNews();
    openPage("overview");
}
onAuthStateChanged(auth, loadStudent);
