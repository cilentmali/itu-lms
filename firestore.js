// Reuse the same Firebase app as the working login form.
import { auth, onAuthStateChanged } from "./firebase.js";
import {
    getFirestore, doc, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

export const db = getFirestore(auth.app);
const profileStatus = document.getElementById("profileStatus");

// Read the existing profile or create it once, even if two tabs open together.
async function getOrCreateProfile(user) {
    const profileRef = doc(db, "users", user.uid);

    return runTransaction(db, async function (transaction) {
        const snapshot = await transaction.get(profileRef);

        if (snapshot.exists()) {
            return snapshot.data().role;
        }

        transaction.set(profileRef, {
            role: "student",
            createdAt: serverTimestamp()
        });

        return "student";
    });
}

// Runs after registration, login, session restoration and logout.
onAuthStateChanged(auth, async function (user) {
    if (!user) {
        profileStatus.textContent = "";
        return;
    }

    profileStatus.textContent = "Loading profile...";

    try {
        const role = await getOrCreateProfile(user);
        if (auth.currentUser?.uid !== user.uid) return;
        profileStatus.textContent = "Account type · " + role;
    } catch (error) {
        if (auth.currentUser?.uid !== user.uid) return;
        profileStatus.textContent = "Profile error · " + (error.code || "unknown");
        console.error("Firestore profile error", error);
    }
});
