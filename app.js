// ----------------------------------------
// ACCESSING HTML ELEMENTS
// ----------------------------------------

const authForm = document.getElementById("authForm");
const authTitle = document.getElementById("authTitle");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const confirmGroup = document.getElementById("confirmGroup");
const confirmPassword = document.getElementById("confirmPassword");
const submitButton = document.getElementById("submitButton");
const switchMode = document.getElementById("switchMode");
const message = document.getElementById("message");
const dashboard = document.getElementById("dashboard");
const logoutButton = document.getElementById("logoutButton");
const userEmail = document.getElementById("userEmail");


let isRegistering = false;
let firebase = null;
let authReady = false;


// ----------------------------------------
// SWITCHING BETWEEN LOGIN AND REGISTRATION
// ----------------------------------------

function showMode(registering) {

    isRegistering = registering;

    if (isRegistering) {

        authTitle.textContent = "Register";

        confirmGroup.hidden = false;
        confirmPassword.disabled = false;

        submitButton.textContent = "Register";

        switchMode.textContent = "Already have an account? Login";

        passwordInput.autocomplete = "new-password";

    } else {

        authTitle.textContent = "Login";

        confirmGroup.hidden = true;
        confirmPassword.disabled = true;

        submitButton.textContent = "Login";

        switchMode.textContent = "Don't have an account? Register";

        passwordInput.autocomplete = "current-password";
    }

    passwordInput.value = "";
    confirmPassword.value = "";

    if (authReady) {
        message.textContent = "";
    }
}


function changeMode() {

    showMode(!isRegistering);
}


switchMode.addEventListener("click", changeMode);

showMode(false);


// ----------------------------------------
// COURSE DETAILS FUNCTIONALITY
// ----------------------------------------

const buttons = document.querySelectorAll(".toggle");

function toggleDetails(event) {

    const button = event.currentTarget;

    const detailsId = button.getAttribute("aria-controls");

    const details = document.getElementById(detailsId);

    if (!details) {
        return;
    }

    details.hidden = !details.hidden;

    if (details.hidden) {

        button.textContent = "Show details";

    } else {

        button.textContent = "Hide details";
    }

    button.setAttribute("aria-expanded", String(!details.hidden));
}


for (let i = 0; i < buttons.length; i++) {

    buttons[i].addEventListener("click", toggleDetails);
}


// ----------------------------------------
// WAIT FOR FIREBASE CONNECTION
// ----------------------------------------

submitButton.disabled = true;

message.textContent = "Connecting to Firebase...";


// ----------------------------------------
// FIREBASE ERROR HANDLING
// ----------------------------------------

function showAuthError(error) {

    if (error.code === "auth/email-already-in-use") {

        message.textContent = "Email already registered.";

    } else if (error.code === "auth/weak-password") {

        message.textContent = "Please choose a stronger password.";

    } else if (error.code === "auth/invalid-credential") {

        message.textContent = "Incorrect email or password.";

    } else if (error.code === "auth/wrong-password") {

        message.textContent = "Incorrect email or password.";

    } else if (error.code === "auth/user-not-found") {

        message.textContent = "Incorrect email or password.";

    } else if (error.code === "auth/invalid-email") {

        message.textContent = "Invalid email address.";

    } else if (error.code === "auth/network-request-failed") {

        message.textContent = "Check your internet connection.";

    } else if (error.code === "auth/too-many-requests") {

        message.textContent = "Too many attempts. Try again later.";

    } else if (error.code === "auth/operation-not-allowed") {

        message.textContent = "Enable Email/Password in Firebase Authentication.";

    } else {

        message.textContent = "Authentication failed: " + error.code;
    }
}


// ----------------------------------------
// LOGIN AND REGISTRATION
// ----------------------------------------

async function handleSubmit(event) {

    event.preventDefault();

    if (!authReady || submitButton.disabled) {
        return;
    }

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const confirm = confirmPassword.value;

    // Check whether passwords match
    if (isRegistering) {

        if (password !== confirm) {

            message.textContent = "Passwords do not match.";

            return;
        }
    }

    message.textContent = "";

    submitButton.disabled = true;
    switchMode.disabled = true;

    try {

        if (isRegistering) {

            // Register a new user
            await firebase.createUserWithEmailAndPassword(
                firebase.auth,
                email,
                password
            );

        } else {

            // Login an existing user
            await firebase.signInWithEmailAndPassword(
                firebase.auth,
                email,
                password
            );
        }

    } catch (error) {

        showAuthError(error);

    } finally {

        submitButton.disabled = !authReady;
        switchMode.disabled = false;
    }
}


authForm.addEventListener("submit", handleSubmit);


// ----------------------------------------
// CHECKING LOGIN STATUS
// ----------------------------------------

function updateSession(user) {

    const firstCheck = !authReady;

    authReady = true;

    submitButton.disabled = false;

    message.textContent = "";

    if (user) {

        // User is logged in
        authForm.hidden = true;

        dashboard.hidden = false;

        if (userEmail) {

            userEmail.textContent = "Logged in as: " + user.email;
        }

    } else {

        // User is logged out
        authForm.hidden = false;

        dashboard.hidden = true;

        if (userEmail) {

            userEmail.textContent = "";
        }
    }

    if (user || !firstCheck) {

        authForm.reset();

        showMode(false);
    }
}


// ----------------------------------------
// LOGOUT FUNCTIONALITY
// ----------------------------------------

async function logoutUser() {

    if (!authReady) {
        return;
    }

    try {

        await firebase.signOut(firebase.auth);

    } catch (error) {

        alert("Logout failed. Please try again.");
    }
}


if (logoutButton) {

    logoutButton.addEventListener("click", logoutUser);
}


// ----------------------------------------
// CONNECTING TO FIREBASE
// ----------------------------------------

async function connectFirebase() {

    try {

        firebase = await import("./firebase.js");

        firebase.onAuthStateChanged(
            firebase.auth,
            updateSession
        );

    } catch (error) {

        console.error("Could not load Firebase:", error);

        message.textContent =
            "Firebase could not load. Check browser console.";
    }
}


connectFirebase();//opens firebase