// Find the button and its section using their HTML ids.
const button = document.getElementById("toggle");
const details = document.getElementById("details");

function toggleDetails() {
    // The ! operator reverses a Boolean, just as it does in C++.
    details.hidden = !details.hidden;

    if (details.hidden) {
        button.textContent = "Show details";
    } else {
        button.textContent = "Hide details";
    }

    // Tell screen readers whether the section is open.
    button.setAttribute("aria-expanded", String(!details.hidden));
}

// Give the browser the function. It calls it every time the button is clicked.
button.addEventListener("click", toggleDetails);
