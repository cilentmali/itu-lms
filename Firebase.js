import { initializeApp }
    from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import {
    getAuth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";


const firebaseConfig = {
    apiKey: "AIzaSyC2_UxT-unuT0C-GFALXA0hB7KXIHpVoSE",
    authDomain: "itu-lms-e204a.firebaseapp.com",
    projectId: "itu-lms-e204a",
    storageBucket: "itu-lms-e204a.firebasestorage.app",
    messagingSenderId: "58222536466",
    appId: "1:58222536466:web:c1b7bb79fde7837359f5cb"
};


// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase Authentication
const auth = getAuth(app);


// Export functions for app.js
export {
    auth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged
};