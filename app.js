const buttons = document.querySelectorAll(".toggle");

function toggleDetails(event) {

    // Identify which button was clicked
    const button = event.currentTarget;

    // Get the ID of its corresponding section
    const detailsId = button.getAttribute("aria-controls");

    // Access that section
    const details = document.getElementById(detailsId);

    // Reverse the visibility
    details.hidden = !details.hidden;

    // Update the button text
    if (details.hidden) {
        button.textContent = "Show details";
    } else {
        button.textContent = "Hide details";
    }

    // Update accessibility information
    button.setAttribute("aria-expanded", String(!details.hidden));
}

// Attach an event listener to every course button
for (let i = 0; i < buttons.length; i++) {
    buttons[i].addEventListener("click", toggleDetails);
}