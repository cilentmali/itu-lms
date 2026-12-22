// ITU Coursebook • Assignment file submissions

import { auth } from "./firebase.js";
import { db } from "./firestore.js";

import {
    Bytes,
    collection,
    doc,
    getDocFromServer,
    getDocsFromServer,
    query,
    runTransaction,
    serverTimestamp,
    where
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

// Automatically load submission CSS

const sheet = document.createElement("link");

sheet.rel = "stylesheet";

sheet.href = new URL(
    "./submissions.css",
    import.meta.url
).href;

document.head.append(sheet);

// File limits

const LIMIT = 4 * 1024 * 1024;

const PART = 850000;

const ACCEPT =
    ".pdf,.docx,.pptx,.xlsx,.zip,.png,.jpg,.jpeg,.txt,.md,.csv,.c,.cpp,.h,.hpp,.java,.py,.html,.css,.js,.json,.sql";

const TEXT =
    /[.](txt|md|csv|c|cpp|h|hpp|java|py|html|css|js|json|sql)$/i;

const IMAGE = /[.](png|jpe?g)$/i;

const IN_FLIGHT = new Map();

// Create HTML elements

function el(tag, cls, text) {
    const item = document.createElement(tag);

    item.className = cls;

    if (text !== undefined) {
        item.textContent = text;
    }

    return item;
}

function button(text, cls, handler) {
    const b = el("button", cls, text);

    b.type = "button";
    b.onclick = handler;

    return b;
}

function message(text = "") {
    const p = el("p", "sf-message", text);

    p.setAttribute("role", "status");

    return p;
}

// Error handling

function describe(err) {
    if (err.code === "permission-denied") {
        return "Access denied. Check the published rules, role and assigned courses.";
    }

    if (err.code === "unavailable") {
        return "Connection lost. Reconnect and try again.";
    }

    if (err.code === "resource-exhausted") {
        return "The project has reached a Firestore limit.";
    }

    return err.message || "Try again.";
}

// Convert bytes into readable sizes

function sizes(n) {
    if (n < 1024) {
        return n + " B";
    }

    return n < 1048576
        ? (n / 1024).toFixed(1) + " KiB"
        : (n / 1048576).toFixed(2) + " MiB";
}

// Validate file names

function fileName(original) {
    const name = original.trim()
        .replace(/[^a-zA-Z0-9_ .()+-]/g, "_")
        .replace(/^[. +()-]+/, "_");

    const ext = name.slice(
        name.lastIndexOf(".")
    ).toLowerCase();

    if (!ACCEPT.split(",").includes(ext)) {
        throw new Error(
            "Unsupported file type. Check the accepted formats."
        );
    }

    if (name.length > 120) {
        throw new Error(
            "Shorten the file name to 120 characters."
        );
    }

    return name;
}

// Firestore submission document reference

function refFor(task, uid, index) {
    const path = [
        "assignments",
        task.id,
        "submissions",
        uid
    ];

    if (index !== undefined) {
        path.push("parts", String(index));
    }

    return doc(db, ...path);
}

// Validate selected files

function validate(files) {
    if (!files.length || files.length > 5) {
        throw new Error(
            "Choose between 1 and 5 files."
        );
    }

    const manifest = files.map(file => ({
        name: fileName(file.name),
        size: file.size
    }));

    if (
        manifest.some(
            f => !Number.isInteger(f.size) || f.size <= 0
        )
    ) {
        throw new Error("Remove any empty files.");
    }

    if (
        new Set(
            manifest.map(f => f.name.toLowerCase())
        ).size !== files.length
    ) {
        throw new Error(
            "Use a different name for each file."
        );
    }

    const size = manifest.reduce(
        (sum, f) => sum + f.size,
        0
    );

    if (size > LIMIT) {
        throw new Error(
            "Files exceed 4 MiB in total. Choose smaller files."
        );
    }

    return {
        files: manifest,
        size
    };
}

// Upload files to Firestore

async function submit(
    task,
    session,
    files,
    old,
    current
) {
    const meta = validate(files);

    const user = auth.currentUser;

    if (
        !current() ||
        !user?.email ||
        user.uid !== session.uid
    ) {
        throw new Error("Please sign in again.");
    }

    const bytes = new Uint8Array(
        await new Blob(files).arrayBuffer()
    );

    if (bytes.length !== meta.size) {
        throw new Error(
            "File read failed. Choose the files again."
        );
    }

    // Divide files into smaller Firestore documents

    const parts = [];

    for (let i = 0; i < bytes.length; i += PART) {
        parts.push(
            Bytes.fromUint8Array(
                bytes.subarray(i, i + PART)
            )
        );
    }

    const head = refFor(task, session.uid);

    const completed = doc(
        db,
        "users",
        session.uid,
        "completed",
        task.id
    );

    // Save everything in one transaction

    await runTransaction(db, async tx => {
        if (!current()) {
            throw new Error("Your session changed.");
        }

        const prev = (await tx.get(head)).data();

        const done = await tx.get(completed);

        if (!current()) {
            throw new Error("Your session changed.");
        }

        if (
            prev
                ? !old ||
                  !prev.submittedAt.isEqual(old.submittedAt)
                : old
        ) {
            throw new Error(
                "A newer submission exists. Reopen the assignment before replacing it."
            );
        }

        // Save submission information

        tx.set(head, {
            ...meta,
            courseId: task.course,
            email: user.email,
            submittedAt: serverTimestamp()
        });

        // Save actual file contents

        parts.forEach((payload, i) => {
            tx.set(
                refFor(task, session.uid, i),
                {
                    payload,
                    submittedAt: serverTimestamp()
                }
            );
        });

        // Remove unnecessary old file parts

        for (
            let i = parts.length;
            i < Math.ceil((prev?.size || 0) / PART);
            i++
        ) {
            tx.delete(
                refFor(task, session.uid, i)
            );
        }

        // Automatically mark assignment complete

        if (!done.exists()) {
            tx.set(completed, {
                completedAt: serverTimestamp()
            });
        }
    });
}

// Retrieve submitted files

async function readFile(
    task,
    row,
    index,
    active
) {
    const file = row.files[index];

    const start = row.files
        .slice(0, index)
        .reduce((n, f) => n + f.size, 0);

    const end = start + file.size;

    if (
        !(
            file.size > 0 &&
            end <= row.size &&
            row.size <= LIMIT
        )
    ) {
        throw new Error("Invalid file size.");
    }

    const out = new Uint8Array(file.size);

    let written = 0;

    for (
        let i = Math.floor(start / PART);
        i * PART < end;
        i++
    ) {
        if (!active()) {
            throw new Error("Assignment closed.");
        }

        const part = (
            await getDocFromServer(
                refFor(task, row.uid, i)
            )
        ).data();

        if (
            !part?.submittedAt?.isEqual(row.submittedAt)
        ) {
            throw new Error(
                "The submission changed. Refresh the assignment."
            );
        }

        const bytes = part.payload.toUint8Array();

        if (
            bytes.length !==
            Math.min(PART, row.size - i * PART)
        ) {
            throw new Error("Incomplete submission.");
        }

        const piece = bytes.subarray(
            Math.max(0, start - i * PART),
            Math.min(PART, end - i * PART)
        );

        out.set(piece, written);

        written += piece.length;
    }

    if (written !== file.size) {
        throw new Error("Incomplete file.");
    }

    return out;
}

// Download submitted files

function download(file, bytes) {
    const url = URL.createObjectURL(
        new Blob(
            [bytes],
            { type: "application/octet-stream" }
        )
    );

    const a = document.createElement("a");

    a.href = url;

    a.download =
        fileName(file.name) +
        (
            /[.](js|html|py)$/i.test(file.name)
                ? ".txt"
                : ""
        );

    document.body.append(a);

    a.click();

    a.remove();

    setTimeout(
        () => URL.revokeObjectURL(url),
        30000
    );
}

// Preview source code and images

function preview(box, file, bytes) {
    if (TEXT.test(file.name)) {
        const limit = 80000;

        const text = new TextDecoder().decode(
            bytes.subarray(0, limit)
        );

        const pre = el(
            "pre",
            "sf-code",
            text + (
                bytes.length > limit
                    ? "\n… Download for the full file."
                    : ""
            )
        );

        pre.tabIndex = 0;

        box.append(pre);
    } else if (IMAGE.test(file.name)) {
        const png = /[.]png$/i.test(file.name);

        const magic = png
            ? [137, 80, 78, 71, 13, 10, 26, 10]
            : [255, 216, 255];

        if (!magic.every((n, i) => bytes[i] === n)) {
            throw new Error("Invalid image.");
        }

        const img = el("img", "sf-image");

        img.alt = file.name;

        const url = URL.createObjectURL(
            new Blob(
                [bytes],
                {
                    type: png
                        ? "image/png"
                        : "image/jpeg"
                }
            )
        );

        img.onload = img.onerror =
            () => URL.revokeObjectURL(url);

        img.src = url;

        box.append(img);
    }
}

// Display individual attachment

function attachment(
    task,
    row,
    file,
    index,
    active
) {
    const holder = el("div", "sf-file");

    const line = el("div", "sf-line");

    const title = el("div", "sf-name");

    title.append(
        el("strong", "", file.name),
        el("small", "", sizes(file.size))
    );

    line.append(title);

    const box = el("div", "sf-view");

    const feedback = message();

    let busy = false;

    async function open(view) {
        if (busy || !active()) return;

        if (view && box.childElementCount) {
            box.replaceChildren();

            viewButton.textContent = "Preview";

            return;
        }

        busy = true;

        feedback.textContent = "Opening file…";

        try {
            const bytes = await readFile(
                task,
                row,
                index,
                active
            );

            if (!active()) return;

            if (view) {
                preview(box, file, bytes);

                viewButton.textContent = "Close";
            } else {
                download(file, bytes);
            }

            feedback.textContent = "";
        } catch (err) {
            if (active()) {
                feedback.textContent = describe(err);
            }
        } finally {
            busy = false;
        }
    }

    const viewButton = button(
        "Preview",
        "sf-link",
        () => open(true)
    );

    if (
        IMAGE.test(file.name) ||
        TEXT.test(file.name)
    ) {
        line.append(viewButton);
    }

    line.append(
        button(
            "Download",
            "sf-link",
            () => open(false)
        )
    );

    holder.append(line, feedback, box);

    return holder;
}

// Display submission information

function receipt(
    task,
    row,
    teacher,
    active
) {
    const card = el("article", "sf-receipt");

    const when = row.submittedAt.toDate();

    const late = when > task.due;

    const top = el("div", "sf-line");

    top.append(
        el(
            "strong",
            "sf-who",
            teacher ? row.email : "Submitted"
        ),
        el(
            "span",
            late ? "sf-chip late" : "sf-chip",
            late ? "Late" : "On time"
        )
    );

    card.append(
        top,
        el(
            "small",
            "sf-date",
            when.toLocaleString("en-GB") +
            " · " + sizes(row.size)
        )
    );

    if (teacher) {
        card.append(
            el(
                "small",
                "sf-date",
                "Student UID · " + row.uid
            )
        );
    }

    row.files.forEach((f, i) => {
        card.append(
            attachment(task, row, f, i, active)
        );
    });

    return card;
}

// Student upload form

function compose(
    panel,
    task,
    session,
    old,
    current,
    active,
    saved,
    reload
) {
    const form = el("div", "sf-compose");

    const picker = el("input", "sf-picker");

    picker.type = "file";
    picker.multiple = true;
    picker.accept = ACCEPT;

    picker.setAttribute(
        "aria-label",
        "Select assignment files"
    );

    const pick = button(
        "Choose files",
        "sf-pick",
        () => picker.click()
    );

    const guidelines = el(
        "details",
        "sf-formats"
    );

    guidelines.append(
        el("summary", "", "Accepted formats"),
        el(
            "span",
            "",
            ACCEPT.replaceAll(".", "")
                .split(",")
                .join(", ")
                .toUpperCase()
        )
    );

    const queue = el("div", "sf-queue");

    const status = message();

    const send = button(
        old ? "Replace submission" : "Submit files",
        "primary sf-submit",
        save
    );

    const hint = el(
        "small",
        "sf-hint",
        "Up to 5 files · 4 MiB total"
    );

    const zone = el("div", "sf-drop");

    zone.append(
        pick,
        el("span", "", "or drop files here"),
        picker
    );

    picker.hidden = true;

    const draft = [];

    let busy = false;

    // Display selected files

    function draw() {
        queue.replaceChildren();

        draft.forEach((file, i) => {
            const row = el("div", "sf-line");

            const remove = button(
                "Remove",
                "sf-link",
                () => {
                    if (busy) return;

                    draft.splice(i, 1);

                    status.textContent = "";

                    draw();
                }
            );

            remove.setAttribute(
                "aria-label",
                "Remove " + fileName(file.name)
            );

            remove.disabled = busy;

            row.append(
                el(
                    "span",
                    "sf-name",
                    fileName(file.name) +
                    " · " + sizes(file.size)
                ),
                remove
            );

            queue.append(row);
        });

        hint.textContent = draft.length
            ? draft.length + " / 5 files · " +
              sizes(validate(draft).size) +
              " / 4 MiB"
            : "Up to 5 files · 4 MiB total";

        picker.disabled = pick.disabled = busy;

        send.disabled = busy || !draft.length;

        send.textContent = busy
            ? "Submitting…"
            : old
                ? "Replace submission"
                : "Submit files";
    }

    // Add files to upload queue

    function add(files) {
        if (busy || !files.length) return;

        try {
            validate([...draft, ...files]);

            draft.push(...files);

            status.textContent = "";

            draw();
        } catch (e) {
            status.textContent = describe(e);
        }
    }

    picker.onchange = () => {
        add(Array.from(picker.files));

        picker.value = "";
    };

    // Drag and drop support

    zone.ondragover = e => {
        e.preventDefault();

        zone.classList.add("over");
    };

    zone.ondragleave = () => {
        zone.classList.remove("over");
    };

    zone.ondrop = e => {
        e.preventDefault();

        zone.classList.remove("over");

        add(Array.from(e.dataTransfer.files));
    };

    // Submit selected files

    async function save() {
        if (
            busy ||
            !active() ||
            task.saving ||
            !draft.length
        ) return;

        if (
            old &&
            !window.confirm(
                "Replace all previously submitted files with the selected files?"
            )
        ) return;

        busy = true;

        task.uploading = true;

        task.render?.();

        draw();

        status.textContent =
            "Sending files. Wait for the saved receipt.";

        const key = session.uid + "/" + task.id;

        const pending = submit(
            task,
            session,
            draft.slice(),
            old,
            current
        );

        IN_FLIGHT.set(key, pending);

        let ok = false;

        try {
            await pending;

            ok = true;
        } catch (err) {
            if (active()) {
                status.textContent =
                    "Upload failed. " + describe(err);
            }
        } finally {
            IN_FLIGHT.delete(key);

            task.uploading = false;

            busy = false;

            if (current()) task.render?.();

            if (active()) draw();
        }

        if (ok && current()) {
            saved();

            if (active()) {
                await reload(true);
            }
        }
    }

    if (old) {
        form.append(
            el(
                "p",
                "sf-note",
                "Replacing your submission replaces all previous files."
            )
        );
    }

    if (task.due < new Date()) {
        form.append(
            el(
                "p",
                "sf-note",
                "The deadline has passed. New submissions will be marked late."
            )
        );
    }

    form.append(
        zone,
        queue,
        hint,
        guidelines,
        status,
        send
    );

    panel.append(form);

    draw();
}

// Main submission interface

export function mountFiles(
    container,
    task,
    session,
    current,
    saved
) {
    const root = el("section", "sf-panel");

    const title = el("div", "sf-line sf-heading");

    const teacher = session.instructor;

    const heading = el(
        "h3",
        "",
        teacher
            ? "Student submissions"
            : "Your submission"
    );

    const retry = button(
        "Refresh",
        "sf-link",
        () => load(false)
    );

    const body = el("div", "sf-body");

    title.append(heading, retry);

    root.append(title, body);

    container.append(root);

    let token = 0;

    async function load(justSaved) {
        const thisLoad = ++token;

        const active = () =>
            current() &&
            root.isConnected &&
            token === thisLoad &&
            document.getElementById("detailsDialog").open;

        retry.disabled = true;

        body.replaceChildren(
            message(
                justSaved
                    ? "Files saved. Loading receipt…"
                    : "Loading submissions…"
            )
        );

        try {
            // Instructor interface

            if (teacher) {
                const list = collection(
                    db,
                    "assignments",
                    task.id,
                    "submissions"
                );

                const docs = await getDocsFromServer(
                    query(
                        list,
                        where("courseId", "==", task.course)
                    )
                );

                if (!active()) return;

                const rows = docs.docs.map(d => ({
                    ...d.data(),
                    uid: d.id
                }));

                rows.sort(
                    (a, b) =>
                        b.submittedAt.toMillis() -
                        a.submittedAt.toMillis()
                );

                heading.textContent =
                    "Student submissions · " + rows.length;

                body.replaceChildren();

                if (!rows.length) {
                    body.append(
                        el(
                            "p",
                            "sf-muted",
                            "No files have been submitted yet."
                        )
                    );
                } else {
                    body.append(
                        el(
                            "p",
                            "sf-muted",
                            "Student uploads are unscanned. Preview code before downloading."
                        )
                    );
                }

                for (const row of rows) {
                    body.append(
                        receipt(task, row, true, active)
                    );
                }
            } else {
                // Student interface

                const pending = IN_FLIGHT.get(
                    session.uid + "/" + task.id
                );

                if (pending) await pending;

                if (!active()) return;

                const record = await getDocFromServer(
                    refFor(task, session.uid)
                );

                if (!active()) return;

                body.replaceChildren();

                const old = record.data();

                if (old) {
                    body.append(
                        receipt(
                            task,
                            {
                                ...old,
                                uid: session.uid
                            },
                            false,
                            active
                        )
                    );
                }

                compose(
                    body,
                    task,
                    session,
                    old,
                    current,
                    active,
                    saved,
                    load
                );
            }
        } catch (err) {
            if (active()) {
                body.replaceChildren(
                    message(
                        (
                            justSaved
                                ? "Saved. Receipt unavailable. "
                                : ""
                        ) + describe(err)
                    )
                );
            }
        } finally {
            if (active()) {
                retry.disabled = false;
            }
        }
    }

    return load(false);
}